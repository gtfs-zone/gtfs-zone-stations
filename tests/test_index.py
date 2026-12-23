"""index.json holds what its folder's bundles say and nothing else, and the same
bundles give the same bytes (docs/adr/0004). Its lines are the routes that look
different (docs/adr/0007)."""

import json
import shutil
from pathlib import Path

import pytest

from gtfs_zone_stations.cli import main
from gtfs_zone_stations.index import build_index, lines_of

PUBLISHED = Path(__file__).parent.parent / "fixtures" / "published"


def test_index_of_the_fixtures():
    fixture = json.loads((PUBLISHED / "index.json").read_text("utf-8"))
    entries = [entry | {"near": []} for entry in fixture["stations"]]
    entries.sort(key=lambda entry: entry["id"])
    assert build_index(PUBLISHED)["stations"] == entries


def test_command_writes_once(tmp_path, capsys):
    shutil.copytree(PUBLISHED, tmp_path / "out")
    results = []
    for _ in range(2):
        assert main(["index", "--out", str(tmp_path / "out")]) == 0
        results.append(json.loads(capsys.readouterr().out))
    assert results == [
        {"stations": 5, "written": True},
        {"stations": 5, "written": False},
    ]


@pytest.mark.parametrize("lat", ["", "x", "nan", "91"])
def test_unusable_position(tmp_path, lat):
    source = PUBLISHED / "osm/node/1001.json"
    bundle = json.loads(source.read_text("utf-8"))
    bundle["stops"][0]["stop_lat"] = lat
    path = tmp_path / "osm/node/1001.json"
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps(bundle))
    (entry,) = build_index(tmp_path)["stations"]
    assert (entry["lat"], entry["lon"]) == (None, None)


def test_routes_that_look_the_same_are_one_line():
    routes = [
        {"route_id": "a", "route_short_name": "10", "route_sort_order": "12"},
        {"route_id": "b", "route_short_name": "10", "route_sort_order": "9"},
        {"route_id": "c", "route_short_name": "10", "route_color": "FF0000"},
        {"route_id": "d", "route_long_name": "Night", "route_sort_order": "x"},
        {"route_id": "e", "route_short_name": "2", "route_sort_order": "10"},
    ]
    assert lines_of(routes) == [
        {"label": "10", "type": "", "sortOrder": "9"},
        {"label": "2", "type": "", "sortOrder": "10"},
        {"label": "10", "type": "", "color": "FF0000"},
        {"label": "Night", "type": "", "sortOrder": "x"},
    ]
    assert lines_of(routes[::-1]) == lines_of(routes)
