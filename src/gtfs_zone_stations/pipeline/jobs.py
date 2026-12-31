"""What each asset does, without Dagster: restore the published files, make the
new ones beside them, and send what changed."""

import logging
from collections.abc import Collection, Iterable
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import httpx
from obstore.store import ObjectStore
from shapely.errors import ShapelyError

from gtfs_zone_stations.catalog import CatalogFeed
from gtfs_zone_stations.contract import write_changed
from gtfs_zone_stations.harvest import harvest
from gtfs_zone_stations.osm_cells import (
    OSM_CELLS_LIST_KEY,
    cells_list,
    write_cells,
)
from gtfs_zone_stations.pipeline.bucket import Dataset
from gtfs_zone_stations.regions import (
    CELL_REGIONS,
    REGIONS_URL,
    download,
    extracts,
    published_md5,
)
from gtfs_zone_stations.zips import Zip

log = logging.getLogger(__name__)

GTFS = "gtfs"
OSM_CELLS = "osm-cells"
# In the order they are sent: the index names the bundles, and harvest.json says
# that a feed needs no reading, which holds only once its bundles are up.
GTFS_LAST = ("coverage.json", "index.json", "harvest.json")
# A bigger loss of stations, or of a region's shapes, than this is taken for a fault,
# not for news.
MOST_LOST = 0.2
# Raise it when the same extract gives other cells than before. That also lets a big
# loss through once.
CELLS_CONTENT = 1


class TooManyLost(Exception):
    pass


def publish_stations(
    store: ObjectStore, feeds: list[CatalogFeed], zips: dict[str, Zip], work: Path
) -> dict[str, int]:
    dataset = Dataset(store, GTFS)
    with TemporaryDirectory(dir=work) as folder:
        out = Path(folder)
        dataset.restore(out)
        before = _bundles(dataset.files)
        counts = harvest(feeds, zips, out)
        bundles = _files(out, "gtfs/*/*.json")
        if len(bundles) < before * (1 - MOST_LOST):
            raise TooManyLost(f"{len(bundles)} stations, {before} before")
        counts["sent"] = dataset.publish(out, bundles, GTFS_LAST)
    return counts | {"stations": len(bundles)}


def publish_cells(
    store: ObjectStore,
    client: httpx.Client,
    work: Path,
    region_ids: Iterable[str] = CELL_REGIONS,
) -> dict[str, Any]:
    """The OSM shapes of each region in cells, without a look at any feed. A region
    that fails or has not changed keeps its files and its place in the list."""
    listing = Dataset(store, OSM_CELLS)
    datasets = {id_: Dataset(store, f"{OSM_CELLS}/{id_}") for id_ in region_ids}
    done = listing.get_json("state/osm-cells-regions.json") or {}
    counts = {"regions": 0, "unchanged": 0, "failed": [], "shapes": 0, "sent": 0}
    with TemporaryDirectory(dir=work) as folder:
        out = Path(folder)

        def send_list() -> int:
            covered = {id_: data.files for id_, data in datasets.items() if id_ in done}
            write_changed(out / OSM_CELLS_LIST_KEY, cells_list(covered))
            return listing.publish(out, [], [OSM_CELLS_LIST_KEY])

        # A run cut short before it sent the list left one that names cells which the
        # next change of their region deletes.
        if done:
            counts["sent"] += send_list()
        index = client.get(REGIONS_URL).raise_for_status().json()
        published = extracts(index)
        for id_, dataset in datasets.items():
            counts["regions"] += 1
            before = done.get(id_, {})
            same_rule = before.get("content") == CELLS_CONTENT
            with TemporaryDirectory(dir=out) as part:
                try:
                    if id_ not in published:
                        raise ValueError("no such extract")
                    md5 = published_md5(client, published[id_])
                    if same_rule and before["md5"] == md5:
                        counts["unchanged"] += 1
                        continue
                    extract = Path(part) / "region.osm.pbf"
                    download(client, published[id_], extract, md5)
                    keys, shapes = write_cells(extract, id_, Path(part))
                    if same_rule and shapes < before["shapes"] * (1 - MOST_LOST):
                        raise TooManyLost(f"{shapes} shapes, {before['shapes']} before")
                except (
                    httpx.HTTPError,
                    ValueError,
                    RuntimeError,
                    ShapelyError,
                    TooManyLost,
                ) as exc:
                    log.error("%s: %s", id_, exc)
                    counts["failed"].append(id_)
                    continue
                counts["sent"] += dataset.publish(Path(part), keys, [])
            counts["shapes"] += shapes
            done[id_] = {"content": CELLS_CONTENT, "md5": md5, "shapes": shapes}
            listing.put_state("osm-cells-regions", done)
            counts["sent"] += send_list()
            log.info("%s: %d shapes in %d cells", id_, shapes, len(keys))
    return counts


def _files(folder: Path, pattern: str) -> list[str]:
    return [path.relative_to(folder).as_posix() for path in folder.glob(pattern)]


def _bundles(keys: Collection[str]) -> int:
    return sum(key.startswith("gtfs/") for key in keys)
