"""A run sends only what changed, names no file before it is there, removes a file
one run after the index stops naming it, and stops when too many stations are gone
(docs/adr/0004). OSM extracts are checked, and read again only when they or the
stations in them changed (docs/adr/0003)."""

import hashlib
import json
import shutil
from pathlib import Path

import dagster as dg
import httpx
import obstore
import osmium
import pytest
from obstore.store import MemoryStore

from gtfs_zone_stations.catalog import parse_feeds
from gtfs_zone_stations.osm_shapes import Place
from gtfs_zone_stations.pipeline import definitions, jobs
from gtfs_zone_stations.pipeline.bucket import Dataset
from gtfs_zone_stations.regions import REGIONS_URL, Region, places_by_region
from gtfs_zone_stations.zips import local_zip

FIXTURES = Path(__file__).parent.parent / "fixtures"
CENTRAL = "osm-shapes/gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json"


def keys(store):
    found = {item["path"] for batch in obstore.list(store) for item in batch}
    return {key for key in found if not key.startswith("state/")}


def write(folder, files):
    for key, text in files.items():
        (folder / key).parent.mkdir(parents=True, exist_ok=True)
        (folder / key).write_text(text)


def test_only_changes_are_sent_and_files_leave_one_run_late(tmp_path):
    store = MemoryStore()
    write(tmp_path, {"gtfs/a.json": "1", "gtfs/b.json": "1", "index.json": "ab"})
    both = ["gtfs/a.json", "gtfs/b.json"]
    assert Dataset(store, "x").publish(tmp_path, both, ["index.json"]) == 3
    assert Dataset(store, "x").publish(tmp_path, both, ["index.json"]) == 0

    write(tmp_path, {"index.json": "a"})
    assert Dataset(store, "x").publish(tmp_path, both[:1], ["index.json"]) == 1
    assert keys(store) == {*both, "index.json"}
    Dataset(store, "x").publish(tmp_path, both[:1], ["index.json"])
    assert keys(store) == {"gtfs/a.json", "index.json"}

    Dataset(store, "x").restore(tmp_path / "again")
    assert (tmp_path / "again/index.json").read_text() == "a"


def test_the_index_is_not_sent_when_a_bundle_fails(tmp_path, monkeypatch):
    store = MemoryStore()
    write(tmp_path, {"gtfs/a.json": "1", "index.json": "a"})
    put = obstore.put

    def refuse(store, key, *args, **kwargs):
        if key == "gtfs/a.json":
            raise OSError("no")
        return put(store, key, *args, **kwargs)

    monkeypatch.setattr(obstore, "put", refuse)
    with pytest.raises(OSError, match="no"):
        Dataset(store, "x").publish(tmp_path, ["gtfs/a.json"], ["index.json"])
    assert keys(store) == set()


def feed_zip(path, stations):
    import zipfile

    rows = "".join(f"s{i},1,\ne{i},2,s{i}\n" for i in range(stations))
    with zipfile.ZipFile(path, "w") as zipped:
        # A ZipInfo has a fixed date, so the same stations give the same bytes.
        info = zipfile.ZipInfo("stops.txt")
        zipped.writestr(info, f"stop_id,location_type,parent_station\n{rows}")
    return {"f-01": local_zip(path)}


def test_a_big_loss_of_stations_is_not_published(tmp_path):
    urls = {"scheduled": ["https://example.org/a.zip"]}
    feeds = parse_feeds({"feeds": [{"feedId": "f-01", "name": "A", "urls": urls}]})
    store = MemoryStore()

    def run(stations):
        zips = feed_zip(tmp_path / f"{stations}.zip", stations)
        return jobs.publish_stations(store, feeds, zips, tmp_path)

    first = run(10)
    assert (first["stations"], first["sent"]) == (10, 13)
    again = run(10)
    assert (again["read"], again["sent"]) == (0, 0)
    assert run(9)["stations"] == 9
    with pytest.raises(jobs.TooManyLost):
        run(5)
    index = json.loads(bytes(obstore.get(store, "index.json").bytes()))
    assert len(index["stations"]) == 9


def square(id_, half, url=True):
    ring = [(-half, -half), (half, -half), (half, half), (-half, half), (-half, -half)]
    return {
        "type": "Feature",
        "properties": {"id": id_, "urls": {"pbf": f"https://osm/{id_}"} if url else {}},
        "geometry": {"type": "Polygon", "coordinates": [ring]},
    }


def test_a_place_goes_to_the_smallest_region_with_an_extract():
    index = {"features": [square("big", 9), square("mid", 5), square("in", 2, False)]}
    near, far, outside = (Place(f"at {x}", [(x, 0)], 30) for x in (1, 7, 20))
    assert places_by_region(index, [near, far, outside]) == {
        Region("big", "https://osm/big"): [far],
        Region("mid", "https://osm/mid"): [near],
    }


class Geofabrik:
    """One region that is the whole world, with the fixture's OSM data."""

    def __init__(self, tmp_path):
        path = tmp_path / "world.osm.pbf"
        with osmium.SimpleWriter(path) as writer:
            for element in osmium.FileProcessor(FIXTURES / "osm" / "central.osm"):
                writer.add(element)
        self.body = path.read_bytes()
        self.md5 = hashlib.md5(self.body, usedforsecurity=False).hexdigest()
        self.downloads = 0

    def __call__(self, request):
        url = str(request.url)
        if url == REGIONS_URL:
            return httpx.Response(200, json={"features": [square("world", 90)]})
        if url.endswith(".md5"):
            return httpx.Response(200, text=f"{self.md5}  world-latest.osm.pbf\n")
        self.downloads += 1
        return httpx.Response(200, content=self.body)


@pytest.fixture
def stations(tmp_path):
    """A bucket with the fixture's GTFS bundles."""
    store, folder = MemoryStore(), tmp_path / "published"
    shutil.copytree(FIXTURES / "published", folder)
    files = [p.relative_to(folder).as_posix() for p in folder.glob("gtfs/*/*.json")]
    Dataset(store, jobs.GTFS).publish(folder, files, ["index.json"])
    return store


def test_an_unchanged_extract_is_not_read_again(tmp_path, stations):
    world = Geofabrik(tmp_path)
    # The fixture's stations are all within the square around 0, 0 that is 180 wide.
    client = httpx.Client(transport=httpx.MockTransport(world))
    counts = jobs.publish_shapes(stations, client, tmp_path)
    assert (counts["regions"], counts["failed"], counts["shapes"]) == (1, [], 9)
    published = bytes(obstore.get(stations, CENTRAL).bytes())
    assert json.loads(published) == json.loads(
        (FIXTURES / "published" / CENTRAL).read_text("utf-8")
    )
    again = jobs.publish_shapes(stations, client, tmp_path)
    assert (again["unchanged"], again["sent"], world.downloads) == (1, 0, 1)


def test_a_broken_download_keeps_what_is_published(tmp_path, stations):
    world = Geofabrik(tmp_path)
    client = httpx.Client(transport=httpx.MockTransport(world))
    jobs.publish_shapes(stations, client, tmp_path)
    world.md5 = "0" * 32
    assert jobs.publish_shapes(stations, client, tmp_path)["failed"] == ["world"]
    assert CENTRAL in keys(stations)
    assert not list(tmp_path.glob("*/region.osm.pbf"))


def test_only_the_harvest_follows_the_catalog():
    instance = dg.DagsterInstance.ephemeral()
    cursor = dg.evaluate_automation_conditions(definitions.defs, instance).cursor
    instance.report_runless_asset_event(
        dg.AssetMaterialization(definitions.PUBLISHED_ARTIFACTS)
    )
    result = dg.evaluate_automation_conditions(
        definitions.defs, instance, cursor=cursor
    )
    assert result.get_num_requested(dg.AssetKey("gtfs_stations")) == 1
    assert result.get_num_requested(dg.AssetKey("osm_shapes")) == 0


def test_every_run_waits_for_the_other_heavy_ones():
    heavy = {"gtfs.zone/memory": "heavy"}
    assert definitions.after_catalog.run_tags == heavy
    for name in ("gtfs_stations_job", "osm_shapes_job", "osm_cells_job"):
        assert definitions.defs.resolve_job_def(name).tags.items() >= heavy.items()
