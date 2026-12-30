"""One file per GTFS station with the OSM shapes that are there (ADR 0006)."""

import json
import math
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from functools import partial
from pathlib import Path
from typing import Any

import numpy as np
import shapely
from shapely.geometry.base import BaseGeometry

from gtfs_zone_stations.contract import to_json, validate, write_changed
from gtfs_zone_stations.ids import osm_shapes_key
from gtfs_zone_stations.index import degrees
from gtfs_zone_stations.levels import parse_levels
from gtfs_zone_stations.osm import (
    METRES_PER_DEGREE,
    Shape,
    is_building,
    is_building_part,
    is_station_shape,
    read_shapes,
)

# How far a shape may be from the nearest placed stop of the station, and from
# the station itself when it is all that has a position.
NODE_METRES = 30
STATION_METRES = 100

LICENSE = {
    "urls": ["https://opendatacommons.org/licenses/odbl/1-0/"],
    "spdxIds": ["ODbL-1.0"],
    "flags": {
        "redistribution_allowed": "yes",
        "create_derived_product": "yes",
        "commercial_use_allowed": "yes",
        "use_without_attribution": "no",
        "share_alike_optional": "no",
    },
}
ATTRIBUTION = "\u00a9 OpenStreetMap contributors"
_ELEMENT_ORDER = ("node", "way", "relation")

type Position = tuple[float, float]


@dataclass(frozen=True)
class Place:
    """Where a station is: longitudes and latitudes, and how far around them."""

    id: str
    positions: list[Position]
    metres: int


def publish_osm_shapes(osm_file: Path, bundles: Path, out: Path) -> dict[str, int]:
    """Write the shapes of every GTFS station in `bundles` that the file has any
    for. A station without any is counted: another file may cover it."""
    return write_osm_shapes(osm_file, list(places_of(bundles)), out)


def write_osm_shapes(osm_file: Path, places: list[Place], out: Path) -> dict[str, int]:
    """`publish_osm_shapes` for these places only."""
    shapes = read_shapes(osm_file, [p for place in places for p in place.positions])
    counts = {"stations": len(places), "withShapes": 0, "shapes": 0, "written": 0}
    for id_, found in assign(places, shapes):
        body = to_json(_file(id_, found))
        validate("osm-shapes", json.loads(body))
        counts["withShapes"] += 1
        counts["shapes"] += len(found)
        counts["written"] += write_changed(out / osm_shapes_key(id_), body)
    return counts


def places_of(bundles: Path) -> Iterator[Place]:
    for path in sorted(bundles.glob("gtfs/*/*.json")):
        if place := place_of(json.loads(path.read_bytes())):
            yield place


def place_of(bundle: dict[str, Any]) -> Place | None:
    """None when neither the station nor any stop in it has a usable position."""
    # A bundle's first stop is the station itself.
    station, *children = bundle["stops"]
    if positions := sorted({p for stop in children if (p := _position(stop))}):
        return Place(bundle["id"], positions, NODE_METRES)
    if position := _position(station):
        return Place(bundle["id"], [position], STATION_METRES)
    return None


def _position(stop: dict[str, str]) -> Position | None:
    lon = degrees(stop.get("stop_lon", ""), 180)
    lat = degrees(stop.get("stop_lat", ""), 90)
    # 0, 0 is what an empty position turns into in many exports.
    return None if lon is None or lat is None or lon == lat == 0 else (lon, lat)


def assign(
    places: Iterable[Place], shapes: list[Shape]
) -> Iterator[tuple[str, list[Shape]]]:
    """The shapes of each place that has any. A shape can be at several places."""
    # An outline that crosses itself is published as it is, but cannot be measured.
    solid = np.array([shape.geometry for shape in shapes], dtype=object)
    crossed = ~shapely.is_valid(solid)
    solid[crossed] = shapely.make_valid(solid[crossed])
    tree = shapely.STRtree(solid)
    for place in places:
        found = _at(place, shapes, solid, tree)
        if found:
            yield place.id, [shapes[i] for i in sorted(found)]


def _at(place: Place, shapes: list[Shape], solid: Any, tree: Any) -> set[int]:  # noqa: ANN401
    to_metres = partial(_to_metres, place.positions[0])
    positions = np.array(place.positions)
    placed = shapely.multipoints(to_metres(positions))
    margin = place.metres / _scale(place.positions[0])
    box = shapely.box(*positions.min(axis=0) - margin, *positions.max(axis=0) + margin)

    def distance(geometry: BaseGeometry) -> float:
        return shapely.distance(shapely.transform(geometry, to_metres), placed)

    found: set[int] = set()
    outlines: list[int] = []
    for i in tree.query(box, predicate="intersects").tolist():
        tags = shapes[i].tags
        node = shapes[i].id.startswith("node/")
        metres = distance(solid[i])
        if is_station_shape(tags, node=node) and metres <= place.metres:
            found.add(i)
        if metres == 0 and is_building(tags):
            outlines.append(i)
        if metres == 0 and is_building_part(tags):
            found.add(i)
    found.update(outlines)
    for outline in outlines:
        for i in tree.query(solid[outline], predicate="intersects").tolist():
            if is_building_part(shapes[i].tags) and shapely.intersects(
                shapely.point_on_surface(solid[i]), solid[outline]
            ):
                found.add(i)
    return found


def _to_metres(origin: Position, degrees_: Any) -> Any:  # noqa: ANN401
    return (degrees_ - np.array(origin)) * _scale(origin)


def _scale(origin: Position) -> Any:  # noqa: ANN401
    shrink = max(math.cos(math.radians(origin[1])), 0.01)
    return np.array([METRES_PER_DEGREE * shrink, METRES_PER_DEGREE])


def _file(id_: str, shapes: list[Shape]) -> dict[str, Any]:
    return {
        "type": "FeatureCollection",
        "schemaVersion": 1,
        "id": id_,
        "license": LICENSE,
        "attribution": ATTRIBUTION,
        "features": [_feature(shape) for shape in sorted(shapes, key=element_order)],
    }


def element_order(shape: Shape) -> tuple[int, int]:
    element, _, number = shape.id.partition("/")
    return _ELEMENT_ORDER.index(element), int(number)


def _feature(shape: Shape) -> dict[str, Any]:
    properties: dict[str, Any] = {
        "tags": shape.tags,
        "levels": parse_levels(shape.tags.get("level", "")),
    }
    if "repeat_on" in shape.tags:
        properties["repeatOn"] = parse_levels(shape.tags["repeat_on"])
    return {
        "type": "Feature",
        "id": shape.id,
        "geometry": shapely.geometry.mapping(shape.geometry),
        "properties": properties,
    }
