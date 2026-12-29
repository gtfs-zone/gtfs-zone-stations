"""The indoor, platform, stair, entrance and building shapes near some places, from
any file osmium reads.

The file is read several times instead of being held in memory: what is kept grows
with the number of places. Only a temporary file grows with the OSM file, by 16 bytes
a node.
"""

import logging
import math
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import numpy as np
import osmium
import shapely
from osmium.osm import NODE, RELATION, WAY
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.geometry.base import BaseGeometry

log = logging.getLogger(__name__)

# How far from a place an element is still read. A way is found by its nodes, so
# a building around a place needs one within this distance.
READ_METRES = 500
METRES_PER_DEGREE = 111_320
# Cells of 0.005 degrees, in the units osmium stores positions in.
_UNITS_PER_DEGREE = 10_000_000
_CELL_UNITS = 50_000
_CELL_ROWS = 100_000
# What osmium's sparse_file_array writes for each node, in file order.
_STORED_NODE = np.dtype([("id", "<u8"), ("lon", "<i4"), ("lat", "<i4")])
_CHUNK = 5_000_000

# The tags that say what a shape is, which floor it is on, how high it is and how
# it is used. Others are left out.
TAGS = frozenset(
    {
        "access",
        "area",
        "building",
        "building:levels",
        "building:levels:underground",
        "building:min_level",
        "building:part",
        "conveying",
        "covered",
        "door",
        "entrance",
        "height",
        "highway",
        "incline",
        "indoor",
        "layer",
        "level",
        "level:ref",
        "local_ref",
        "location",
        "max_level",
        "min_height",
        "min_level",
        "name",
        "public_transport",
        "railway",
        "ramp",
        "ref",
        "repeat_on",
        "roof:height",
        "roof:levels",
        "roof:shape",
        "room",
        "stairs",
        "step_count",
        "tunnel",
        "wheelchair",
        "width",
    }
)
_PATHS = frozenset({"footway", "path", "pedestrian"})
_ENTRANCES = frozenset({"subway_entrance", "train_station_entrance"})
_INDOOR_AREAS = frozenset({"room", "area", "corridor", "level"})

# West, south, east, north.
type Box = tuple[float, float, float, float]


@dataclass(frozen=True)
class Shape:
    # The element, as way/123.
    id: str
    tags: dict[str, str]
    geometry: BaseGeometry


def is_building(tags: Mapping[str, str]) -> bool:
    return tags.get("building", "no") != "no"


def is_building_part(tags: Mapping[str, str]) -> bool:
    return tags.get("building:part", "no") != "no"


def is_station_shape(tags: Mapping[str, str], *, node: bool) -> bool:
    """Whether the element is one of those of ADR 0006, buildings aside."""
    highway = tags.get("highway")
    indoor = tags.get("indoor", "no")
    if (
        highway == "elevator"
        or indoor == "door"
        or tags.get("entrance", "no") != "no"
        or tags.get("railway") in _ENTRANCES
    ):
        return True
    # A platform node is a stop's sign, and indoor=yes on a node says that a shop or
    # a machine is not outside: neither is a shape.
    return not node and (
        indoor != "no"
        or highway in {"steps", "corridor"}
        or (highway in _PATHS and "level" in tags)
        or (highway is not None and tags.get("conveying", "no") != "no")
        or tags.get("railway") in {"platform", "platform_edge"}
        or tags.get("public_transport") == "platform"
    )


def _is_wanted(tags: Mapping[str, str], *, node: bool = False) -> bool:
    if not node and (is_building(tags) or is_building_part(tags)):
        return True
    return is_station_shape(tags, node=node)


def _is_area(tags: Mapping[str, str]) -> bool:
    """Whether a closed way with these tags is a surface, not a line."""
    if "area" in tags:
        return tags["area"] != "no"
    return (
        is_building(tags)
        or is_building_part(tags)
        or tags.get("indoor") in _INDOOR_AREAS
        or tags.get("highway") == "elevator"
        or tags.get("railway") == "platform"
        or tags.get("public_transport") == "platform"
    )


def read_shapes(path: Path, places: Iterable[tuple[float, float]]) -> list[Shape]:
    """The shapes near the places, given as longitude and latitude."""
    return read_near(
        path, (place * 2 for place in places), READ_METRES, TAGS.__contains__
    )


def read_near(
    path: Path,
    boxes: Iterable[Box],
    metres: int,
    keep: Callable[[str], bool] = lambda _: True,
) -> list[Shape]:
    """The shapes with a node within the metres of a box, and some that are further
    away, with the tags whose key is to be kept."""
    cells = _cells(boxes, metres)
    with TemporaryDirectory(prefix="osm-shapes-") as folder:
        wanted, complete = (
            Path(folder) / "wanted.osm.pbf",
            Path(folder) / "near.osm.pbf",
        )
        _write_wanted(path, cells, wanted, Path(folder) / "nodes")
        _add_references(path, wanted, complete)
        return list(_shapes(complete, keep))


def read_tagged(path: Path, *tags: tuple[str, str]) -> list[Shape]:
    """All shapes of the file that have one of the tags, given as key and value."""
    with TemporaryDirectory(prefix="osm-shapes-") as folder:
        tagged, complete = (
            Path(folder) / "tagged.osm.pbf",
            Path(folder) / "complete.osm.pbf",
        )
        with osmium.SimpleWriter(tagged) as writer:
            for element in osmium.FileProcessor(path).with_filter(
                osmium.filter.TagFilter(*tags)
            ):
                if (
                    not element.is_relation()
                    or element.tags.get("type") == "multipolygon"
                ):
                    writer.add(element)
        _add_references(path, tagged, complete)
        return list(_shapes(complete, lambda _: True))


def _add_references(source: Path, elements: Path, target: Path) -> None:
    """Copy the elements with the nodes and ways they need. Apart from the step that
    finds the elements, because osmium's record of ids takes up to 1.6 GB for each
    step when the ids are spread out."""
    with osmium.BackReferenceWriter(target, source) as writer:
        for element in osmium.FileProcessor(elements):
            writer.add(element)


def _cells(boxes: Iterable[Box], metres: int) -> Any:  # noqa: ANN401
    """The sorted keys of the cells within the metres of a box."""
    cells = set()
    for west, south, east, north in boxes:
        south_north = metres / METRES_PER_DEGREE
        west_east = south_north / max(math.cos(math.radians(max(-south, north))), 0.01)
        for x in _span(west, east, west_east):
            cells.update(x * _CELL_ROWS + y for y in _span(south, north, south_north))
    return np.array(sorted(cells), dtype=np.int64)


def _span(low: float, high: float, margin: float) -> range:
    first, last = (
        math.floor(side * _UNITS_PER_DEGREE / _CELL_UNITS)
        for side in (low - margin, high + margin)
    )
    return range(first, last + 1)


def _write_wanted(source: Path, cells: Any, target: Path, nodes: Path) -> None:  # noqa: ANN401
    """Copy the wanted elements that have a node in the cells."""
    near = _nodes_in(source, cells, nodes)
    with osmium.SimpleWriter(target) as writer:
        tagged = osmium.FileProcessor(source, NODE).with_filter(
            osmium.filter.EmptyTagFilter()
        )
        for node in tagged.with_filter(near.id_filter()):
            if _is_wanted(node.tags, node=True):
                writer.add(node)
        ways_and_relations = osmium.FileProcessor(source, WAY | RELATION)
        for element in ways_and_relations.with_filter(near.contains_filter()):
            tags = element.tags
            if element.is_way():
                near.add_way(element.id)
            elif tags.get("type") != "multipolygon":
                continue
            if _is_wanted(tags):
                writer.add(element)


def _nodes_in(source: Path, cells: Any, stored: Path) -> osmium.IdTracker:  # noqa: ANN401
    """The nodes in the cells. To look at each node in Python takes a hundred times
    as long as to have osmium store them all and look at the array."""
    table = osmium.index.create_map(f"sparse_file_array,{stored}")
    with osmium.io.Reader(source, NODE) as reader:
        osmium.apply(reader, osmium.NodeLocationsForWays(table))
    # Writes the rest of the file.
    del table
    near = osmium.IdTracker()
    nodes = np.memmap(stored, dtype=_STORED_NODE, mode="r")
    for start in range(0, len(nodes), _CHUNK):
        chunk = nodes[start : start + _CHUNK]
        # The end of the file is filled up with positions that are in no cell.
        lon = chunk["lon"].astype(np.int64) // _CELL_UNITS
        keys = lon * _CELL_ROWS + chunk["lat"] // _CELL_UNITS
        for id_ in chunk["id"][np.isin(keys, cells)].tolist():
            near.add_node(id_)
    stored.unlink()
    return near


def _shapes(path: Path, keep: Callable[[str], bool]) -> Iterable[Shape]:
    for element in osmium.FileProcessor(path).with_areas():
        if element.is_relation() or (element.is_area() and element.from_way()):
            continue
        # The tags of the elements that are only here for another one are gone.
        if not element.tags:
            continue
        try:
            geometry, id_ = _geometry(element)
        except osmium.InvalidLocationError:
            geometry, id_ = None, f"{element.type_str()}{element.id}"
        if geometry is None:
            log.warning("%s: incomplete or broken geometry, left out", id_)
            continue
        tags = {tag.k: tag.v for tag in element.tags if keep(tag.k)}
        yield Shape(id_, tags, geometry)


def _geometry(element: Any) -> tuple[BaseGeometry | None, str]:  # noqa: ANN401
    if element.is_node():
        return Point(_position(element)), f"node/{element.id}"
    if element.is_way():
        id_ = f"way/{element.id}"
        line = [_position(node) for node in element.nodes]
        if len(line) > 3 and line[0] == line[-1] and _is_area(element.tags):
            return shapely.orient_polygons(Polygon(line)), id_
        return (LineString(line) if len(set(line)) > 1 else None), id_
    id_ = f"relation/{element.orig_id()}"
    polygons = [
        Polygon(
            [_position(node) for node in outer],
            [
                [_position(node) for node in inner]
                for inner in element.inner_rings(outer)
            ],
        )
        for outer in element.outer_rings()
    ]
    if not polygons:
        return None, id_
    whole = polygons[0] if len(polygons) == 1 else MultiPolygon(polygons)
    return shapely.orient_polygons(whole), id_


def _position(node: Any) -> tuple[float, float]:  # noqa: ANN401
    # Seven decimals are all that OSM has.
    return round(node.lon, 7), round(node.lat, 7)
