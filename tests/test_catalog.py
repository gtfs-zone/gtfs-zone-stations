"""A feed's license is read as feed-catalog writes it, and an unknown
key in it stops the run (docs/adr/0002). The entries are from data.gtfs.zone/feeds.json,
without the fields a harvest does not read."""

import pytest

from gtfs_zone_stations.catalog import parse_feeds

SFMTA = {
    "feedId": "f-87dcfeeb45",
    "name": "SFMTA",
    "country_code": "US",
    "urls": {
        "scheduled": ["https://muni-gtfs.apps.sfmta.com/data/muni_gtfs-current.zip"]
    },
    "licenses": ["https://www.sfmta.com/reports/gtfs-transit-data"],
    "license": {
        "attributionInstructions": [
            "Derivative versions of the data must bear the attribution text as a"
            " notice, followed by the City and County of San Francisco's warranty"
            " disclaimer (license clause 12). Applications must include SFMTA's"
            " liability disclaimer in their use agreements (clause 4)."
        ],
        "attributionTexts": [
            "Reproduced with permission granted by the City and County of San"
            " Francisco. The information has been provided by means of a"
            " nonexclusive, limited, and revocable license granted by the City and"
            " County of San Francisco."
        ],
        "commercialUseAllowed": "yes",
        "createDerivedProduct": "yes",
        "redistributionAllowed": "yes",
        "shareAlikeOptional": "yes",
        "useWithoutAttribution": "no",
    },
}
AKASHI = {
    "feedId": "f-46ece5ea46",
    "name": "明石市",
    "country_code": "JP",
    "urls": {
        "scheduled": [
            "https://api.gtfs-data.jp/v2/organizations/akashicity/feeds/tacobustacobusmini/files/feed.zip"
        ]
    },
    "licenses": ["https://creativecommons.org/licenses/by/4.0/deed.ja"],
    "license": {
        "commercialUseAllowed": "yes",
        "createDerivedProduct": "yes",
        "redistributionAllowed": "yes",
        "spdxIds": ["CC-BY-2.0", "CC-BY-4.0"],
        "useWithoutAttribution": "no",
    },
}
MWASALAT = {
    "feedId": "f-1b56535528",
    "name": "Mwasalat",
    "country_code": "OM",
    "urls": {"scheduled": ["https://avl.mwasalat.om/data/gtfs/gtfs.zip"]},
    "licenses": ["https://opendata.om/2021/odo-open-data-principles/"],
    "license": {
        "attributionInstructions": [
            "Credit the Source and provide a Link to the License"
        ],
        "commercialUseAllowed": "yes",
        "spdxIds": ["CC-BY-4.0"],
        "useWithoutAttribution": "no",
    },
}


def parse(entry, **license_):
    [feed] = parse_feeds({"feeds": [entry | {"license": entry["license"] | license_}]})
    return feed


def test_flags_and_attribution():
    feed = parse(SFMTA)
    assert feed.license == {
        "urls": SFMTA["licenses"],
        "spdxIds": [],
        "flags": {
            "redistribution_allowed": "yes",
            "create_derived_product": "yes",
            "commercial_use_allowed": "yes",
            "use_without_attribution": "no",
            "share_alike_optional": "yes",
        },
    }
    assert [feed.attribution] == SFMTA["license"]["attributionTexts"]
    assert not feed.blocked


def test_attribution_instructions_do_not_need_an_attribution():
    feed = parse(MWASALAT)
    assert feed.attribution is None
    given = MWASALAT["license"]["attributionInstructions"]
    assert [feed.attribution_instructions] == given
    assert parse(AKASHI).attribution_instructions is None


def test_several_values_are_all_kept():
    feed = parse(
        AKASHI,
        attributionTexts=["One", "Two"],
        attributionInstructions=["Three", "Four"],
    )
    assert feed.license["spdxIds"] == ["CC-BY-2.0", "CC-BY-4.0"]
    assert feed.attribution == "One\nTwo"
    assert feed.attribution_instructions == "Three\nFour"


def test_no_blocks_the_schedule_license_only():
    # Derived: no feed in the catalog has a redistributionAllowed of no.
    no = {"redistributionAllowed": "no"}
    assert parse(AKASHI, **no).blocked
    assert not parse(AKASHI | {"realtimeLicense": no}).blocked


@pytest.mark.parametrize("key", ["redistribution_allowed", "redistribution"])
def test_an_unknown_license_key_stops_the_run(key):
    with pytest.raises(ValueError, match=rf"f-46ece5ea46: .*'{key}'"):
        parse(AKASHI, **{key: "no"})
