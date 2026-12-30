"""The OSM shapes near OSM's own transit objects, in the cells of a fixed grid
(ADR 0008). Nothing here knows of a feed or a station."""

import json
import math
from collections import defaultdict
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

import numpy as np
import shapely
from shapely.geometry.base import BaseGeometry

from gtfs_zone_stations.contract import to_json, validate
from gtfs_zone_stations.osm import (
    METRES_PER_DEGREE,
    Shape,
    is_building,
    is_building_part,
    is_station_shape,
    read_near,
    read_tagged,
)
from gtfs_zone_stations.osm_shapes import ATTRIBUTION, LICENSE, element_order

OSM_CELLS_LIST_KEY = "osm-cells/index.json"
# Cells of 0.02 degrees. Whole cells to a degree, so that a browser that multiplies
# gets the same cell.
CELLS_PER_DEGREE = 50
# How far a shape may be from the nearest transit object.
TRANSIT_METRES = 200
# How far its nearest node may be, which is more where a long wall passes by. To read
# from further away takes far longer: most of a city's buildings are near transit.
_READ_METRES = 250
_TRANSIT_TAGS = (
    ("railway", "station"),
    ("railway", "halt"),
    ("railway", "platform"),
    ("railway", "subway_entrance"),
    ("railway", "train_station_entrance"),
    ("public_transport", "station"),
    ("public_transport", "platform"),
)


def is_published_building(tags: Mapping[str, str]) -> bool:
    """The whole rule for buildings: change it here to publish fewer."""
    return is_building(tags) or is_building_part(tags)


def _is_published(shape: Shape) -> bool:
    node = _is_node(shape)
    return is_station_shape(shape.tags, node=node) or (
        not node and is_published_building(shape.tags)
    )


def _is_transit_object(shape: Shape) -> bool:
    """A station, an entrance of one, or a platform. A platform node is only a stop's
    sign."""
    kinds = {value for key, value in _TRANSIT_TAGS if shape.tags.get(key) == value}
    return bool(kinds - {"platform"} if _is_node(shape) else kinds)


def _is_node(shape: Shape) -> bool:
    return shape.id.startswith("node/")


def write_cells(osm_file: Path, region_id: str, out: Path) -> tuple[list[str], int]:
    """Write the cells of a region to an empty folder. Returns their keys, and how
    many shapes are in them, each counted once."""
    transit = [
        s for s in read_tagged(osm_file, *_TRANSIT_TAGS) if _is_transit_object(s)
    ]
    nearby = read_near(
        osm_file, (shape.geometry.bounds for shape in transit), _READ_METRES
    )
    shapes = near_transit([shape for shape in nearby if _is_published(shape)], transit)
    keys = []
    for cell, found in by_cell(shapes).items():
        body = to_json(_file(found))
        validate("osm-cell", json.loads(body))
        key = f"osm-cells/{region_id}/{cell}.json"
        (out / key).parent.mkdir(parents=True, exist_ok=True)
        (out / key).write_bytes(body)
        keys.append(key)
    return keys, len(shapes)


def cells_list(keys: Mapping[str, Iterable[str]]) -> bytes:
    """osm-cells/index.json, from the keys of the files of each covered region."""
    listed = {
        "schemaVersion": 1,
        "license": LICENSE,
        "attribution": ATTRIBUTION,
        "regions": {
            region_id: sorted(Path(key).stem for key in files)
            for region_id, files in keys.items()
        },
    }
    validate("osm-cells-list", listed)
    return to_json(listed)


def near_transit(shapes: list[Shape], transit: list[Shape]) -> list[Shape]:
    """The shapes within TRANSIT_METRES of a transit object."""
    if not shapes or not transit:
        return []
    solid = _valid([_surface(shape.geometry) for shape in shapes])
    bounds = shapely.bounds(solid)
    latitudes = np.radians((bounds[:, 1] + bounds[:, 3]) / 2)
    # Mercator is as much too large in every direction, by a factor that depends only
    # on the latitude: one tree gives metres at each shape's own.
    tree = shapely.STRtree(
        shapely.transform(
            _valid([_surface(shape.geometry) for shape in transit]), _mercator
        )
    )
    (found, _), distances = tree.query_nearest(
        shapely.transform(solid, _mercator), return_distance=True, all_matches=False
    )
    metres = distances * METRES_PER_DEGREE * np.cos(latitudes[found])
    return [shapes[i] for i in found[metres <= TRANSIT_METRES].tolist()]


def _mercator(degrees: Any) -> Any:  # noqa: ANN401
    # Infinite at the poles.
    latitudes = np.radians(np.clip(degrees[:, 1], -89, 89))
    return np.column_stack(
        [degrees[:, 0], np.degrees(np.arcsinh(np.tan(latitudes)))],
    )


def _surface(geometry: BaseGeometry) -> BaseGeometry:
    """A closed line as the area within, so that a shape inside a mapped station is
    at it."""
    if geometry.geom_type == "LineString" and geometry.is_ring:
        return shapely.Polygon(geometry)
    return geometry


def _valid(geometries: list[BaseGeometry]) -> Any:  # noqa: ANN401
    # An outline that crosses itself is published as it is, but cannot be measured.
    return shapely.make_valid(np.array(geometries, dtype=object))


def by_cell(shapes: list[Shape]) -> dict[str, list[Shape]]:
    """The shapes in each cell, as x_y counted from 0, 0. A shape is whole in every
    cell it touches."""
    cells = defaultdict(list)
    for shape in sorted(shapes, key=element_order):
        for x, y in _touched(shape.geometry):
            cells[f"{x}_{y}"].append(shape)
    return dict(cells)


def _touched(geometry: BaseGeometry) -> list[tuple[int, int]]:
    west, south, east, north = (
        math.floor(degrees * CELLS_PER_DEGREE) for degrees in geometry.bounds
    )
    cells = [(x, y) for x in range(west, east + 1) for y in range(south, north + 1)]
    if len(cells) == 1:
        return cells
    solid = shapely.make_valid(geometry)
    return [cell for cell in cells if solid.intersects(_box(*cell))]


def _box(x: int, y: int) -> BaseGeometry:
    return shapely.box(*(side / CELLS_PER_DEGREE for side in (x, y, x + 1, y + 1)))


def _file(shapes: list[Shape]) -> dict[str, Any]:
    return {
        "type": "FeatureCollection",
        "schemaVersion": 1,
        "license": LICENSE,
        "attribution": ATTRIBUTION,
        "features": [
            {
                "type": "Feature",
                "id": shape.id,
                "geometry": shapely.geometry.mapping(shape.geometry),
                "properties": shape.tags,
            }
            for shape in shapes
        ],
    }
