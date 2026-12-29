"""Dagster entrypoint: the stations of every feed after each feed-catalog
`published_artifacts` materialization, and once a month the OSM shapes there and the
OSM shapes in cells, which need no feed."""

import os
from importlib.metadata import version
from pathlib import Path

import httpx
from dagster import (
    AssetExecutionContext,
    AssetKey,
    AssetSelection,
    AutomationCondition,
    AutomationConditionSensorDefinition,
    DefaultScheduleStatus,
    DefaultSensorStatus,
    Definitions,
    MaterializeResult,
    ScheduleDefinition,
    asset,
    define_asset_job,
)

from gtfs_zone_stations.catalog import FEEDS_URL, parse_feeds
from gtfs_zone_stations.pipeline.bucket import store_from_env
from gtfs_zone_stations.pipeline.heartbeat import push_heartbeat
from gtfs_zone_stations.pipeline.jobs import (
    publish_cells,
    publish_shapes,
    publish_stations,
)
from gtfs_zone_stations.zips import store_from_env as zips_from_env
from gtfs_zone_stations.zips import stored_zips

USER_AGENT = (
    f"gtfs-zone-stations/{version('gtfs-zone-stations')} (+https://stations.gtfs.zone)"
)
# feed-catalog's asset, in another code location of the same instance: it
# publishes feeds.json and the gtfs-zips index the harvest reads.
PUBLISHED_ARTIFACTS = AssetKey("published_artifacts")


def _client() -> httpx.Client:
    return httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=120)


def _work() -> Path:
    return Path(os.environ.get("STATIONS_WORKDIR", "/work"))


@asset(
    deps=[PUBLISHED_ARTIFACTS],
    automation_condition=AutomationCondition.eager(),
)
def gtfs_stations(context: AssetExecutionContext) -> MaterializeResult:
    """Harvest every feed in feeds.json and publish the bundles and the index."""
    with _client() as client:
        feeds = parse_feeds(client.get(FEEDS_URL).raise_for_status().json())
    zips = stored_zips(zips_from_env(), feeds)
    counts = publish_stations(store_from_env(), feeds, zips, _work())
    context.log.info("harvest: %s", counts)
    push_heartbeat()
    return MaterializeResult(metadata=counts)


@asset(deps=[gtfs_stations])
def osm_shapes(context: AssetExecutionContext) -> MaterializeResult:
    """Publish what OpenStreetMap has at the stations, from Geofabrik extracts."""
    with _client() as client:
        counts = publish_shapes(store_from_env(), client, _work())
    context.log.info("shapes: %s", counts)
    if counts["failed"]:
        raise RuntimeError(f"regions that failed: {', '.join(counts['failed'])}")
    return MaterializeResult(metadata=counts)


@asset
def osm_cells(context: AssetExecutionContext) -> MaterializeResult:
    """Publish the OSM shapes near transit in cells, from Geofabrik extracts."""
    with _client() as client:
        counts = publish_cells(store_from_env(), client, _work())
    context.log.info("cells: %s", counts)
    if counts["failed"]:
        raise RuntimeError(f"regions that failed: {', '.join(counts['failed'])}")
    return MaterializeResult(metadata=counts)


# The Dagster instance runs one `gtfs.zone/memory: heavy` run at a time, so these
# never overlap a run of crimes or timetable-sites on the node.
HEAVY = {"gtfs.zone/memory": "heavy"}

gtfs_stations_job = define_asset_job(
    "gtfs_stations_job", selection=[gtfs_stations], tags=HEAVY
)
osm_shapes_job = define_asset_job("osm_shapes_job", selection=[osm_shapes], tags=HEAVY)
osm_cells_job = define_asset_job("osm_cells_job", selection=[osm_cells], tags=HEAVY)

# Requests a harvest after each new published_artifacts materialization.
after_catalog = AutomationConditionSensorDefinition(
    "after_catalog",
    target=AssetSelection.assets(gtfs_stations),
    run_tags=HEAVY,
    default_status=DefaultSensorStatus.RUNNING,
)

# After the daily runs of the 2nd, which can take until the evening.
monthly_osm_shapes = ScheduleDefinition(
    name="monthly_osm_shapes",
    job=osm_shapes_job,
    cron_schedule="0 22 2 * *",
    default_status=DefaultScheduleStatus.RUNNING,
)

monthly_osm_cells = ScheduleDefinition(
    name="monthly_osm_cells",
    job=osm_cells_job,
    cron_schedule="0 22 9 * *",
    default_status=DefaultScheduleStatus.RUNNING,
)

defs = Definitions(
    assets=[gtfs_stations, osm_shapes, osm_cells],
    jobs=[gtfs_stations_job, osm_shapes_job, osm_cells_job],
    schedules=[monthly_osm_shapes, monthly_osm_cells],
    sensors=[after_catalog],
)
