"""Harvest feeds into a folder laid out as the published dataset: the bundles,
coverage.json and index.json, beside harvest.json, which says what each feed was
made from."""

import hashlib
import json
import logging
import re
import resource
import shutil
import tempfile
import time
import zipfile
import zlib
from collections.abc import Collection
from dataclasses import asdict, dataclass
from importlib.metadata import version
from pathlib import Path
from typing import Any

from gtfs_zone_feed_fetch.pool import WorkerError, run_all
from gtfs_zone_feed_fetch.reader import Archive

from gtfs_zone_stations.bundle import Row, count_rows
from gtfs_zone_stations.catalog import CatalogFeed
from gtfs_zone_stations.contract import to_json, validate, write_changed
from gtfs_zone_stations.extract import extract
from gtfs_zone_stations.ids import gtfs_id, object_key
from gtfs_zone_stations.index import build_index
from gtfs_zone_stations.lines import Lines
from gtfs_zone_stations.table import UnreadableTable
from gtfs_zone_stations.zips import Zip

log = logging.getLogger(__name__)

# run_all caps memory only when there are at least two workers.
WORKERS = 2
WORKER_MEMORY = 4_000_000_000
# Raise it when the same zip gives other bundles than before: every feed is then
# read again, whatever harvest.json says.
CONTENT = 2

type Entry = dict[str, Any]


@dataclass(frozen=True)
class Task:
    feed: CatalogFeed
    zip: Zip
    # Where the bundles go, under their object keys.
    out: Path


def harvest(
    feeds: list[CatalogFeed],
    zips: dict[str, Zip],
    out: Path,
    only: Collection[str] = (),
    workers: int = WORKERS,
) -> dict[str, int]:
    """Harvest the feeds, or those in `only`, from their `zips`. A feed whose zip,
    catalog entry and code are unchanged is not read, and an unchanged file is not
    written. Returns counts of feeds and files."""
    out.mkdir(parents=True, exist_ok=True)
    before = {e["feedId"]: e for e in _read(out / "coverage.json").get("feeds", [])}
    state = _read(out / "harvest.json")
    entries: dict[str, Entry] = {}
    todo: list[CatalogFeed] = []
    for feed in feeds:
        if only and feed.id not in only:
            entries[feed.id] = before.get(feed.id) or blank_entry(feed, "not_harvested")
        elif feed.id not in zips:
            entries[feed.id] = blank_entry(feed, "no_stored_zip")
        elif (
            feed.id in before
            and state.get(feed.id) == _stamp(feed, zips[feed.id])
            and _bundles(out, feed.id) == before[feed.id]["stations"]["published"]
        ):
            entries[feed.id] = before[feed.id]
        else:
            todo.append(feed)
    state = {id_: stamp for id_, stamp in state.items() if id_ in entries}

    counts = {"read": len(todo), "failed": 0, "written": 0, "deleted": 0}
    if todo:
        with tempfile.TemporaryDirectory(prefix=".harvest-", dir=out) as staging:
            tasks = [Task(f, zips[f.id], Path(staging) / f.id) for f in todo]
            for task, result in run_all(harvest_zip, tasks, workers, WORKER_MEMORY):
                feed = task.feed
                if isinstance(result, WorkerError):
                    log.error("%s: %s", feed.id, result)
                    counts["failed"] += 1
                    entries[feed.id] = _entry_after_failure(feed, before.get(feed.id))
                    continue
                entry, seconds, megabytes = result
                log.info(
                    "%s: %s of %d stations, %.1f s, peak %d MB",
                    feed.id,
                    entry["reason"] or entry["stations"]["published"],
                    entry["stations"]["found"],
                    seconds,
                    megabytes,
                )
                entries[feed.id] = entry
                folder = Path("gtfs") / feed.id
                _sync(task.out / folder, out / folder, counts)
                if entry["reason"] != "no_stored_zip":
                    state[feed.id] = _stamp(feed, task.zip)

    for folder in sorted(out.glob("gtfs/f-*")):
        entry = entries.get(folder.name)
        is_feed = re.fullmatch(r"f-[0-9a-f]+", folder.name)
        if is_feed and not (entry and entry["stations"]["published"]):
            counts["deleted"] += _bundles(out, folder.name)
            shutil.rmtree(folder)
    coverage = {
        "schemaVersion": 1,
        "feeds": [entry for _, entry in sorted(entries.items())],
    }
    validate("coverage", coverage)
    counts["written"] += write_changed(out / "coverage.json", to_json(coverage))
    counts["written"] += write_changed(out / "harvest.json", to_json(state))
    counts["written"] += write_changed(out / "index.json", to_json(build_index(out)))
    return counts


def harvest_zip(task: Task) -> tuple[Entry, float, int]:
    """The feed's coverage entry, the seconds it took and this process's peak
    memory in megabytes."""
    started = time.monotonic()
    entry = _harvest(task)
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1000
    return entry, time.monotonic() - started, peak


def _harvest(task: Task) -> Entry:
    feed = task.feed
    folder = task.out / "gtfs" / feed.id
    folder.mkdir(parents=True, exist_ok=True)

    def publish(
        stop_id: str,
        stops: list[Row],
        levels: list[Row],
        pathways: list[Row],
        lines: Lines | None,
    ) -> None:
        bundle = {
            "schemaVersion": 1,
            "id": gtfs_id(feed.id, stop_id),
            "source": "gtfs",
            "country": feed.country,
            "provenance": {"feedId": feed.id, "feedName": feed.name},
            "license": feed.license,
            "attribution": feed.attribution,
            "counts": count_rows(stops, levels, pathways),
            "stops": stops,
            "levels": levels,
            "pathways": pathways,
        }
        if feed.attribution_instructions:
            bundle["attributionInstructions"] = feed.attribution_instructions
        if lines:
            bundle |= {"routes": lines.routes, "stopRoutes": lines.stop_routes}
        # The rows of a table all have the same columns, so one stands for all;
        # to validate each takes ten times as long as the rest of the harvest.
        tables = {"stops", "levels", "pathways", "routes"} & bundle.keys()
        validate("bundle", bundle | {table: bundle[table][:1] for table in tables})
        (task.out / object_key(bundle["id"])).write_bytes(to_json(bundle))

    entry = blank_entry(feed, None, task.zip.sha256)
    try:
        with task.zip.open() as file, zipfile.ZipFile(file) as opened:
            archive = Archive(opened)
            if archive.has("stops"):
                entry |= extract(archive, None if feed.blocked else publish)
            else:
                entry = blank_entry(feed, "no_stops_txt", task.zip.sha256)
    except FileNotFoundError:
        return blank_entry(feed, "no_stored_zip")
    except UnreadableTable as exc:
        log.warning("%s: %s", feed.id, exc)
        entry = blank_entry(feed, "unreadable_table", task.zip.sha256)
    # zipfile raises RuntimeError for an encrypted file and for an unknown
    # compression.
    except (zipfile.BadZipFile, zlib.error, EOFError, RuntimeError):
        entry = blank_entry(feed, "unreadable_zip", task.zip.sha256)
    if entry["reason"]:
        shutil.rmtree(folder)
    return entry


def blank_entry(
    feed: CatalogFeed, reason: str | None, sha256: str | None = None
) -> Entry:
    """The coverage of a feed nothing was read from. That redistribution is not
    allowed goes before any other reason."""
    return {
        "feedId": feed.id,
        "feedName": feed.name,
        "zipSha256": sha256,
        "reason": "redistribution_not_allowed" if feed.blocked else reason,
        "stations": dict.fromkeys(
            ("found", "published", "empty", "unusableId", "withheld"), 0
        ),
        "pathways": dict.fromkeys(
            (
                "found",
                "published",
                "joinsTwoStations",
                "endWithoutStation",
                "withheld",
            ),
            0,
        ),
        "leftOutStations": [],
        "leftOutPathways": [],
        "stopsWithoutStation": 0,
        "unnamedValues": 0,
    }


def _entry_after_failure(feed: CatalogFeed, before: Entry | None) -> Entry:
    """A failure of ours, such as a lost connection, keeps what the last run
    published; the entry names the zip that is from."""
    if before and not before["reason"] and not feed.blocked:
        return before
    return blank_entry(feed, "harvest_failed")


def _stamp(feed: CatalogFeed, zip_: Zip) -> str:
    """Changes with anything that can change the feed's bundles or coverage."""
    made_from = [CONTENT, version("gtfs-zone-stations"), zip_.sha256, asdict(feed)]
    return hashlib.sha256(to_json(made_from)).hexdigest()


def _sync(new: Path, old: Path, counts: dict[str, int]) -> None:
    """Make `old` hold the files of `new`, touching only those that differ."""
    names = {path.name for path in new.glob("*.json")}
    for path in old.glob("*.json"):
        if path.name not in names:
            path.unlink()
            counts["deleted"] += 1
    for name in names:
        counts["written"] += write_changed(old / name, (new / name).read_bytes())


def _bundles(out: Path, feed_id: str) -> int:
    return sum(1 for _ in (out / "gtfs" / feed_id).glob("*.json"))


def _read(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text("utf-8")) if path.exists() else {}
