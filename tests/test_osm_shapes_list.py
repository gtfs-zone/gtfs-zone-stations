"""osm-shapes/index.json names the stations that have a shape file and no other, under
OSM's own license, and the same files give the same bytes (docs/adr/0006)."""

import json
import shutil
from pathlib import Path

import pytest
from jsonschema import ValidationError

from gtfs_zone_stations.cli import main
from gtfs_zone_stations.contract import validate
from gtfs_zone_stations.osm_shapes_list import (
    OSM_SHAPES_LIST_KEY,
    build_osm_shapes_list,
)

PUBLISHED = Path(__file__).parent.parent / "fixtures" / "published"
LISTED = json.loads((PUBLISHED / OSM_SHAPES_LIST_KEY).read_text("utf-8"))


def test_list_of_the_fixtures():
    assert build_osm_shapes_list(PUBLISHED) == LISTED
    assert LISTED["stations"] == ["gtfs:f-0000000001:central"]


def test_command_writes_the_list_once_and_nothing_else(tmp_path, capsys):
    out = tmp_path / "out"
    shutil.copytree(PUBLISHED, out)
    (out / OSM_SHAPES_LIST_KEY).unlink()
    before = {path: path.read_bytes() for path in out.rglob("*.json")}
    results = []
    for _ in range(2):
        assert main(["osm-shapes-list", "--out", str(out)]) == 0
        results.append(json.loads(capsys.readouterr().out))
    assert results == [
        {"stations": 1, "written": True},
        {"stations": 1, "written": False},
    ]
    after = {path: path.read_bytes() for path in out.rglob("*.json")}
    assert after.pop(out / OSM_SHAPES_LIST_KEY)
    assert after == before


def test_a_folder_without_shapes_has_an_empty_list(tmp_path):
    assert build_osm_shapes_list(tmp_path)["stations"] == []


@pytest.mark.parametrize(
    "change",
    [
        {"stations": ["osm:node/1001"]},
        {"stations": LISTED["stations"] * 2},
        {"attribution": "someone else"},
        {"license": LISTED["license"] | {"spdxIds": ["CC0-1.0"]}},
    ],
    ids=str,
)
def test_schema_refuses(change):
    with pytest.raises(ValidationError):
        validate("osm-shapes-list", LISTED | change)
