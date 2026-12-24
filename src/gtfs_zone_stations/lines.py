"""Which routes call at which stops, from stop_times, trips and routes (ADR 0007).

stop_times.txt can be over 1 GB, so pyarrow streams it and only the pairs of a stop
and a route are kept.
"""

import csv
import io
import logging
import zipfile
import zlib
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from typing import Any

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
from gtfs_zone_feed_fetch.reader import Archive
from pyarrow import csv as arrow_csv

from gtfs_zone_stations.bundle import Row
from gtfs_zone_stations.table import Table, UnreadableTable

log = logging.getLogger(__name__)

BLOCK = 4 * 1024 * 1024

ROUTE_COLUMNS = (
    "route_id",
    "agency_id",
    "route_short_name",
    "route_long_name",
    "route_type",
    "route_color",
    "route_text_color",
    "route_sort_order",
)


@dataclass(frozen=True)
class Lines:
    """The route rows, and by stop_id the route_ids that call there. A stop where
    none calls is not in it."""

    routes: list[Row]
    stop_routes: dict[str, list[str]]


@dataclass(frozen=True)
class FeedLines:
    routes: dict[str, Row]
    stop_routes: dict[str, list[str]]

    def at(self, stop_ids: Iterable[str]) -> Lines:
        calls = {
            stop_id: self.stop_routes[stop_id]
            for stop_id in stop_ids
            if stop_id in self.stop_routes
        }
        used = sorted({route_id for ids in calls.values() for route_id in ids})
        return Lines([self.routes[route_id] for route_id in used], calls)


def read_lines(
    archive: Archive, stop_ids: set[str]
) -> tuple[FeedLines | None, dict[str, Any]]:
    """What calls at those stops, None when the files do not say, and what
    coverage.json says about it."""
    for name in ("routes", "trips", "stop_times"):
        if not archive.has(name):
            return None, {"reason": f"no_{name}_txt", "callsWithoutRoute": 0}
    try:
        lines, without_route = _read(archive, stop_ids)
    # The stations are published without lines rather than not at all. zipfile raises
    # RuntimeError for an encrypted file and for an unknown compression.
    except (
        UnreadableTable,
        zipfile.BadZipFile,
        zlib.error,
        EOFError,
        RuntimeError,
    ) as exc:
        log.warning("no lines: %s: %s", type(exc).__name__, exc)
        return None, {"reason": "unreadable_table", "callsWithoutRoute": 0}
    return lines, {"reason": None, "callsWithoutRoute": without_route}


def _read(archive: Archive, stop_ids: set[str]) -> tuple[FeedLines, int]:
    routes = _read_routes(archive)
    route_ids = list(routes)
    route_of = _read_trips(archive, route_ids)
    stops = sorted(stop_ids - {""})
    wanted = pa.array([stop_id.encode() for stop_id in stops], pa.binary())
    pairs: set[int] = set()
    without_route = 0
    columns = ("trip_id", "stop_id"), ("pickup_type", "drop_off_type")
    for trip, stop, pickup, drop_off in _batches(archive, "stop_times", *columns):
        at = pc.index_in(stop, value_set=wanted)
        nobody = pc.and_(pc.equal(pickup, b"1"), pc.equal(drop_off, b"1"))
        kept = pc.and_not(pc.is_valid(at), nobody)
        at, trips = at.filter(kept).to_numpy(), trip.filter(kept).dictionary_encode()
        found = [route_of.get(trip_id, -1) for trip_id in trips.dictionary.to_pylist()]
        route = np.array(found, np.int64)[trips.indices.to_numpy()]
        known = route >= 0
        without_route += len(route) - int(known.sum())
        pairs.update(
            np.unique(at[known].astype(np.int64) * len(routes) + route[known]).tolist()
        )
    stop_routes: dict[str, list[str]] = {}
    for pair in pairs:
        stop_index, route_index = divmod(pair, len(routes))
        stop_routes.setdefault(stops[stop_index], []).append(route_ids[route_index])
    for calling in stop_routes.values():
        calling.sort()
    return FeedLines(routes, stop_routes), without_route


def _read_routes(archive: Archive) -> dict[str, Row]:
    """By route_id; of two rows with one id the first keeps it."""
    table = Table(archive, "routes")
    if "route_id" not in table.columns:
        raise UnreadableTable("routes.txt: no route_id")
    columns = [column for column in ROUTE_COLUMNS if column in table.columns]
    getters = [table.getter(column) for column in columns]
    routes: dict[str, Row] = {}
    for cells in table:
        row = {column: get(cells) for column, get in zip(columns, getters, strict=True)}
        if row["route_id"]:
            routes.setdefault(row["route_id"], row)
    return routes


def _read_trips(archive: Archive, route_ids: list[str]) -> dict[bytes, int]:
    """By trip_id, the place in `route_ids` of the trip's route. A feed can have
    millions of trips, so a trip costs no more than its id and an entry."""
    places = {route_id.encode(): i for i, route_id in enumerate(route_ids)}
    route_of: dict[bytes, int] = {}
    for trip, route in _batches(archive, "trips", ("trip_id", "route_id")):
        for trip_id, route_id in zip(trip.to_pylist(), route.to_pylist(), strict=True):
            place = places.get(route_id)
            if place is not None:
                route_of[trip_id] = place
    return route_of


def _batches(
    archive: Archive,
    name: str,
    required: tuple[str, ...],
    optional: tuple[str, ...] = (),
) -> Iterator[list[pa.Array]]:
    """Those columns of a file as bytes, one array each; an optional one that is
    missing is empty. The header comes as a row too: skipping it is an error when
    nothing follows, and it holds no id that is looked for."""
    table = Table(archive, name)
    if missing := [column for column in required if column not in table.columns]:
        raise UnreadableTable(f"{name}.txt: no {missing[0]}")
    places = [table.columns.get(column) for column in (*required, *optional)]
    used = {str(place): pa.binary() for place in places if place is not None}
    # Rows that are shorter or longer than the header, which arrow refuses.
    uneven: list[str] = []

    def keep(row: arrow_csv.InvalidRow) -> str:
        uneven.append(row.text)
        return "skip"

    def cells(rows: list[list[str]], place: int | None) -> pa.Array:
        return pa.array(
            [
                row[place].encode() if place is not None and place < len(row) else b""
                for row in rows
            ],
            pa.binary(),
        )

    try:
        with archive.archive.open(archive.members[name]) as file:
            for batch in arrow_csv.open_csv(
                file,
                arrow_csv.ReadOptions(
                    use_threads=False,
                    block_size=BLOCK,
                    column_names=[str(i) for i in range(table.width)],
                ),
                arrow_csv.ParseOptions(
                    newlines_in_values=True, invalid_row_handler=keep
                ),
                arrow_csv.ConvertOptions(include_columns=list(used), column_types=used),
            ):
                empty = pa.repeat(pa.scalar(b"", pa.binary()), len(batch))
                yield [
                    empty if place is None else batch.column(str(place))
                    for place in places
                ]
                if uneven:
                    rows = list(csv.reader(io.StringIO("\n".join(uneven), newline="")))
                    uneven.clear()
                    yield [cells(rows, place) for place in places]
    except (pa.ArrowInvalid, UnicodeDecodeError, csv.Error) as exc:
        raise UnreadableTable(f"{name}.txt: {type(exc).__name__}") from exc
