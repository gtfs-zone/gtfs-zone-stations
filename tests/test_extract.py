"""Stations are published row by row as the feed has them, and what fits no bundle
is reported (docs/adr/0005-every-station-that-is-not-empty.md)."""

import io
import zipfile

import pytest
from gtfs_zone_feed_fetch.reader import Archive

from gtfs_zone_stations.extract import extract
from gtfs_zone_stations.table import UnreadableTable

STOPS = """\
stop_id,stop_name,location_type,parent_station,level_id,Odd column
hall,Hall,3,a,l1,
a," A, the ""first""\r\nstation ",1,,,x
p,,,a,l0,
door,Door, 2 ,a,l1,
board,,4,p,l9,
b,B,1,,,
bp,,0,b,,
bdoor,,2,b,,
quiet,Quiet,1,,,
qp,,0,quiet,l1,
bus,Bus stop,0,,,
lost,,2,nowhere,,
nested,,2,p,,
"""
LEVELS = "level_id,level_index\nl1,0\nl0,-1\nunused,5\n"
PATHWAYS = """\
pathway_id,from_stop_id,to_stop_id,pathway_mode
2,hall,p,1
1,door,hall,1
3,p,board,1
cross,hall,bp,1
bus,p,bus,1
gone,p,no such stop,1
space,p,hall ,1
"""


def run(files, publish=True):
    body = io.BytesIO()
    with zipfile.ZipFile(body, "w") as archive:
        for name, text in files.items():
            data = text if isinstance(text, bytes) else text.encode()
            archive.writestr(f"{name}.txt", data)
    bundles = {}

    def keep(stop_id, *tables):
        assert stop_id not in bundles
        bundles[stop_id] = tables

    with zipfile.ZipFile(body) as archive:
        report = extract(Archive(archive), keep if publish else None)
    return bundles, report


def ids(rows, column="stop_id"):
    return [row[column] for row in rows]


def test_stations_and_report():
    bundles, report = run({"stops": STOPS, "levels": LEVELS, "pathways": PATHWAYS})
    assert list(bundles) == ["a", "b"]
    stops, levels, pathways, lines = bundles["a"]
    assert lines is None
    assert ids(stops) == ["a", "board", "door", "hall", "p"]
    assert stops[0] == {
        "stop_id": "a",
        "stop_name": ' A, the "first"\r\nstation ',
        "location_type": "1",
        "parent_station": "",
        "level_id": "",
        "Odd column": "x",
    }
    assert stops[2]["location_type"] == " 2 "
    assert ids(levels, "level_id") == ["l0", "l1"]
    assert ids(pathways, "pathway_id") == ["1", "2", "3"]
    assert ids(bundles["b"][0]) == ["b", "bdoor", "bp"]
    assert bundles["b"][1:3] == ([], [])

    assert report["stations"] == {
        "found": 3,
        "published": 2,
        "empty": 1,
        "unusableId": 0,
        "withheld": 0,
    }
    assert report["pathways"] == {
        "found": 7,
        "published": 3,
        "joinsTwoStations": 1,
        "endWithoutStation": 3,
        "withheld": 0,
    }
    left_out = {p["row"]["pathway_id"]: p["reason"] for p in report["leftOutPathways"]}
    assert left_out == {
        "cross": "joinsTwoStations",
        "bus": "endWithoutStation",
        "gone": "endWithoutStation",
        "space": "endWithoutStation",
    }
    assert report["stopsWithoutStation"] == 2


def test_row_order_does_not_change_a_station():
    def shuffled(text):
        header, *rows = text.replace("\r\n", " ").splitlines()
        return "\n".join([header, *reversed(rows)])

    tables = {"stops": STOPS.replace("\r\n", " "), "levels": LEVELS}
    tables["pathways"] = PATHWAYS
    turned = {name: shuffled(text) for name, text in tables.items()}
    assert run(tables)[0] == run(turned)[0]


def test_station_with_a_used_or_empty_id_is_reported():
    stops = (
        "stop_id,stop_name,location_type,parent_station\n"
        "a,first,1,\na,second,1,\n,no id,1,\nd,,2,a\nd,again,2,a\n,no id,2,a\n"
    )
    pathways = "pathway_id,from_stop_id,to_stop_id\n1,,d\n"
    bundles, report = run({"stops": stops, "pathways": pathways})
    assert [row["stop_name"] for row in bundles["a"][0]] == [
        "first",
        "no id",
        "",
        "again",
    ]
    assert ids(report["leftOutStations"], "stop_name") == ["second", "no id"]
    assert report["stations"]["found"] == 3
    assert report["stations"]["unusableId"] == 2
    assert report["pathways"]["endWithoutStation"] == 1


def test_values_without_a_column_name_are_counted():
    stops = (
        "\ufeffstop_id, location_type,parent_station,,stop_id\n"
        "a,1\n\nd,2,a,unnamed,other,past the header\nq,1,,not kept,\n"
    )
    bundles, report = run({"stops": stops})
    assert bundles["a"][0] == [
        {"stop_id": "a", "location_type": "1", "parent_station": ""},
        {"stop_id": "d", "location_type": "2", "parent_station": "a"},
    ]
    assert report["unnamedValues"] == 3


def test_withheld_feed_is_only_counted():
    bundles, report = run({"stops": STOPS, "pathways": PATHWAYS}, publish=False)
    assert bundles == {}
    assert report["stations"]["withheld"] == report["stations"]["found"] == 3
    assert report["pathways"]["withheld"] == report["pathways"]["found"] == 7
    assert report["leftOutPathways"] == report["leftOutStations"] == []


@pytest.mark.parametrize(
    "stops",
    [b"stop_id,stop_name\na,Z\xfcrich\n", b"", b"id,location_type\na,1\n"],
)
def test_unreadable_stops(stops):
    with pytest.raises(UnreadableTable):
        run({"stops": stops})
