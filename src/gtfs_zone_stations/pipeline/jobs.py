"""What each asset does, without Dagster: restore the published files, make the
new ones beside them, and send what changed."""

import hashlib
import logging
from collections.abc import Collection, Iterable
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import httpx
from obstore.store import ObjectStore
from shapely.errors import ShapelyError

from gtfs_zone_stations.catalog import CatalogFeed
from gtfs_zone_stations.contract import to_json, write_changed
from gtfs_zone_stations.harvest import harvest
from gtfs_zone_stations.ids import osm_shapes_key
from gtfs_zone_stations.osm_cells import (
    OSM_CELLS_LIST_KEY,
    cells_list,
    write_cells,
)
from gtfs_zone_stations.osm_shapes import Place, places_of, write_osm_shapes
from gtfs_zone_stations.osm_shapes_list import (
    OSM_SHAPES_LIST_KEY,
    build_osm_shapes_list,
)
from gtfs_zone_stations.pipeline.bucket import Dataset
from gtfs_zone_stations.regions import (
    CELL_REGIONS,
    REGIONS_URL,
    Region,
    download,
    extracts,
    places_by_region,
    published_md5,
)
from gtfs_zone_stations.zips import Zip

log = logging.getLogger(__name__)

GTFS = "gtfs"
OSM_SHAPES = "osm-shapes"
OSM_CELLS = "osm-cells"
# In the order they are sent: the index names the bundles, and harvest.json says
# that a feed needs no reading, which holds only once its bundles are up.
GTFS_LAST = ("coverage.json", "index.json", "harvest.json")
# A bigger loss of stations, or of a region's shapes, than this is taken for a fault,
# not for news.
MOST_LOST = 0.2
# Raise it when the same extract gives other shapes than before.
CONTENT = 1
# The same for the cells. Raising it also lets a big loss through once.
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


def publish_shapes(
    store: ObjectStore, client: httpx.Client, work: Path
) -> dict[str, Any]:
    """The OSM shapes at the published stations, region by region. Each region is
    sent as soon as it is done, so a run that is cut short loses only one."""
    dataset = Dataset(store, OSM_SHAPES)
    done = dataset.get_json("state/osm-regions.json") or {}
    counts = {"regions": 0, "unchanged": 0, "failed": [], "shapes": 0, "sent": 0}
    with TemporaryDirectory(dir=work) as folder:
        bundles, out = Path(folder) / "bundles", Path(folder) / "out"
        Dataset(store, GTFS).restore(bundles)
        out.mkdir()
        dataset.restore(out)
        places = list(places_of(bundles))
        _drop_departed(out, places)
        index = client.get(REGIONS_URL).raise_for_status().json()
        regions = places_by_region(index, places)
        for region, inside in regions.items():
            counts["regions"] += 1
            try:
                md5 = published_md5(client, region)
                stamp = _stamp(md5, inside)
                if done.get(region.id) == stamp:
                    counts["unchanged"] += 1
                    continue
                shapes = _region(client, region, md5, inside, out)
            except (httpx.HTTPError, ValueError, RuntimeError) as exc:
                log.error("%s: %s", region.id, exc)
                counts["failed"].append(region.id)
                continue
            counts["shapes"] += shapes
            counts["sent"] += _send_shapes(dataset, out)
            done[region.id] = stamp
            dataset.put_state("osm-regions", done)
        counts["sent"] += _send_shapes(dataset, out)
    return counts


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


def _region(
    client: httpx.Client, region: Region, md5: str, places: list[Place], out: Path
) -> int:
    extract = out.parent / "region.osm.pbf"
    try:
        download(client, region, extract, md5)
        size = extract.stat().st_size // 10**6
        found = write_osm_shapes(extract, places, out)
    finally:
        extract.unlink(missing_ok=True)
    log.info("%s: %d MB, %s", region.id, size, found)
    return found["shapes"]


def _send_shapes(dataset: Dataset, out: Path) -> int:
    listed = to_json(build_osm_shapes_list(out))
    write_changed(out / OSM_SHAPES_LIST_KEY, listed)
    files = _files(out, "osm-shapes/gtfs/*/*.json")
    return dataset.publish(out, files, [OSM_SHAPES_LIST_KEY])


def _drop_departed(out: Path, places: Iterable[Place]) -> None:
    keep = {osm_shapes_key(place.id) for place in places}
    for key in _files(out, "osm-shapes/gtfs/*/*.json"):
        if key not in keep:
            (out / key).unlink()


def _stamp(md5: str, places: list[Place]) -> list[Any]:
    where = sorted((place.id, place.metres, place.positions) for place in places)
    return [CONTENT, md5, hashlib.sha256(to_json(where)).hexdigest()]


def _files(folder: Path, pattern: str) -> list[str]:
    return [path.relative_to(folder).as_posix() for path in folder.glob(pattern)]


def _bundles(keys: Collection[str]) -> int:
    return sum(key.startswith("gtfs/") for key in keys)
