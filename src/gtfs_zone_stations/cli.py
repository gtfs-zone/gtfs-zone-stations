"""The `stations` command."""

import argparse
import json
import logging
import os
from importlib.metadata import version
from pathlib import Path
from typing import Any

import httpx

from gtfs_zone_stations.catalog import FEEDS_URL, parse_feeds
from gtfs_zone_stations.contract import to_json, write_changed
from gtfs_zone_stations.harvest import harvest
from gtfs_zone_stations.index import build_index
from gtfs_zone_stations.osm_shapes import publish_osm_shapes
from gtfs_zone_stations.osm_shapes_list import (
    OSM_SHAPES_LIST_KEY,
    build_osm_shapes_list,
)
from gtfs_zone_stations.zips import local_zip, store_from_env, stored_zips


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="stations", description=__doc__)
    parser.add_argument(
        "--version",
        action="version",
        version=f"%(prog)s {version('gtfs-zone-stations')}",
    )
    commands = parser.add_subparsers(dest="command", required=True)
    command = commands.add_parser(
        "harvest",
        help="write the stations of GTFS feeds to a folder",
        description="Reads zips from the schedule bucket named by the ZIPS_S3_* "
        "environment variables, or one zip from a file.",
    )
    command.add_argument(
        "--feed",
        action="append",
        default=[],
        help="a feed id; can be repeated; all feeds when left out",
    )
    command.add_argument("--zip", type=Path, help="a file to read as the one --feed")
    command.add_argument("--out", type=Path, default=Path("web/dev-data"))
    command.add_argument(
        "--feeds-json", type=Path, help="a file instead of the published feeds.json"
    )
    indexer = commands.add_parser(
        "index", help="write index.json from the bundles in a folder"
    )
    indexer.add_argument("--out", type=Path, default=Path("web/dev-data"))
    shaper = commands.add_parser(
        "osm-shapes",
        help="write what OpenStreetMap has at the GTFS stations of a folder",
        description="Reads a file you have, .osm.pbf or .osm; downloads nothing.",
    )
    shaper.add_argument("--osm", type=Path, required=True, help="the OSM file")
    shaper.add_argument("--bundles", type=Path, default=Path("web/dev-data"))
    shaper.add_argument(
        "--out", type=Path, help="the folder to write to; that of the bundles if unset"
    )
    lister = commands.add_parser(
        "osm-shapes-list",
        help="write osm-shapes/index.json from the OSM shapes in a folder",
    )
    lister.add_argument("--out", type=Path, default=Path("web/dev-data"))
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)

    if args.command == "index":
        index = build_index(args.out)
        written = write_changed(args.out / "index.json", to_json(index))
        print(json.dumps({"stations": len(index["stations"]), "written": written}))
        return 0

    if args.command == "osm-shapes":
        out = args.out or args.bundles
        counts = publish_osm_shapes(args.osm, args.bundles, out)
        _write_osm_shapes_list(out)
        print(json.dumps(counts))
        return 0

    if args.command == "osm-shapes-list":
        print(json.dumps(_write_osm_shapes_list(args.out)))
        return 0

    if args.zip and len(args.feed) != 1:
        command.error("--zip needs exactly one --feed")
    if not args.zip and "ZIPS_S3_ENDPOINT" not in os.environ:
        command.error("set ZIPS_S3_ENDPOINT or give --zip")
    feeds = parse_feeds(_catalog(args.feeds_json))
    if unknown := set(args.feed) - {feed.id for feed in feeds}:
        command.error(f"not a schedule feed of the catalog: {', '.join(unknown)}")
    if args.zip:
        zips = {args.feed[0]: local_zip(args.zip)}
    else:
        zips = stored_zips(store_from_env(), feeds)
    counts = harvest(feeds, zips, args.out, args.feed)
    print(json.dumps(counts))
    return 1 if counts["failed"] else 0


def _write_osm_shapes_list(out: Path) -> dict[str, Any]:
    listed = build_osm_shapes_list(out)
    written = write_changed(out / OSM_SHAPES_LIST_KEY, to_json(listed))
    return {"stations": len(listed["stations"]), "written": written}


def _catalog(path: Path | None) -> dict[str, Any]:
    if path:
        return json.loads(path.read_text("utf-8"))
    headers = {"User-Agent": f"gtfs-zone-stations/{version('gtfs-zone-stations')}"}
    response = httpx.get(FEEDS_URL, headers=headers, timeout=120)
    return response.raise_for_status().json()
