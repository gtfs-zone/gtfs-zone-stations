"""Every schedule feed is accounted for in coverage.json, an unchanged input writes
nothing, and a blocked or departed feed loses its bundles (docs/adr/0002, 0004)."""

import hashlib
import json
import zipfile

import obstore
import pytest
from gtfs_zone_feed_fetch.store import INDEX_KEY
from obstore.store import LocalStore
from test_catalog import AKASHI, MWASALAT, SFMTA

from gtfs_zone_stations.catalog import parse_feeds
from gtfs_zone_stations.cli import main
from gtfs_zone_stations.contract import validate
from gtfs_zone_stations.harvest import harvest
from gtfs_zone_stations.ids import object_key
from gtfs_zone_stations.zips import stored_zips

STOPS = "stop_id,location_type,parent_station\na,1,\nd,2,a\nb,1,\ne,2,b\nq,1,\n"


def url(feed_id):
    return f"https://example.org/{feed_id}.zip"


def entry(feed_id, **fields):
    urls = {"scheduled": [url(f"{feed_id}-other"), url(feed_id)]}
    return {"feedId": feed_id, "name": f"Feed {feed_id}", "urls": urls} | fields


class World:
    """A catalog, a schedule bucket in a folder, and the output folder."""

    def __init__(self, root):
        self.bucket, self.out = root / "bucket", root / "out"
        self.bucket.mkdir()
        self.store = LocalStore(self.bucket)
        self.index = {}
        self.catalog = {}

    def add(self, feed_id, body=None, **fields):
        self.catalog[feed_id] = entry(feed_id, **fields)
        if body is None:
            return
        sha256 = hashlib.sha256(body).hexdigest()
        key = f"gtfs/{sha256}.zip"
        obstore.put(self.store, key, body)
        self.index[url(feed_id)] = {
            "url": url(feed_id),
            "checked": "",
            "outcome": "ok",
            "key": key,
            "kind": "zip",
        }

    def zip(self, stops=STOPS, name="stops.txt", note="", more=None):
        path = self.bucket / "new.zip"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr(name, stops)
            archive.writestr("feed_info.txt", note)
            for file, text in (more or {}).items():
                archive.writestr(file, text)
        return path.read_bytes()

    def run(self, *only):
        obstore.put(self.store, INDEX_KEY, json.dumps({"urls": self.index}).encode())
        feeds = parse_feeds({"feeds": list(self.catalog.values())})
        return harvest(feeds, stored_zips(self.store, feeds), self.out, only)

    def coverage(self):
        coverage = json.loads((self.out / "coverage.json").read_text())
        validate("coverage", coverage)
        return {feed["feedId"]: feed for feed in coverage["feeds"]}

    def files(self):
        return {
            str(path.relative_to(self.out)): (
                path.read_bytes(),
                path.stat().st_mtime_ns,
            )
            for path in self.out.rglob("*")
            if path.is_file()
        }


@pytest.fixture
def world(tmp_path):
    return World(tmp_path)


def test_every_feed_is_accounted_for(world):
    world.add("f-01", world.zip(), licenses=["https://example.org/terms"])
    world.add("f-02", world.zip(note="2"), license={"redistributionAllowed": "no"})
    world.add("f-03")
    world.add("f-04", b"PK\x03\x04 not a zip")
    world.add("f-05", world.zip(name="agency.txt"))
    world.add("f-06", world.zip(stops="no,id\n1,2\n"))
    world.add("f-07", world.zip(note="gone"))
    (world.bucket / world.index[url("f-07")]["key"]).unlink()
    world.catalog["f-08"] = entry("f-08") | {"urls": {"vehicles": ["x"]}}
    assert world.run()["failed"] == 0

    coverage = world.coverage()
    assert {id_: feed["reason"] for id_, feed in coverage.items()} == {
        "f-01": None,
        "f-02": "redistribution_not_allowed",
        "f-03": "no_stored_zip",
        "f-04": "unreadable_zip",
        "f-05": "no_stops_txt",
        "f-06": "unreadable_table",
        "f-07": "no_stored_zip",
    }
    assert coverage["f-01"]["stations"]["published"] == 2
    assert coverage["f-01"]["stations"]["empty"] == 1
    assert coverage["f-02"]["stations"]["withheld"] == 3
    paths = {object_key(f"gtfs:f-01:{stop_id}") for stop_id in "ab"}
    others = {"coverage.json", "harvest.json", "index.json"}
    assert world.files().keys() == paths | others
    for path in paths:
        bundle = json.loads((world.out / path).read_text())
        validate("bundle", bundle)
        assert object_key(bundle["id"]) == path
        assert bundle["license"] == {
            "urls": ["https://example.org/terms"],
            "spdxIds": [],
            "flags": {},
        }


def test_a_real_license_reaches_the_bundle_and_the_index(world):
    fields = {key: SFMTA[key] for key in ("name", "licenses", "license")}
    world.add("f-01", world.zip(), **fields)
    # Derived: no feed in the catalog has this value.
    blocked = fields["license"] | {"redistributionAllowed": "no"}
    world.add("f-02", world.zip(), **fields | {"license": blocked})
    world.run()
    bundle = json.loads((world.out / object_key("gtfs:f-01:a")).read_text())
    validate("bundle", bundle)
    assert bundle["license"]["flags"]["redistribution_allowed"] == "yes"
    assert [bundle["attribution"]] == SFMTA["license"]["attributionTexts"]
    index = json.loads((world.out / "index.json").read_text())
    assert [one["license"] for one in index["stations"]] == [bundle["license"]] * 2
    assert not (world.out / "gtfs/f-02").exists()
    withheld = world.coverage()["f-02"]
    assert withheld["reason"] == "redistribution_not_allowed"
    assert withheld["stations"]["withheld"] == 3


@pytest.mark.parametrize("real", [SFMTA, MWASALAT, AKASHI])
def test_attribution_instructions_are_published_when_given(world, real):
    world.add("f-01", world.zip(), license=real["license"])
    world.run()
    bundle = json.loads((world.out / object_key("gtfs:f-01:a")).read_text())
    validate("bundle", bundle)
    given = real["license"].get("attributionInstructions")
    if given:
        assert [bundle["attributionInstructions"]] == given
    else:
        assert "attributionInstructions" not in bundle


def test_rerun_writes_nothing(world):
    world.add("f-01", world.zip())
    world.run()
    files = world.files()
    assert world.run() == {"read": 0, "failed": 0, "written": 0, "deleted": 0}
    assert world.files() == files


def test_new_zip_rewrites_only_what_changed(world):
    world.add("f-01", world.zip())
    world.run()
    before = world.files()
    world.add("f-01", world.zip(STOPS.replace("e,2,b", "e2,2,b"), note="new"))
    world.run()
    after = world.files()
    changed = {path for path in after if after[path] != before[path]}
    assert changed == {object_key("gtfs:f-01:b"), "coverage.json", "harvest.json"}


@pytest.mark.parametrize("change", ["blocked", "departed", "no zip", "empty"])
def test_bundles_are_deleted(world, change):
    world.add("f-01", world.zip())
    world.add("f-02", world.zip())
    world.run()
    if change == "blocked":
        world.add("f-01", license={"redistributionAllowed": "no"})
    elif change == "departed":
        del world.catalog["f-01"]
    elif change == "no zip":
        world.index.clear()
    else:
        world.add("f-01", world.zip("stop_id,location_type\na,1\n"))
    assert world.run()["deleted"] >= 2
    assert not (world.out / "gtfs/f-01").exists()
    published = world.coverage()["f-02"]["stations"]["published"]
    assert (world.out / "gtfs/f-02").exists() == bool(published)


def test_lines_are_published_and_old_bundles_read_again(world, monkeypatch):
    calls = {
        "routes.txt": "route_id,route_short_name,route_desc\nr,1,not taken\n",
        "trips.txt": "trip_id,route_id\nt,r\n",
        "stop_times.txt": "trip_id,stop_id\nt,a\n",
    }
    with monkeypatch.context() as before:
        before.setattr("gtfs_zone_stations.harvest.CONTENT", 1)
        world.add("f-01", world.zip(more=calls))
        world.run()
    for path in world.out.glob("gtfs/*/*.json"):
        bundle = json.loads(path.read_text())
        del bundle["routes"], bundle["stopRoutes"]
        path.write_text(json.dumps(bundle))
    assert world.run()["read"] == 1
    assert world.coverage()["f-01"]["lines"]["stationsWithLines"] == 1
    a, b = (
        json.loads((world.out / object_key(f"gtfs:f-01:{stop_id}")).read_text())
        for stop_id in "ab"
    )
    assert a["routes"] == [{"route_id": "r", "route_short_name": "1"}]
    assert a["stopRoutes"] == {"a": ["r"]}
    assert (b["routes"], b["stopRoutes"]) == ([], {})


def test_only_some_feeds(world):
    world.add("f-01", world.zip())
    world.add("f-02", world.zip())
    world.run("f-01")
    assert world.coverage()["f-02"]["reason"] == "not_harvested"
    world.run("f-02")
    assert [f["stations"]["published"] for f in world.coverage().values()] == [2, 2]


def test_a_lost_bundle_is_made_again(world):
    world.add("f-01", world.zip())
    world.run()
    (world.out / object_key("gtfs:f-01:a")).unlink()
    assert world.run()["written"] == 1


def test_failure_keeps_the_last_harvest(world, monkeypatch):
    world.add("f-01", world.zip())
    world.run()
    files = world.files()
    monkeypatch.setattr("gtfs_zone_stations.harvest.WORKER_MEMORY", 1)
    world.add("f-01", world.zip(note="new"))
    world.add("f-02", world.zip())
    assert world.run()["failed"] == 2
    assert world.coverage()["f-02"]["reason"] == "harvest_failed"
    path = object_key("gtfs:f-01:a")
    assert world.files()[path] == files[path]
    monkeypatch.undo()
    assert world.run()["read"] == 2


def test_catalog_that_cannot_be_right():
    with pytest.raises(ValueError, match="no schedule feed"):
        parse_feeds({"feeds": []})
    with pytest.raises(ValueError, match="redistribution_allowed"):
        parse_feeds(
            {"feeds": [entry("f-01", license={"redistributionAllowed": False})]}
        )


def test_cli_with_a_local_zip(world, tmp_path, capsys):
    world.add("f-01")
    catalog, path = tmp_path / "feeds.json", tmp_path / "feed.zip"
    catalog.write_text(json.dumps({"feeds": list(world.catalog.values())}))
    path.write_bytes(world.zip())
    args = ["harvest", "--feed", "f-01", "--zip", str(path), "--out", str(world.out)]
    assert main([*args, "--feeds-json", str(catalog)]) == 0
    assert json.loads(capsys.readouterr().out)["written"] == 5
    entry = world.coverage()["f-01"]
    assert entry["zipSha256"] == hashlib.sha256(path.read_bytes()).hexdigest()
