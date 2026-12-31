# gtfs-zone-stations

[![CI](https://img.shields.io/github/actions/workflow/status/gtfs-zone/gtfs-zone-stations/check.yml?branch=main&label=CI)](https://github.com/gtfs-zone/gtfs-zone-stations/actions/workflows/check.yml?query=branch%3Amain) [![License: AGPL-3.0-or-later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue)](LICENSE.txt)

A public, static dataset of station internals (entrances, platforms, levels
and pathways) collected from GTFS feeds and OpenStreetMap, and a static
explorer to browse it at stations.gtfs.zone.

Each station is one JSON file, described by
[schema/bundle.schema.json](schema/bundle.schema.json), with examples in
[fixtures/published](fixtures/published). The OpenStreetMap shapes near
public transport are in files of their own, under ODbL 1.0: the cells of a grid, for
any feed, described by
[schema/osm-cell.schema.json](schema/osm-cell.schema.json).

The explorer is at [stations.gtfs.zone](https://stations.gtfs.zone) and reads its
data from `https://stations-data.gtfs.zone/`, starting at `index.json`. This is
early work; `coverage.json` says what was found in each feed. The decisions behind the design are in [docs/adr](docs/adr/README.md).

## Commands

```bash
uv sync                   # the Python package and its dev tools
uv run stations --help    # the CLI
pnpm install && pnpm dev  # the explorer on :8082
scripts/check.sh          # everything CI checks
```

To make the data of one feed from a GTFS zip you have, into `web/dev-data/`:

```bash
uv run stations harvest --feed f-1bc83beada --zip MBTA_GTFS.zip
```

The explorer draws the OpenStreetMap shapes in `osm-cells/` of the same folder, whose
files know of no station (ADR 0008).

The explorer shows the stations of that folder, and the fixtures while it is empty. To
build with a data folder included, and look at the result:

```bash
STATIONS_DATA=fixtures/published pnpm build && pnpm exec vite preview
```
