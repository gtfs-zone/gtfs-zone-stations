"""The schedule feeds in data.gtfs.zone/feeds.json, cut down to what a harvest reads."""

from dataclasses import dataclass
from typing import Any

FEEDS_URL = "https://data.gtfs.zone/feeds.json"
FLAGS = (
    "redistribution_allowed",
    "create_derived_product",
    "commercial_use_allowed",
    "use_without_attribution",
    "share_alike_optional",
)


@dataclass(frozen=True)
class CatalogFeed:
    id: str
    name: str
    country: str | None
    # Best first.
    urls: tuple[str, ...]
    # As in a bundle, but redistribution_allowed can be no.
    license: dict[str, Any]
    attribution: str | None

    @property
    def blocked(self) -> bool:
        return self.license["flags"].get("redistribution_allowed") == "no"


def parse_feeds(doc: dict[str, Any]) -> list[CatalogFeed]:
    """Every feed with a scheduled URL."""
    feeds = [_parse_feed(entry) for entry in doc["feeds"]]
    feeds = [feed for feed in feeds if feed.urls]
    if not feeds:
        # Taken as true, it would delete every bundle.
        raise ValueError("the catalog lists no schedule feed")
    return feeds


def _parse_feed(entry: dict[str, Any]) -> CatalogFeed:
    # The catalog has only `licenses`, a list of URLs, so far. The rest is
    # read under its Transitland Atlas name, beside it or in a `license` object.
    fields = {**entry, **(entry.get("license") or {})}
    flags = {name: fields[name] for name in FLAGS if fields.get(name) is not None}
    for name, value in flags.items():
        if value not in ("yes", "no", "unknown"):
            raise ValueError(f"{entry['feedId']}: {name} is {value!r}")
    spdx_id = fields.get("spdx_identifier")
    return CatalogFeed(
        id=entry["feedId"],
        name=entry["name"],
        country=entry.get("country_code"),
        urls=tuple(entry["urls"].get("scheduled") or ()),
        license={
            "urls": entry.get("licenses") or [],
            "spdxIds": [spdx_id] if spdx_id else [],
            "flags": flags,
        },
        attribution=fields.get("attribution_text") or None,
    )
