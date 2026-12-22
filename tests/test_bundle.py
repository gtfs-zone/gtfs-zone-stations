"""Counts are plain row counts, and only a station with no pathway and no
entrance is empty (docs/adr/0005-every-station-that-is-not-empty.md)."""

import pytest

from gtfs_zone_stations.bundle import count_rows, is_empty


def test_counts_by_location_type():
    types = ["1", "0", "", " 0 ", "2", "3", "4", "9"]
    stops = [{"stop_id": str(i), "location_type": t} for i, t in enumerate(types)]
    stops.append({"stop_id": "no column"})
    assert count_rows(stops, [{"level_id": "a"}], []) == {
        "platforms": 4,
        "entrances": 1,
        "genericNodes": 1,
        "boardingAreas": 1,
        "levels": 1,
        "pathways": 0,
    }


@pytest.mark.parametrize(
    ("pathways", "entrances", "empty"),
    [(0, 0, True), (1, 0, False), (0, 1, False), (1, 1, False)],
)
def test_is_empty(pathways, entrances, empty):
    counts = count_rows(
        [{"location_type": "1"}, {"location_type": "0"}]
        + [{"location_type": "2"}] * entrances,
        [{"level_id": "a"}],
        [{"pathway_id": "p"}] * pathways,
    )
    assert is_empty(counts) is empty
