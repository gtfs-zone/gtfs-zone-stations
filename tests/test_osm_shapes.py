"""The OSM file of a station holds what is mapped there and nothing from next door,
under OSM's own license, and equal input writes nothing (docs/adr/0006)."""

import json
import shutil
from pathlib import Path

import osmium
import pytest
from shapely.geometry import LineString, Polygon

from gtfs_zone_stations.cli import main
from gtfs_zone_stations.contract import validate
from gtfs_zone_stations.ids import osm_shapes_key
from gtfs_zone_stations.osm import Shape, read_shapes
from gtfs_zone_stations.osm_shapes import (
    NODE_METRES,
    STATION_METRES,
    Place,
    assign,
    place_of,
)
from gtfs_zone_stations.osm_shapes_list import OSM_SHAPES_LIST_KEY

FIXTURES = Path(__file__).parent.parent / "fixtures"
PUBLISHED = FIXTURES / "published"
OSM = FIXTURES / "osm" / "central.osm"
KEY = osm_shapes_key("gtfs:f-0000000001:central")
EXPECTED = json.loads((PUBLISHED / KEY).read_text("utf-8"))
STEPS = {"highway": "steps"}


def run(capsys, osm, bundles, *more):
    assert (
        main(["osm-shapes", "--osm", str(osm), "--bundles", str(bundles), *more]) == 0
    )
    return json.loads(capsys.readouterr().out)


def line(id_, lon, lat, tags):
    return Shape(id_, tags, LineString([(lon, lat), (lon, lat + 0.00001)]))


def square(id_, lon, lat, half, tags):
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    ring = [(lon + x * half, lat + y * half) for x, y in corners]
    return Shape(id_, tags, Polygon(ring))


def found(place, *shapes):
    return {shape.id for _, group in assign([place], list(shapes)) for shape in group}


def test_the_fixture_station(tmp_path, capsys):
    counts = run(capsys, OSM, PUBLISHED, "--out", str(tmp_path))
    assert counts == {"stations": 4, "withShapes": 1, "shapes": 9, "written": 1}
    written = {path for path in tmp_path.rglob("*") if path.is_file()}
    assert written == {tmp_path / KEY, tmp_path / OSM_SHAPES_LIST_KEY}
    file = json.loads((tmp_path / KEY).read_bytes())
    assert file == EXPECTED
    validate("osm-shapes", file)


def test_license_and_attribution(tmp_path, capsys):
    run(capsys, OSM, PUBLISHED, "--out", str(tmp_path))
    file = json.loads((tmp_path / KEY).read_bytes())
    assert file["license"]["spdxIds"] == ["ODbL-1.0"]
    assert file["license"]["urls"] == ["https://opendatacommons.org/licenses/odbl/1-0/"]
    assert file["attribution"] == "\u00a9 OpenStreetMap contributors"


def test_rerun_and_other_format_write_nothing(tmp_path, capsys):
    pbf = tmp_path / "central.osm.pbf"
    with osmium.SimpleWriter(pbf) as writer:
        for element in osmium.FileProcessor(OSM):
            writer.add(element)
    out = tmp_path / "out"
    assert run(capsys, OSM, PUBLISHED, "--out", str(out))["written"] == 1
    first = (out / KEY).read_bytes()
    for file in (OSM, pbf):
        assert run(capsys, file, PUBLISHED, "--out", str(out))["written"] == 0
    assert (out / KEY).read_bytes() == first


def test_a_file_of_another_region_changes_nothing(tmp_path, capsys):
    shutil.copytree(PUBLISHED, tmp_path / "data")
    osm = tmp_path / "elsewhere.osm"
    osm.write_text(
        '<osm version="0.6"><node id="1" lat="1" lon="1">'
        '<tag k="entrance" v="yes"/></node></osm>'
    )
    before = (tmp_path / "data" / KEY).read_bytes()
    counts = run(capsys, osm, tmp_path / "data")
    assert (counts["withShapes"], counts["written"]) == (0, 0)
    assert (tmp_path / "data" / KEY).read_bytes() == before


def test_multipolygon():
    shapes = {shape.id: shape for shape in read_shapes(OSM, [(7.44, 46.949)])}
    platform = shapes["relation/201"].geometry
    assert len(platform.interiors) == 1
    assert platform.exterior.is_ccw
    # Its members have no tags of their own; relation 202 is not closed.
    assert not {"way/103", "way/104", "relation/202"} & shapes.keys()


def test_two_outer_rings(tmp_path):
    nodes, ways = [], []
    for way in (1, 2):
        for i, (x, y) in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
            lon, lat = 7.44 + way * 0.0005 + x * 0.0001, 46.949 + y * 0.0001
            nodes.append(f'<node id="{way * 10 + i}" lat="{lat:.7f}" lon="{lon:.7f}"/>')
        refs = "".join(f'<nd ref="{way * 10 + i % 4}"/>' for i in range(5))
        ways.append(f'<way id="{way}">{refs}</way>')
    relation = (
        '<relation id="7"><member type="way" ref="1" role="outer"/>'
        '<member type="way" ref="2" role="outer"/><tag k="type" v="multipolygon"/>'
        '<tag k="railway" v="platform"/></relation>'
    )
    osm = tmp_path / "two.osm"
    osm.write_text(f'<osm version="0.6">{"".join(nodes + ways)}{relation}</osm>')
    (shape,) = read_shapes(osm, [(7.44, 46.949)])
    assert shape.id == "relation/7"
    assert len(shape.geometry.geoms) == 2


def test_distance():
    place = Place("a", [(0.0, 60.0)], NODE_METRES)
    # At 60 degrees north a degree of longitude is half as long.
    near = line("way/1", 0.0005, 60.0, STEPS)
    far = line("way/2", 0.0006, 60.0, STEPS)
    assert found(place, near, far) == {"way/1"}


def test_buildings_and_parts():
    place = Place("a", [(0.0, 0.0)], NODE_METRES)
    shapes = [
        square("way/1", 0, 0, 0.001, {"building": "yes"}),
        square("way/2", 0.0008, 0, 0.0001, {"building:part": "yes"}),
        # Beside the placed stop, but not around it.
        square("way/3", 0.0002, 0, 0.0001, {"building": "office"}),
        # Touches the outline from outside.
        square("way/4", 0.0012, 0, 0.0002, {"building:part": "yes"}),
    ]
    assert found(place, *shapes) == {"way/1", "way/2"}


def test_a_shape_can_be_at_two_stations():
    places = [Place(id_, [(0.0, 0.0)], NODE_METRES) for id_ in "ab"]
    shapes = [line("way/1", 0.0, 0.0, STEPS)]
    assert [(id_, len(group)) for id_, group in assign(places, shapes)] == [
        ("a", 1),
        ("b", 1),
    ]


def test_an_outline_that_crosses_itself():
    bow = Polygon([(0, 0), (0.0001, 0.0001), (0.0001, 0), (0, 0.0001)])
    shape = Shape("way/1", {"indoor": "room"}, bow)
    ((_, (kept,)),) = assign([Place("a", [(0.0, 0.0)], NODE_METRES)], [shape])
    assert kept.geometry.equals_exact(bow)


@pytest.mark.parametrize(
    ("children", "place"),
    [
        ([("7.1", "46.1"), ("", "")], Place("x", [(7.1, 46.1)], NODE_METRES)),
        ([("", ""), ("0", "0")], Place("x", [(7.0, 46.0)], STATION_METRES)),
    ],
    ids=["the placed stops", "the station"],
)
def test_place(children, place):
    stops = [
        {"stop_id": str(i), "stop_lon": lon, "stop_lat": lat}
        for i, (lon, lat) in enumerate([("7.0", "46.0"), *children])
    ]
    assert place_of({"id": "x", "stops": stops}) == place


def test_no_position_at_all():
    assert place_of({"id": "x", "stops": [{"stop_id": "a"}, {"stop_id": "b"}]}) is None
