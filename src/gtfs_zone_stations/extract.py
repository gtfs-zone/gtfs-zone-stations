"""The stations of one GTFS zip, as published. Ids are compared exactly: one that
differs only by a space is another id, and what it leads to is reported."""

from collections import defaultdict
from collections.abc import Callable
from typing import Any

from gtfs_zone_feed_fetch.reader import Archive

from gtfs_zone_stations.bundle import Row, location_type
from gtfs_zone_stations.lines import Lines, read_lines
from gtfs_zone_stations.table import Cells, Table, UnreadableTable

# Called with a station's stop_id, stops, levels, pathways and lines; the lines are
# None when the feed's files do not give any.
type Publish = Callable[[str, list[Row], list[Row], list[Row], Lines | None], None]


class Homes:
    """Which station a stop belongs to."""

    def __init__(self) -> None:
        self.stations: set[str] = set()
        self.platforms: dict[str, str] = {}
        self.children: dict[str, str] = {}

    def of_child(self, kind: str, parent: str) -> str | None:
        """The station of a row that is not a station itself."""
        if parent in self.stations:
            return parent
        if kind == "4":
            station = self.platforms.get(parent)
            return station if station in self.stations else None
        return None

    def of_id(self, stop_id: str) -> str | None:
        return stop_id if stop_id in self.stations else self.children.get(stop_id)


def extract(archive: Archive, publish: Publish | None) -> dict[str, Any]:
    """Publish each station that is not empty, and return what coverage.json says
    about the feed's rows. Without `publish` everything counts as withheld."""
    stops = Table(archive, "stops")
    if "stop_id" not in stops.columns:
        raise UnreadableTable("stops.txt: no stop_id")
    homes, unusable, with_entrance, orphans = _read_homes(stops)
    found = len(homes.stations) + len(unusable)

    pathways = Table(archive, "pathways")
    from_id, to_id = pathways.getter("from_stop_id"), pathways.getter("to_stop_id")
    kept: dict[str, list[Cells]] = defaultdict(list)
    left_out: list[dict[str, Any]] = []
    withheld = 0
    for cells in pathways:
        if publish is None:
            withheld += 1
            continue
        start, end = homes.of_id(from_id(cells)), homes.of_id(to_id(cells))
        if start is None or end is None:
            left_out.append({"reason": "endWithoutStation", "row": pathways.row(cells)})
        elif start != end:
            left_out.append({"reason": "joinsTwoStations", "row": pathways.row(cells)})
        else:
            kept[start].append(cells)

    wanted = kept.keys() | with_entrance if publish else set()
    unnamed = 0
    lines: dict[str, Any] = {}
    if publish and wanted:
        unnamed, lines["lines"] = _publish(
            archive, homes, wanted, pathways, kept, publish
        )
    reasons = [pathway["reason"] for pathway in left_out]
    kept_pathways = sum(map(len, kept.values()))
    return {
        "stations": {
            "found": found,
            "published": len(wanted),
            "empty": len(homes.stations) - len(wanted) if publish else 0,
            "unusableId": len(unusable) if publish else 0,
            "withheld": 0 if publish else found,
        },
        "pathways": {
            "found": kept_pathways + len(left_out) + withheld,
            "published": kept_pathways,
            "joinsTwoStations": reasons.count("joinsTwoStations"),
            "endWithoutStation": reasons.count("endWithoutStation"),
            "withheld": withheld,
        },
        "leftOutStations": unusable if publish else [],
        "leftOutPathways": left_out,
        "stopsWithoutStation": orphans,
        "unnamedValues": stops.unnamed + pathways.unnamed + unnamed if publish else 0,
        **lines,
    }


def _read_homes(stops: Table) -> tuple[Homes, list[Row], set[str], int]:
    """The homes, the station rows whose id is no use, the stations with an
    entrance, and how many stops should have a station and have none."""
    stop_id, kind_of = stops.getter("stop_id"), stops.getter("location_type")
    parent_of = stops.getter("parent_station")
    homes = Homes()
    unusable: list[Row] = []
    children: list[tuple[str, str, str]] = []
    for cells in stops:
        own, parent = stop_id(cells), parent_of(cells)
        kind = location_type(kind_of(cells))
        if kind == "1":
            if own and own not in homes.stations:
                homes.stations.add(own)
            else:
                unusable.append(stops.row(cells))
        elif parent or kind in ("2", "3", "4"):
            children.append((own, kind, parent))
            if kind == "0":
                homes.platforms.setdefault(own, parent)
    with_entrance: set[str] = set()
    orphans = 0
    for own, kind, parent in children:
        station = homes.of_child(kind, parent)
        if station is None:
            orphans += 1
            continue
        if own:
            homes.children.setdefault(own, station)
        if kind == "2":
            with_entrance.add(station)
    return homes, unusable, with_entrance, orphans


def _publish(
    archive: Archive,
    homes: Homes,
    wanted: set[str],
    pathways: Table,
    kept: dict[str, list[Cells]],
    publish: Publish,
) -> tuple[int, dict[str, Any]]:
    """Read the rows of the wanted stations and publish them; the count of their
    values that have no column name, pathways aside, and what coverage.json says
    about their lines."""
    stops = Table(archive, "stops")
    stop_id, kind_of = stops.getter("stop_id"), stops.getter("location_type")
    parent_of, level_of = stops.getter("parent_station"), stops.getter("level_id")
    own_row: dict[str, Cells] = {}
    children: dict[str, list[Cells]] = defaultdict(list)
    used_levels: set[str] = set()
    for cells in stops:
        kind = location_type(kind_of(cells))
        if kind == "1":
            station = stop_id(cells)
            if station not in wanted or station in own_row:
                continue
            own_row[station] = cells
        else:
            station = homes.of_child(kind, parent_of(cells))
            if station not in wanted:
                continue
            children[station].append(cells)
        used_levels.add(level_of(cells))

    levels = Table(archive, "levels")
    level_id = levels.getter("level_id")
    level_rows: dict[str, list[Cells]] = defaultdict(list)
    for cells in levels:
        if level_id(cells) and level_id(cells) in used_levels:
            level_rows[level_id(cells)].append(cells)

    feed_lines, report = read_lines(
        archive,
        {
            stop_id(cells)
            for station in wanted
            for cells in (own_row[station], *children[station])
        },
    )
    report["stationsWithLines"] = 0
    for station in sorted(wanted):
        rows = [own_row[station], *children[station]]
        used = {level_of(cells) for cells in rows} & level_rows.keys()
        lines = feed_lines.at(map(stop_id, rows)) if feed_lines else None
        report["stationsWithLines"] += bool(lines and lines.routes)
        publish(
            station,
            [stops.row(rows[0]), *stops.sorted_rows(rows[1:], "stop_id")],
            levels.sorted_rows(
                [cells for level in used for cells in level_rows[level]], "level_id"
            ),
            pathways.sorted_rows(
                kept.get(station, []), "pathway_id", "from_stop_id", "to_stop_id"
            ),
            lines,
        )
    return stops.unnamed + levels.unnamed, report
