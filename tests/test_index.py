"""index.json holds what its folder's bundles say and nothing else, and the same
bundles give the same bytes (docs/adr/0004)."""

import json
import shutil
from pathlib import Path

import pytest

from gtfs_zone_stations.cli import main
from gtfs_zone_stations.index import build_index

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
