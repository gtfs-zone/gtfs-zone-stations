"""The cells hold what OSM has near its own transit objects, whole and as tagged,
whatever feeds there are; a region never touches the files of another, and the list
names no cell that is not there (docs/adr/0008)."""

import hashlib
import json
from pathlib import Path

import httpx
import obstore
import osmium
import pytest
from obstore.store import MemoryStore
from shapely.geometry import Point

from gtfs_zone_stations.contract import validate
from gtfs_zone_stations.osm import Shape
from gtfs_zone_stations.osm_cells import OSM_CELLS_LIST_KEY, near_transit, write_cells
from gtfs_zone_stations.pipeline import jobs
from gtfs_zone_stations.regions import REGIONS_URL

CENTRAL = Path(__file__).parent.parent / "fixtures" / "osm" / "central.osm"
PLATFORM = {"railway": "platform"}
HOUSE = {"building": "yes"}


class Extracts:
    """Geofabrik with one extract a region, made of rectangles: their id, west, south,
    width, height and tags."""

    def __init__(self, folder):
        self.folder = folder
        self.bodies = {}
        self.broken = set()
        self.urls = []

    def put(self, region, *rectangles):
        self.bodies[region] = extract(self.folder / "x.osm.pbf", rectangles)

    def __call__(self, request):
        url = str(request.url)
        self.urls.append(url)
        if url == REGIONS_URL:
            listed = [
                {"properties": {"id": id_, "urls": {"pbf": f"https://osm/{id_}"}}}
                for id_ in self.bodies
            ]
            return httpx.Response(200, json={"features": listed})
        region = url.removeprefix("https://osm/").removesuffix(".md5")
        body = self.bodies[region]
        if url.endswith(".md5"):
            md5 = hashlib.md5(body, usedforsecurity=False).hexdigest()
            return httpx.Response(200, text=f"{md5}  x\n")
        return httpx.Response(200, content=b"" if region in self.broken else body)


def extract(path, rectangles):
    nodes, ways = [], []
    for id_, west, south, width, height, tags in sorted(rectangles):
        corners = [(0, 0), (width, 0), (width, height), (0, height)]
        for i, (x, y) in enumerate(corners):
            at = f'lon="{west + x:.7f}" lat="{south + y:.7f}"'
            nodes.append(f'<node id="{id_ * 10 + i}" {at}/>')
        refs = "".join(f'<nd ref="{id_ * 10 + i % 4}"/>' for i in range(5))
        tagged = "".join(f'<tag k="{k}" v="{v}"/>' for k, v in tags.items())
        ways.append(f'<way id="{id_}">{refs}{tagged}</way>')
    xml = path.with_name("x.osm")
    xml.write_text(f'<osm version="0.6">{"".join(nodes + ways)}</osm>')
    path.unlink(missing_ok=True)
    with osmium.SimpleWriter(path) as writer:
        for element in osmium.FileProcessor(xml):
            writer.add(element)
    return path.read_bytes()


def platform(id_, west, south):
    return (id_, west, south, 0.0002, 0.0002, PLATFORM)


@pytest.fixture
def osm(tmp_path):
    return Extracts(tmp_path)


@pytest.fixture
def run(osm, tmp_path):
    """Publish the cells of the regions to one bucket."""

    def publish(*regions):
        client = httpx.Client(transport=httpx.MockTransport(osm))
        return jobs.publish_cells(publish.store, client, tmp_path, regions)

    publish.store = MemoryStore()
    return publish


def read(store, key):
    return json.loads(bytes(obstore.get(store, key).bytes()))


def cells(store):
    return read(store, OSM_CELLS_LIST_KEY)["regions"]


def ids(store, region, cell):
    file = read(store, f"osm-cells/{region}/{cell}.json")
    return [feature["id"] for feature in file["features"]]


def files(store):
    found = {item["path"] for batch in obstore.list(store) for item in batch}
    return {key for key in found if key.startswith("osm-cells/")}


def test_a_cell_has_every_kind_of_shape_with_all_its_tags(tmp_path):
    keys, count = write_cells(CENTRAL, "a/b", tmp_path)
    # The station is on the line between two cells.
    assert sorted(keys) == [
        "osm-cells/a/b/371_2347.json",
        "osm-cells/a/b/372_2347.json",
    ]
    shapes = {}
    for key in keys:
        file = json.loads((tmp_path / key).read_bytes())
        validate("osm-cell", file)
        assert file["license"]["spdxIds"] == ["ODbL-1.0"]
        assert file["attribution"] == "\u00a9 OpenStreetMap contributors"
        shapes |= {shape["id"]: shape["properties"] for shape in file["features"]}
    assert len(shapes) == count
    # An entrance, the station's building, a part of it, and a platform.
    assert {"node/1", "way/101", "way/102", "relation/201"} <= shapes.keys()
    # A kiosk's node, a stop's sign, and an outline that is not closed.
    assert not {"node/3", "node/4", "relation/202"} & shapes.keys()
    assert shapes["way/101"]["operator"] == "left out, not a tag we keep"


def test_a_shape_is_whole_in_each_cell_it_touches(osm, run):
    # Around the corner of four cells; the other shape is in one of them alone.
    osm.put("a", (1, -0.0001, -0.0001, 0.0002, 0.0002, PLATFORM), platform(2, 0.001, 0))
    assert run("a")["shapes"] == 2
    assert cells(run.store) == {"a": ["-1_-1", "-1_0", "0_-1", "0_0"]}
    found = [
        read(run.store, f"osm-cells/a/{cell}.json")["features"][0]
        for cell in cells(run.store)["a"]
    ]
    assert found == [found[0]] * 4
    assert len(found[0]["geometry"]["coordinates"][0]) == 5
    assert ids(run.store, "a", "0_0") == ["way/1", "way/2"]


def test_metres_are_measured_at_the_latitude_of_the_shape():
    def points(name, *positions):
        return [Shape(f"node/{name}{i}", {}, Point(p)) for i, p in enumerate(positions)]

    # 0.004 degrees of longitude are 445 m at the equator and 152 m at 70 degrees;
    # 0.0017 and 0.0019 degrees of latitude are 189 and 212 m at both.
    transit = points("t", (10, 0), (10, 70))
    near = points("near", (10.004, 70), (10, 70.0017), (10, 0.0017))
    far = points("far", (10.004, 0), (10, 70.0019), (10, 0.0019), (10.006, 70))
    found = {shape.id for shape in near_transit([*far, *near], transit)}
    assert found == {shape.id for shape in near}


def test_buildings_are_read_around_all_of_a_transit_object(tmp_path):
    # A platform 2.2 km long: the house at its middle is over 1 km from any node of it.
    long = (1, 0.001, 0.001, 0.02, 0.0001, PLATFORM)
    house = (2, 0.011, 0.0012, 0.0001, 0.0001, HOUSE)
    away = (3, 0.011, 0.0035, 0.0001, 0.0001, HOUSE)
    extract(tmp_path / "x.osm.pbf", [long, house, away])
    assert write_cells(tmp_path / "x.osm.pbf", "a", tmp_path)[1] == 2


def test_two_regions_that_share_a_cell_keep_their_own_files(osm, run):
    osm.put("a", platform(1, 0.001, 0.001), platform(2, 0.002, 0.001))
    osm.put("b", platform(2, 0.002, 0.001), platform(3, 0.003, 0.001))
    run("a", "b")
    assert cells(run.store) == {"a": ["0_0"], "b": ["0_0"]}
    osm.put("b", platform(3, 0.003, 0.001), platform(4, 0.004, 0.001))
    run("a", "b")
    assert ids(run.store, "a", "0_0") == ["way/1", "way/2"]
    assert ids(run.store, "b", "0_0") == ["way/3", "way/4"]


def ten(first):
    """Ten platforms in one cell."""
    return [platform(first + i, 0.001 + i / 1000, 0.001) for i in range(10)]


def test_a_vanished_cell_leaves_the_list_at_once_and_the_bucket_one_run_later(osm, run):
    gone = "osm-cells/a/50_0.json"
    osm.put("a", *ten(1), platform(20, 1.001, 0.001))
    run("a")
    assert gone in files(run.store)
    osm.put("a", *ten(1))
    run("a")
    assert cells(run.store) == {"a": ["0_0"]}
    assert gone in files(run.store)
    osm.put("a", *ten(2))
    run("a")
    assert gone not in files(run.store)


def test_a_region_that_fails_keeps_its_files_and_its_cells(osm, run):
    for region in ("a", "b", "c", "d"):
        osm.put(region, *ten(1))
    run("a", "b", "c", "d")
    published = files(run.store)
    osm.put("a", *ten(2))
    osm.broken.add("a")
    # Over a fifth of the shapes are gone.
    osm.put("b", *ten(1)[:7])
    del osm.bodies["c"]
    osm.put("d", *ten(1), platform(20, 1.001, 0.001))
    counts = run("a", "b", "c", "d")
    assert counts["failed"] == ["a", "b", "c"]
    assert cells(run.store) == {
        "a": ["0_0"],
        "b": ["0_0"],
        "c": ["0_0"],
        "d": ["0_0", "50_0"],
    }
    assert files(run.store) == published | {"osm-cells/d/50_0.json"}
    assert len(ids(run.store, "b", "0_0")) == 10


def test_a_region_without_shapes_is_covered_and_one_never_done_is_not(osm, run):
    osm.put("a", (1, 0, 0, 0.001, 0.001, HOUSE))
    osm.put("b", *ten(1))
    osm.broken.add("b")
    assert run("a", "b")["failed"] == ["b"]
    assert cells(run.store) == {"a": []}


def test_an_unchanged_extract_is_not_downloaded_again(osm, run):
    osm.put("a", *ten(1))
    run("a")
    before = files(run.store), osm.urls.count("https://osm/a")
    counts = run("a")
    assert (counts["unchanged"], counts["sent"]) == (1, 0)
    assert (files(run.store), osm.urls.count("https://osm/a")) == before


def test_the_list_is_sent_after_the_cells_it_names(osm, run, monkeypatch):
    sent = []
    put = obstore.put

    def record(store, key, *args, **kwargs):
        if key == OSM_CELLS_LIST_KEY:
            listed = json.loads(args[0])["regions"]
            named = {f"osm-cells/{r}/{c}.json" for r in listed for c in listed[r]}
            assert named <= files(store)
        sent.append(key)
        return put(store, key, *args, **kwargs)

    monkeypatch.setattr(obstore, "put", record)
    osm.put("a", *ten(1))
    osm.put("b", *ten(1))
    run("a", "b")
    published = [key for key in sent if key.startswith("osm-cells/")]
    assert published[-1] == OSM_CELLS_LIST_KEY


def test_a_run_cut_short_before_the_list_is_made_good_by_the_next(
    osm, run, monkeypatch
):
    osm.put("a", *ten(1), platform(20, 1.001, 0.001))
    run("a")
    osm.put("a", *ten(1))
    put = obstore.put

    def refuse(store, key, *args, **kwargs):
        if key == OSM_CELLS_LIST_KEY:
            raise OSError("no")
        return put(store, key, *args, **kwargs)

    with monkeypatch.context() as patch, pytest.raises(OSError, match="no"):
        patch.setattr(obstore, "put", refuse)
        run("a")
    assert cells(run.store) == {"a": ["0_0", "50_0"]}
    osm.broken.add("a")
    osm.put("a", *ten(2))
    run("a")
    assert cells(run.store) == {"a": ["0_0"]}
    assert "osm-cells/a/50_0.json" in files(run.store)


def test_no_feed_is_read(osm, run, monkeypatch):
    asked = []
    get = obstore.get

    def record(store, key, *args, **kwargs):
        asked.append(key)
        return get(store, key, *args, **kwargs)

    monkeypatch.setattr(obstore, "get", record)
    osm.put("a", *ten(1))
    assert run("a")["shapes"] == 10
    assert asked
    assert all(key.startswith("state/osm-cells") for key in asked)
    assert set(osm.urls) == {REGIONS_URL, "https://osm/a", "https://osm/a.md5"}
