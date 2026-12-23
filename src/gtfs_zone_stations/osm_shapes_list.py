"""osm-shapes/index.json: which stations have OSM shapes (ADR 0006). Made from the
shape files of a folder and nothing else."""

import json
from pathlib import Path
from typing import Any

from gtfs_zone_stations.contract import validate
from gtfs_zone_stations.osm_shapes import ATTRIBUTION, LICENSE

OSM_SHAPES_LIST_KEY = "osm-shapes/index.json"


def build_osm_shapes_list(folder: Path) -> dict[str, Any]:
    """The list of every shape file in the folder, ordered by station id."""
    paths = folder.glob("osm-shapes/gtfs/*/*.json")
    listed = {
        "schemaVersion": 1,
        "license": LICENSE,
        "attribution": ATTRIBUTION,
        "stations": sorted(json.loads(path.read_bytes())["id"] for path in paths),
    }
    validate("osm-shapes-list", listed)
    return listed
