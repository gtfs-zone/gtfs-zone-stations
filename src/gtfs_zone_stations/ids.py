"""Bundle ids, and the object key each one is stored under."""

import hashlib
import re

_FEED_ID = re.compile(r"f-[0-9a-f]+")
_OSM_ELEMENT = re.compile(r"(node|way|relation)/[1-9][0-9]*")


def gtfs_id(feed_id: str, stop_id: str) -> str:
    return _checked(f"gtfs:{feed_id}:{stop_id}")


def osm_id(element_type: str, element_id: int) -> str:
    return _checked(f"osm:{element_type}/{element_id}")


def object_key(bundle_id: str) -> str:
    """The key of a bundle, relative to the index.

    A stop_id is hashed, not escaped: escapes are decoded differently by servers
    and tools, and cannot hold case on every file system or any length.
    """
    source, _, rest = bundle_id.partition(":")
    if source == "osm" and _OSM_ELEMENT.fullmatch(rest):
        return f"osm/{rest}.json"
    feed_id, _, stop_id = rest.partition(":")
    if source == "gtfs" and _FEED_ID.fullmatch(feed_id) and stop_id:
        digest = hashlib.sha256(stop_id.encode()).hexdigest()[:32]
        return f"gtfs/{feed_id}/{digest}.json"
    raise ValueError(f"not a bundle id: {bundle_id!r}")


def osm_shapes_key(bundle_id: str) -> str:
    """The key of the OSM shapes at a GTFS station, relative to the index."""
    key = object_key(bundle_id)
    if not key.startswith("gtfs/"):
        raise ValueError(f"not a GTFS bundle id: {bundle_id!r}")
    return f"osm-shapes/{key}"


def _checked(bundle_id: str) -> str:
    object_key(bundle_id)
    return bundle_id
