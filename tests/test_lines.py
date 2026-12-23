"""A stop has the routes that stop_times, trips and routes say call there, whatever
the CSV looks like, and files that do not say cost no station
(docs/adr/0007-lines-from-stop-times.md)."""

import io
import zipfile

import pytest
from gtfs_zone_feed_fetch.reader import Archive

from gtfs_zone_stations import lines
from gtfs_zone_stations.lines import read_lines

ROUTES = """\
route_id,route_short_name,route_type,route_url
r1,1,3,https://example.org
r2,2,3,
r1,again,3,
unused,9,3,
"""
TRIPS = "route_id,trip_id\nr1,t1\nr2,t2\nr2,t3\ngone,lost\n"
STOP_TIMES = """\
trip_id,stop_id,stop_headsign,pickup_type,drop_off_type
t1,a,,0,0
t1,b,,,1
t2,a,"to
""b"", c",1,0
t3,a,,,
t3,pass,,1,1
t3,other,,,
t3,,,,
lost,a,,,
unknown,b,,,
"""
FILES = {"routes": ROUTES, "trips": TRIPS, "stop_times": STOP_TIMES}
WANTED = {"a", "b", "pass", "never", ""}
CALLS = {"a": ["r1", "r2"], "b": ["r1"]}


def zipped(files):
    body = io.BytesIO()
    with zipfile.ZipFile(body, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, text in files.items():
            data = text if isinstance(text, bytes) else text.encode()
            archive.writestr(f"{name}.txt", data)
    return body


def read(files):
    with zipfile.ZipFile(zipped(files)) as archive:
        return read_lines(Archive(archive), WANTED)


def test_routes_by_stop():
    found, report = read(FILES)
    assert found.stop_routes == CALLS
    assert report == {"reason": None, "callsWithoutRoute": 2}
    at_b = found.at(["b", "never"])
    assert at_b.stop_routes == {"b": ["r1"]}
    assert at_b.routes == [
        {"route_id": "r1", "route_short_name": "1", "route_type": "3"}
    ]


@pytest.mark.parametrize(
    "stop_times",
    [
        STOP_TIMES.replace("\n", "\r\n"),
        "\ufeff" + STOP_TIMES,
        "\n" + STOP_TIMES.replace("trip_id,", " trip_id ,"),
        STOP_TIMES.replace(",0,0\n", ",0,0,past the header\n"),
        STOP_TIMES.replace("t3,a,,,\n", "t3,a\n"),
        STOP_TIMES.replace("t3,a,,,\n", 't3,"a","x\ny"\n'),
    ],
    ids=["crlf", "bom", "blank line", "long rows", "short rows", "short quoted"],
)
def test_csv_as_feeds_write_it(stop_times):
    found, report = read(FILES | {"stop_times": stop_times})
    assert found.stop_routes == CALLS
    assert report["callsWithoutRoute"] == 2


def test_blocks_do_not_matter(monkeypatch):
    monkeypatch.setattr(lines, "BLOCK", 64)
    assert read(FILES)[0].stop_routes == CALLS


def test_calls_without_the_optional_columns():
    stop_times = "stop_id,trip_id\na,t1\n"
    assert read(FILES | {"stop_times": stop_times})[0].stop_routes == {"a": ["r1"]}


@pytest.mark.parametrize("name", FILES)
def test_a_file_with_only_a_header_is_read(name):
    found, report = read(FILES | {name: FILES[name].splitlines()[0]})
    assert found.stop_routes == {}
    assert report["reason"] is None


@pytest.mark.parametrize("name", FILES)
def test_missing_and_unreadable_files(name):
    without = {other: text for other, text in FILES.items() if other != name}
    assert read(without) == (None, {"reason": f"no_{name}_txt", "callsWithoutRoute": 0})
    for text in ("", "id\n1\n", FILES[name].encode("utf-16")):
        found, report = read(FILES | {name: text})
        assert (found, report["reason"]) == (None, "unreadable_table")


def test_a_damaged_file_costs_only_the_lines():
    rows = "".join(f"t1,x{i * 7919 % 10007},,,\n" for i in range(20_000))
    body = bytearray(zipped(FILES | {"stop_times": STOP_TIMES + rows}).getvalue())
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        info = archive.getinfo("stop_times.txt")
    middle = info.header_offset + info.compress_size // 2
    body[middle : middle + 50] = bytes(50)
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        found, report = read_lines(Archive(archive), WANTED)
    assert (found, report["reason"]) == (None, "unreadable_table")
