"""Only level values the OSM wiki defines are read; anything unclear gives no floor
at all (docs/adr/0006, https://wiki.openstreetmap.org/wiki/Key:level)."""

import pytest

from gtfs_zone_stations.levels import parse_levels


@pytest.mark.parametrize(
    ("value", "levels"),
    [
        ("-1", [-1]),
        ("0;1", [0, 1]),
        ("1; 0;1", [0, 1]),
        ("-0.5", [-0.5]),
        ("0-4", [0, 1, 2, 3, 4]),
        ("-2-1", [-2, -1, 0, 1]),
        ("-3--1", [-3, -2, -1]),
        ("-2;-1;0;0.5;1-3;13", [-2, -1, 0, 0.5, 1, 2, 3, 13]),
        ("-0", [0]),
    ],
)
def test_defined(value, levels):
    assert parse_levels(value) == levels


@pytest.mark.parametrize(
    "value",
    ["", "0,5", "e", "0;e", "0;", "?", "+1", "4-1", "1-1", "0.5-2.5", "0-9999", "1e3"],
)
def test_unclear(value):
    assert parse_levels(value) == []
