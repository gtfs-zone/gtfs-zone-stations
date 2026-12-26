"""The schedule feeds in data.gtfs.zone/feeds.json, cut down to what a harvest reads."""

from dataclasses import dataclass
from typing import Any

FEEDS_URL = "https://data.gtfs.zone/feeds.json"
# A flag's name in `license` -> its name in a bundle.
FLAGS = {
    "redistributionAllowed": "redistribution_allowed",
    "createDerivedProduct": "create_derived_product",
    "commercialUseAllowed": "commercial_use_allowed",
    "useWithoutAttribution": "use_without_attribution",
    "shareAlikeOptional": "share_alike_optional",
}
# Every key feed-catalog's licenses.py can write.
LICENSE_KEYS = {*FLAGS, "spdxIds", "attributionTexts", "attributionInstructions"}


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
    attribution_instructions: str | None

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
    license_ = entry.get("license", {})
    # A renamed redistributionAllowed must stop the run: read as absent, it would
    # publish a feed that is not allowed.
    if unknown := license_.keys() - LICENSE_KEYS:
        raise ValueError(f"{entry['feedId']}: unknown in license: {sorted(unknown)}")
    flags = {ours: license_[key] for key, ours in FLAGS.items() if key in license_}
    for name, value in flags.items():
        if value not in ("yes", "no", "unknown"):
            raise ValueError(f"{entry['feedId']}: {name} is {value!r}")
    return CatalogFeed(
        id=entry["feedId"],
        name=entry["name"],
        country=entry.get("country_code"),
        urls=tuple(entry["urls"].get("scheduled") or ()),
        license={
            "urls": entry.get("licenses") or [],
            "spdxIds": license_.get("spdxIds", []),
            "flags": flags,
        },
        # One per line: a bundle has one text, and a feed can list several.
        attribution="\n".join(license_.get("attributionTexts", [])) or None,
        attribution_instructions="\n".join(license_.get("attributionInstructions", []))
        or None,
    )
