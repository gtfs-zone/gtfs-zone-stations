"""Every bundle id has one object key of its own, safe in a URL and on disk."""

import re

import pytest

from gtfs_zone_stations.ids import gtfs_id, object_key, osm_id

FEED = "f-0000000001"
STOP_IDS = [
    "a",
    "A",
    "a ",
    " a",
    "a\n",
    "a/b",
    "a%2Fb",
    "a b",
    "a:b",
    ".",
    "..",
    "../a",
    "a.json",
    "S\u00fcd",
    "Su\u0308d",
    "\u6771\u4eac\u99c5",
    "x" * 5000,
    "x" * 5001,
]


def test_keys_are_distinct_and_safe():
    keys = [object_key(gtfs_id(FEED, stop_id)) for stop_id in STOP_IDS]
    assert len({key.lower() for key in keys}) == len(STOP_IDS)
    for key in keys:
        assert re.fullmatch(rf"gtfs/{FEED}/[0-9a-f]{{32}}\.json", key)


def test_known_keys():
    """Published paths: a change here moves every bundle."""
    assert (
        object_key("gtfs:f-0000000001:central")
        == "gtfs/f-0000000001/8cb6279a8e1b12a9677497cc5c71e903.json"
    )
    assert object_key(osm_id("node", 1001)) == "osm/node/1001.json"


def test_feeds_do_not_share_keys():
    assert object_key(gtfs_id("f-01", "a")) != object_key(gtfs_id("f-02", "a"))


@pytest.mark.parametrize(
    "bundle_id",
    [
        "",
        "central",
        "gtfs:f-01",
        "gtfs:f-01:",
        "gtfs:../x:a",
        "osm:node/0",
        "osm:area/1",
        "osm:node/1/../2",
    ],
)
def test_rejects_other_ids(bundle_id):
    with pytest.raises(ValueError, match="not a bundle id"):
        object_key(bundle_id)
