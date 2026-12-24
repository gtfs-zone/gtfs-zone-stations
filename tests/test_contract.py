"""The schemas in schema/ accept the fixtures and refuse what the ADRs rule out,
and equal data is written as equal bytes (docs/adr/0004)."""

import json
from copy import deepcopy
from pathlib import Path

import pytest
from jsonschema import ValidationError

from gtfs_zone_stations.bundle import count_rows, is_empty
from gtfs_zone_stations.contract import to_json, validate
from gtfs_zone_stations.ids import object_key, osm_shapes_key

FIXTURES = Path(__file__).parent.parent / "fixtures"
PUBLISHED = FIXTURES / "published"


def read(path):
    return json.loads(path.read_text("utf-8"))


INDEX = read(PUBLISHED / "index.json")
COVERAGE = read(PUBLISHED / "coverage.json")
BUNDLES = {
    str(path.relative_to(PUBLISHED)): read(path)
    for source in ("gtfs", "osm")
    for path in sorted((PUBLISHED / source).glob("**/*.json"))
}
EMPTY = read(FIXTURES / "empty-station.json")
CENTRAL = BUNDLES[object_key("gtfs:f-0000000001:central")]
SHAPES = read(PUBLISHED / osm_shapes_key(CENTRAL["id"]))


def test_index_matches_bundles():
    validate("index", INDEX)
    assert {entry["path"] for entry in INDEX["stations"]} == BUNDLES.keys()
    ids = {entry["id"] for entry in INDEX["stations"]}
    for entry in INDEX["stations"]:
        bundle = BUNDLES[entry["path"]]
        assert entry["path"] == object_key(entry["id"])
        for key in ("id", "source", "country", "counts", "license"):
            assert entry[key] == bundle[key]
        assert entry["feedId"] == bundle["provenance"].get("feedId")
        assert ids.issuperset(entry["near"])


@pytest.mark.parametrize("bundle", [*BUNDLES.values(), EMPTY], ids=lambda b: b["id"])
def test_bundle_is_consistent(bundle):
    validate("bundle", bundle)
    rows = bundle["stops"], bundle["levels"], bundle["pathways"]
    assert bundle["counts"] == count_rows(*rows)
    stop_ids = {stop["stop_id"] for stop in bundle["stops"]}
    for pathway in bundle["pathways"]:
        assert {pathway["from_stop_id"], pathway["to_stop_id"]} <= stop_ids
    used = {stop.get("level_id", "") for stop in bundle["stops"]} - {""}
    assert used == {level["level_id"] for level in bundle["levels"]}
    calls = bundle.get("stopRoutes", {})
    assert calls.keys() <= stop_ids
    route_ids = [route["route_id"] for route in bundle.get("routes", [])]
    assert route_ids == sorted({id_ for ids in calls.values() for id_ in ids})


def test_only_the_empty_station_is_left_out():
    assert is_empty(EMPTY["counts"])
    assert not any(is_empty(bundle["counts"]) for bundle in BUNDLES.values())


def test_coverage_accounts_for_everything():
    validate("coverage", COVERAGE)
    for feed in COVERAGE["feeds"]:
        for kind in ("stations", "pathways"):
            assert 2 * feed[kind]["found"] == sum(feed[kind].values())
        published = [
            entry for entry in INDEX["stations"] if entry["feedId"] == feed["feedId"]
        ]
        assert feed["stations"]["published"] == len(published)
        assert feed["pathways"]["published"] == sum(
            entry["counts"]["pathways"] for entry in published
        )
        with_lines = [entry for entry in published if entry.get("lines")]
        lines = feed.get("lines", {"stationsWithLines": 0})
        assert lines["stationsWithLines"] == len(with_lines)
        assert ("lines" in feed) == bool(published)
        assert feed["stations"]["unusableId"] == len(feed["leftOutStations"])
        for reason in ("joinsTwoStations", "endWithoutStation"):
            listed = [p for p in feed["leftOutPathways"] if p["reason"] == reason]
            assert feed["pathways"][reason] == len(listed)


def test_unknown_columns_are_valid():
    bundle = deepcopy(CENTRAL)
    for table in ("stops", "levels", "pathways"):
        bundle[table][0]["Some vendor's column"] = "kept"
    validate("bundle", bundle)


@pytest.mark.parametrize(
    "change",
    [
        {"grade": "A"},
        {"schemaVersion": 2},
        {"source": "osm"},
        {"provenance": CENTRAL["provenance"] | {"zipSha256": "1" * 64}},
        {"stops": [{"stop_id": "central", "stop_lat": 46.9}]},
        {"routes": [{"route_id": "red", "route_desc": "not taken"}]},
        {"stopRoutes": {"central-1": []}},
        {
            "license": {
                "urls": [],
                "spdxIds": [],
                "flags": {"redistribution_allowed": "no"},
            }
        },
    ],
    ids=str,
)
def test_bundle_schema_refuses(change):
    with pytest.raises(ValidationError):
        validate("bundle", CENTRAL | change)


def test_lines_are_all_there_or_absent():
    bundle = deepcopy(CENTRAL)
    del bundle["routes"]
    with pytest.raises(ValidationError):
        validate("bundle", bundle)
    del bundle["stopRoutes"]
    validate("bundle", bundle)


@pytest.mark.parametrize(
    "change",
    [
        {"id": "osm:node/1001"},
        {"license": CENTRAL["license"]},
        {"attribution": "someone else"},
        {"features": []},
        {"features": [SHAPES["features"][0] | {"id": "node/0"}]},
        {"extractDate": "2026-12-20"},
    ],
    ids=str,
)
def test_osm_shapes_schema_refuses(change):
    validate("osm-shapes", SHAPES)
    with pytest.raises(ValidationError):
        validate("osm-shapes", SHAPES | change)


def test_withheld_feed_publishes_no_rows():
    coverage = deepcopy(COVERAGE)
    coverage["feeds"][0]["reason"] = "redistribution_not_allowed"
    with pytest.raises(ValidationError):
        validate("coverage", coverage)


def test_equal_data_gives_equal_bytes():
    reordered = dict(reversed(CENTRAL.items()))
    assert to_json(reordered) == to_json(CENTRAL)
    assert json.loads(to_json(CENTRAL)) == CENTRAL
    assert to_json({"b": "S\u00fcd", "a": 1}) == '{"a":1,"b":"S\u00fcd"}\n'.encode()
