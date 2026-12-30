"""Which Geofabrik extracts cover the stations, and their download (ADR 0003)."""

import hashlib
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
import shapely

from gtfs_zone_stations.osm_shapes import Place

REGIONS_URL = "https://download.geofabrik.de/index-v1.json"

# The extracts the OSM cells are cut from (ADR 0008), by their id in REGIONS_URL. They
# are the smallest ones around the stations of the feeds published in December 2026.
# Name no region that has smaller ones, such as a continent: name those that are needed.
CELL_REGIONS = (
    "alberta",
    "alsace",
    "arnsberg-regbez",
    "austria",
    "belgium",
    "berlin",
    "bourgogne",
    "brandenburg",
    "bremen",
    "bulgaria",
    "central-zone",
    "centre",
    "centro",
    "chile",
    "detmold-regbez",
    "duesseldorf-regbez",
    "freiburg-regbez",
    "greater-manchester",
    "hamburg",
    "haute-normandie",
    "hessen",
    "hong-kong",
    "hungary",
    "ile-de-france",
    "islas-baleares",
    "java",
    "jihocesky",
    "jihomoravsky",
    "kanto",
    "karlsruhe-regbez",
    "kent",
    "kralovehradecky",
    "liberecky",
    "liechtenstein",
    "lubuskie",
    "luxembourg",
    "madrid",
    "mazowieckie",
    "mecklenburg-vorpommern",
    "mittelfranken",
    "morocco",
    "muenster-regbez",
    "new-south-wales",
    "niederbayern",
    "niedersachsen",
    "norcal",
    "nord-est",
    "northern-zone",
    "oberbayern",
    "oberfranken",
    "oberpfalz",
    "pais-vasco",
    "peru",
    "picardie",
    "podkarpackie",
    "praha",
    "quebec",
    "rheinland-pfalz",
    "rhone-alpes",
    "romania",
    "saarland",
    "sachsen",
    "sachsen-anhalt",
    "schwaben",
    "scotland",
    "shikoku",
    "slovakia",
    "slovenia",
    "socal",
    "southcoast-admreg",
    "southern-zone",
    "stredocesky",
    "stuttgart-regbez",
    "sudeste",
    "sweden",
    "switzerland",
    "taiwan",
    "thueringen",
    "tuebingen-regbez",
    "unterfranken",
    "us/illinois",
    "us/maryland",
    "us/massachusetts",
    "us/michigan",
    "us/minnesota",
    "us/new-jersey",
    "us/new-york",
    "us/pennsylvania",
    "us/rhode-island",
    "us/washington",
    "ustecky",
    "west-midlands",
)


@dataclass(frozen=True)
class Region:
    id: str
    url: str


def extracts(index: dict[str, Any]) -> dict[str, Region]:
    """Every region that has an extract, by its id."""
    listed = [feature["properties"] for feature in index["features"]]
    return {
        region["id"]: Region(region["id"], url)
        for region in listed
        if (url := region["urls"].get("pbf"))
    }


def places_by_region(
    index: dict[str, Any], places: Iterable[Place]
) -> dict[Region, list[Place]]:
    """The places of each region that has any. A place goes to the smallest region
    around it; one that is in no region is left out."""
    areas = []
    for feature in index["features"]:
        properties = feature["properties"]
        if url := properties["urls"].get("pbf"):
            shape = shapely.make_valid(shapely.geometry.shape(feature["geometry"]))
            areas.append((shape.area, Region(properties["id"], url), shape))
    areas.sort(key=lambda area: (area[0], area[1].id))
    tree = shapely.STRtree([shape for _, _, shape in areas])
    found = defaultdict(list)
    for place in places:
        around = tree.query(shapely.Point(place.positions[0]), predicate="intersects")
        if len(around):
            found[areas[min(around.tolist())][1]].append(place)
    return dict(sorted(found.items(), key=lambda item: item[0].id))


def published_md5(client: httpx.Client, region: Region) -> str:
    response = client.get(f"{region.url}.md5", follow_redirects=True)
    return response.raise_for_status().text.split()[0]


def download(client: httpx.Client, region: Region, path: Path, md5: str) -> None:
    """Raise ValueError when the file is not the one the checksum is of."""
    digest = hashlib.md5(usedforsecurity=False)
    with (
        client.stream("GET", region.url, follow_redirects=True) as response,
        path.open("wb") as out,
    ):
        response.raise_for_status()
        for chunk in response.iter_bytes(1 << 20):
            digest.update(chunk)
            out.write(chunk)
    if digest.hexdigest() != md5:
        raise ValueError(f"{region.id}: the download does not match its checksum")
