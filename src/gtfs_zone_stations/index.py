"""index.json, made from the bundles of a folder and nothing else."""

import json
import math
from pathlib import Path
from typing import Any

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
    return {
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


def degrees(value: str, limit: int) -> float | None:
    """A stop_lat or stop_lon as a number, None when it is not a usable one."""
    try:
        number = float(value)
    except ValueError:
        return None
    return number if math.isfinite(number) and abs(number) <= limit else None
