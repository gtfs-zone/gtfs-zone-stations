# AGENTS.md

`stations.gtfs.zone`: a public, static dataset of station internals (entrances,
platforms, levels, pathways) from GTFS feeds and OpenStreetMap, and a static
explorer for it. Two halves in one repo: a Python package that builds the data
and a Vite app in `web/`. So far there are the data contract and the GTFS
harvest with its index, the OSM shapes at GTFS stations, and a first explorer;
stations from OSM and links between nearby stations are not built.

## Commands

```bash
uv run stations --help   # the CLI (src/gtfs_zone_stations/cli.py)
uv run stations harvest --feed <id> --zip <file>   # one feed into web/dev-data/
uv run stations osm-shapes --osm <file>  # OSM shapes at the stations in web/dev-data/
uv run stations osm-shapes-list  # only osm-shapes/index.json, from the shapes there
uv run stations index    # only web/dev-data/index.json, from the bundles there
pnpm dev                 # the explorer on :8082, reading web/dev-data/
STATIONS_DATA=fixtures/published pnpm dev   # the same on another folder
pnpm check               # typecheck + lint + knip + test, the web half only
scripts/check.sh         # both halves and the web build; what CI and the pre-commit hook run
```

## Architecture

The decisions are in [docs/adr/](docs/adr/README.md); read them before adding
code. They describe the design, part of which is not built.

- `schema/` is the contract for every published file: bundle, index, coverage,
  osm-shapes and their list, osm-cell and the list of cells. `src/gtfs_zone_stations/schema` is a link to it, for the installed
  package. `contract.py` validates and serializes, `ids.py` maps a bundle id to
  its object key, `bundle.py` counts rows and decides what is empty.
- `harvest.py` runs one worker process per zip, with a memory cap, and writes
  bundles, `coverage.json` and `index.json`. `catalog.py` reads `feeds.json`, `zips.py` opens a
  zip in feed-catalog's private bucket (`ZIPS_S3_*`, only the parts it needs) or
  a file, `extract.py` turns it into stations. Rows stay as csv lists until
  their station is published: a feed can have 670,000 stops.
- `pipeline/` is a code location in feed-catalog's Dagster: `gtfs_stations` after
  each catalog, `osm_shapes` and `osm_cells` monthly. `jobs.py` has the work and no Dagster,
  `bucket.py` sends only what changed, `regions.py` picks the Geofabrik extracts.
  A `v*` tag builds its image (`build.yml`) and deploys the explorer
  (`deploy.yml`).
- `harvest.json` in the output folder is the cache: a feed is skipped while its
  zip, catalog entry, `CONTENT` in `harvest.py` and the package version are the
  same. Raise `CONTENT` when a change to the code changes the bundles; unchanged
  bundles are still not rewritten.
- `lines.py` finds the routes that call at each stop (ADR 0007) with pyarrow, since
  `stop_times.txt` can be over 1 GB: keep no row of it, only pairs of a stop and a
  route. A feed whose files do not give lines still has its stations. `table.py`
  streams the smaller files.
- `index.py` makes the index from the bundles in the folder and nothing else, so
  what the index needs goes in the bundle. `near` is always empty so far.
- `osm_shapes.py` decides which shapes are at which station and writes
  `osm-shapes/<bundle key>` (ADR 0006); `osm_shapes_list.py` lists the files in
  `osm-shapes/index.json`. `osm.py` reads them from a `.osm.pbf` or
  `.osm` sorted by type and id, and downloads nothing; `levels.py` parses
  `level`. It needs up to about 1.6 GB of memory, which follows the OSM id range,
  and 16 bytes of `TMPDIR` for each node in the file. `fixtures/osm/central.osm`
  is its input for the fixture station.
- `osm_cells.py` cuts the OSM shapes near OSM's own transit objects into
  `osm-cells/<region>/<x>_<y>.json` (ADR 0008), with the same reader. It knows of no
  feed; keep it so. It takes the place of `osm_shapes.py` once the explorer reads
  the cells. The regions are the list `CELL_REGIONS` in `regions.py`, the rule for
  buildings is `is_published_building`. Raise `CELLS_CONTENT` in `jobs.py` when a
  change to the code changes the cells.
- `fixtures/published/` is a small dataset laid out as the published one,
  written by hand; `fixtures/empty-station.json` is a station that is left out.
  The Python and web tests both read it.
- `web/src/page-state.ts` is what the reader is focused on: home, station, node,
  pathway, level or OSM shape. `app-state.ts` owns it, on web-common's `FocusController`
  and page state manager, with the focused station's bundle; an id that does not
  exist falls back to its station, then to home. Panel, map, breadcrumbs, title
  and URL are all derived from it in `show` in `main.ts`: add no second
  selection variable. The map view is the `map` parameter beside it, replaced
  in the history entry and never pushed.
- What draws a station as layers or as a graph, relates its rows, and matches
  OSM's floors and shapes to them is in web-common, `gtfs/station/`: its README
  has the rules (Station diagram), and a change to them goes there. The app has
  the bundle, the focus, the URL, the panel and the map. `published-station.ts`
  adds to web-common's graph and shapes what the page also shows: the bundle, and the
  license of the shapes.
- web-common names what is in focus as a `StationFocus`; `focusIn` and `stateOf`
  in `page-state.ts` turn a page state into one and back, and nothing else does.
- `web/src/pages.ts` renders the panel per focus: relations first, values as
  published, no scores, and nothing to edit but which OSM floor is on a level.
  Lists are web-common list boxes, which draw long ones lazily.
- An open station looks and behaves as in the editor (Station views in
  web-common's README): the pathways are `StationInternalsLayers`, a click is
  `stationClickAt` and `chooseTarget`, Map, Layers and Graph are `StationPane`.
  What differs is what only the dataset has: agencies, OSM shapes, floors, level
  pages, buildings. Every pathway is drawn at full strength, however many there
  are: the largest station has 11,925.
- web-common's `spotlight.ts` picks what stays lit for a focus; `paint` in
  `station-map.ts` passes the open stop, pathway or level on and sets no paint
  value of a station itself.
- Stations and stops are drawn by web-common's `StopMarkerLayers` (Stop markers
  in its README), one set for all stations and one for the open station: set no
  size, colour, zoom or paint value for them here. Stations are not clustered.
  `station-lines.ts` turns `lines` of the index and `routes` with `stopRoutes` of
  a bundle into the markers' properties and the panel's lists; both give a
  station the same marker. Only the station has a ring and badges, not what is
  inside it, as in the drawings. A line without a colour stays neutral, so do not use
  `routeColor`, which makes one up. The markers of both sets are added before the
  labels of either, or markers cover names.
- Below zoom 7 one dot stands for all stations of an agency, which is their
  feed: the index has no agency. `agencies.ts` groups them and picks the place
  and the colours, `agency-layers.ts` holds the shared markers at one size.
  `showStations` in `station-map.ts` swaps the two by the map's zoom, not a
  tile's; the open station and those without a feed or position stay. A click
  only moves the map: an agency is no focus and has no page.
- A marker's click area is far larger than the marker: `pick` in
  `station-map.ts` lets a shape go first where the pointer is off the marker
  itself, as `stationClickAt` does a pathway.
- `web/src/buildings.ts` draws OpenStreetMap's buildings in 3D, off by default,
  from the vector basemap's own OpenFreeMap tiles; an image basemap gets that
  source added. A tile merges all buildings of one height into one feature, so
  a single building cannot be styled. 5 m is the tiles' default for an unknown
  height. 3D is on exactly while `map` has `/bearing/pitch` after zoom/lat/lon.
- The data client is web-common's `gtfs/station/station-catalog.ts`, which other
  apps use too. It has the types of the published files and the `schemaVersion`
  it accepts, so a change to `schema/` may need a change there first.
- OSM shapes come from `osm-cells/` in the data folder (ADR 0008), loaded by
  web-common's `OsmCells` from the positions of the rows alone (OSM shapes in its
  README); the files of ADR 0006 are not read any more.
- `AppState` loads the OSM shapes after the bundle and a failure is only logged,
  unless the focus is a shape (`type=shape&shape=way%2F123`): that waits for them
  and falls back to the station. Their tags go to the panel and the tips, never
  into the map's features. The map layers are web-common's `OsmShapeLayers`, under
  the station's. `shapes=off` in the URL hides them, but for a focused one; its
  absence means shown.
- `AppState.shapes` hands out the shapes already moved to the feed's levels
  (ADR 0006), with the map as `floors`, so compare `levels` with `level_index` and
  never move them again; `osmLevels` is what OSM says, for text only. `floors` in
  the URL has only the reader's choices, made in the selects of `pages.ts` and
  dropped with the station; its absence means that the rule decides. Another map
  of floors keeps the look of the layers.
- `StationPane` covers the map while the `view` parameter (`AppState.kind`) says
  so; the selection stays the page state. Its `key` is the
  bundle id, since two feeds can have the same `stop_id`.
- A click on empty space goes one step up in all three views (`stateAbove` in
  `page-state.ts`): from a thing to its station, from the station home.
- `vite.config.ts` (`stationData`) serves the data folder at `data/`:
  `STATIONS_DATA`, else `web/dev-data`, else the fixtures. A build reads
  stations-data.gtfs.zone, or contains the folder `STATIONS_DATA` names.
- `web/` uses gtfs-zone-web-common, a git dependency shipping raw TypeScript,
  pinned by tag in `package.json`. Import it as `gtfs-zone-web-common/ui/...`
  and so on: `tsconfig.json` `paths` and the alias in `vite.config.ts` resolve
  it, and the `@source` in `web/src/styles/main.css` styles it. Generic UI, map
  and i18n code goes there, not here.
- `autoInstallPeers` is off in `pnpm-workspace.yaml`. A web-common module that
  needs a peer (`gtfs-zone-vocab` and others) needs that peer added to
  `package.json`.

## Conventions

- **Commits**: Conventional Commits, enforced by the `commit-msg` hook, and
  signed off (`git commit -s`). Setup is in [CONTRIBUTING.md](CONTRIBUTING.md).
- **Releases**: release-please keeps a release PR open on `main`; merging it
  tags the release.
- **GitHub Actions**: pinned to full SHAs and checked with zizmor
  (`uvx zizmor .github`).
- **Licensing**: REUSE, annotated in `REUSE.toml` (`uvx reuse lint`).
- **Copy**: no em-dashes and no emojis in copy, comments or docs. GTFS field
  names stay literal.

<!-- shared:start -->
## Shared conventions

Synced from `docs/agents-shared.md` in
[gtfs-zone/.github](https://github.com/gtfs-zone/.github). Edit it there, then
run `mani run sync-agents`; CI fails while this block differs from that copy.

- **Pull requests**: every change to `main` goes through a PR
  ([ADR 0005](https://github.com/gtfs-zone/.github/blob/main/docs/adr/0005-pr-flow.md)).
  Branch from `main` (never an `agent/` prefix), push, open it with
  `gh pr create`. The description lists the changes made, nothing else.
  Merge with a merge commit once the required checks pass; Argos runs on
  version tags, not on PRs. Renovate PRs follow the same flow. Never push
  to `main`.
- **Commits**: Conventional Commits on every commit. Never add
  Co-Authored-By trailers.
- **Plans**: `CURRENT_PLAN.md` at the repo root follows the
  [plan standard](https://github.com/gtfs-zone/.github/blob/main/docs/plan-standard.md).
  It is neither tracked nor gitignored: never stage or commit it.
  Decisions go in ADRs: cross-repo ones in
  [gtfs-zone/.github `docs/adr/`](https://github.com/gtfs-zone/.github/tree/main/docs/adr),
  single-repo ones in the repo's own `docs/adr/`.
- **Testing**
  ([ADR 0007](https://github.com/gtfs-zone/.github/blob/main/docs/adr/0007-testing-policy.md)):
  Vitest for pure logic and invariants (`pnpm test`, part of `pnpm check`),
  Playwright with Argos for UI, both on web-common's presets. Python repos
  use pytest. A test file says which invariant it holds and links where
  that invariant is documented.
- **Local web-common**: in a consumer, `pnpm common:local` links
  `../gtfs-zone-web-common` in place of the pinned tag, so its edits show up
  live; `pnpm common:tag` restores the tag. Build and push fail while the
  link is local. The change itself still lands in web-common as a PR, a tag
  and a bump in each consumer.
- **Tooling**: mise pins each repo's toolchain (`.mise.toml`, then
  `mise install`). mani runs tasks across every repo from
  gtfs-zone-dev-stack (`mani run status`, `mani run sync-agents`). Sibling
  repos live under one parent directory and may be read and edited when a
  change spans repos.
<!-- shared:end -->
