"""index.json, made from the bundles of a folder and nothing else."""

import json
import math
from pathlib import Path
from typing import Any

from gtfs_zone_stations.bundle import Row
from gtfs_zone_stations.contract import validate
from gtfs_zone_stations.ids import object_key


def build_index(folder: Path) -> dict[str, Any]:
    """The index of every bundle in the folder, ordered by id."""
    paths = [*folder.glob("gtfs/*/*.json"), *folder.glob("osm/*/*.json")]
    entries = [_entry(json.loads(path.read_bytes())) for path in paths]
    entries.sort(key=lambda entry: entry["id"])
    index = {"schemaVersion": 1, "stations": entries}
    validate("index", index)
    return index


def _entry(bundle: dict[str, Any]) -> dict[str, Any]:
    # A bundle's first stop is the station itself.
    station = bundle["stops"][0]
    lat = degrees(station.get("stop_lat", ""), 90)
    lon = degrees(station.get("stop_lon", ""), 180)
    placed = lat is not None and lon is not None
    entry = {
        "id": bundle["id"],
        "path": object_key(bundle["id"]),
        "name": station.get("stop_name", ""),
        "lat": lat if placed else None,
        "lon": lon if placed else None,
        "country": bundle["country"],
        "source": bundle["source"],
        "feedId": bundle["provenance"].get("feedId"),
        "feedName": bundle["provenance"].get("feedName"),
        "counts": bundle["counts"],
        "license": bundle["license"],
        "near": [],
    }
    if "routes" in bundle:
        entry["lines"] = lines_of(bundle["routes"])
    return entry


def lines_of(routes: list[Row]) -> list[dict[str, str]]:
    """The routes as a rider sees them: those that look the same are one line, with
    the first place in the order that any of them has. An empty value is left out."""
    lines: dict[tuple[str, ...], tuple[float, str]] = {}
    for route in routes:
        label = route.get("route_short_name") or route.get("route_long_name", "")
        look = ("route_type", "route_color", "route_text_color")
        line = (label, *(route.get(column, "") for column in look))
        order = route.get("route_sort_order", "")
        place = (_place(order), order)
        lines[line] = min(place, lines.get(line, place))
    return [
        {
            key: value
            for key, value in zip(
                ("label", "type", "color", "textColor", "sortOrder"),
                (*line, order),
                strict=True,
            )
            if value or key in ("label", "type")
        }
        for line, (_, order) in sorted(
            lines.items(), key=lambda item: (item[1], item[0])
        )
    ]


def _place(sort_order: str) -> float:
    """A route_sort_order as a number; one that is not usable comes last."""
    try:
        number = float(sort_order)
    except ValueError:
        return math.inf
    return number if math.isfinite(number) else math.inf


def degrees(value: str, limit: int) -> float | None:
    """A stop_lat or stop_lon as a number, None when it is not a usable one."""
    try:
        number = float(value)
    except ValueError:
        return None
    return number if math.isfinite(number) and abs(number) <= limit else None
