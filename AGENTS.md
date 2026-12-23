# AGENTS.md

`stations.gtfs.zone`: a public, static dataset of station internals (entrances,
platforms, levels, pathways) from GTFS feeds and OpenStreetMap, and a static
explorer for it. Two halves in one repo: a Python package that builds the data
and a Vite app in `web/`. So far there are the data contract and the GTFS
harvest with its index, the OSM shapes at GTFS stations, and a first explorer;
stations from OSM and links between nearby stations are not built, and nothing
is published or deployed.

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
  osm-shapes and their list. `src/gtfs_zone_stations/schema` is a link to it, for the installed
  package. `contract.py` validates and serializes, `ids.py` maps a bundle id to
  its object key, `bundle.py` counts rows and decides what is empty.
- `harvest.py` runs one worker process per zip, with a memory cap, and writes
  bundles, `coverage.json` and `index.json`. `catalog.py` reads `feeds.json`, `zips.py` opens a
  zip in feed-catalog's private bucket (`ZIPS_S3_*`, only the parts it needs) or
  a file, `extract.py` turns it into stations. Rows stay as csv lists until
  their station is published: a feed can have 670,000 stops.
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
- `web/src/station-graph.ts` relates a bundle's rows (neighbours, directions,
  ways off a level) without DOM. A pathway published once per direction is one
  connection with two rows: one line on the map, both rows reachable.
- `web/src/pages.ts` renders the panel per focus: relations first, values as
  published, no scores, and nothing to edit but which OSM floor is on a level.
  Lists are web-common list boxes, which draw long ones lazily.
- `web/src/spotlight.ts` picks what stays lit for a focus; `station-map.ts`
  passes it to the layers as feature state and dims the rest. Over 500
  pathways are drawn thin and see-through: the largest station has 11,925.
- Every station is a point in one circle layer, not clustered.
- `web/src/buildings.ts` draws OpenStreetMap's buildings in 3D, off by default,
  from the vector basemap's own OpenFreeMap tiles; an image basemap gets that
  source added. A tile merges all buildings of one height into one feature, so
  a single building cannot be styled. 5 m is the tiles' default for an unknown
  height. 3D is on exactly while `map` has `/bearing/pitch` after zoom/lat/lon.
- `web/src/station-catalog.ts` is the data client. It stays free of imports and
  DOM, because it moves to web-common.
- `web/src/station-shapes.ts` reduces the OSM shapes to a kind, levels and an
  outline; tags go to the panel and the tips, never into the map's features.
  `AppState` loads them after the bundle and a failure is only logged, unless
  the focus is a shape (`type=shape&shape=way%2F123`): that waits for them and
  falls back to the station. `shape-look.ts` has the colors and the credit,
  `shapes-map.ts` the map layers, under the station's, `plate-shapes.ts` which
  plate a shape is on: equal numbers only, once the floors have landed.
  Stairs are a flight between two plates only when OSM names two levels that both have a plate and
  `incline` says which end is up; else they stay flat. `shapes=off` in the URL
  hides them, but for a focused one; its absence means shown.
- `web/src/floor-match.ts` finds the feed's level for each OSM floor (ADR 0006):
  where most of its platforms have a stop, else moved like the nearest floor that
  was compared, with the street, 0, staying, and never in another order. It is
  plain data in and out. `AppState.shapes` hands out the shapes already moved,
  with the map as `floors`, so compare `levels` with `level_index` and never move
  them again; `osmLevels` is what OSM says, for text only. `floors` in the URL has
  only the reader's choices, made in the selects of `pages.ts` and dropped with
  the station; its absence means that the rule decides. Another map of floors
  keeps the look of the layers.
- `web/src/shape-relations.ts` says which stops lie within a shape, which shapes
  touch and which of several is meant by a click: the smallest. The feed's nodes
  and pathways win over all of them. Say that a stop is within an OSM object,
  never that the two are the same.
- `web/src/diagram-layout.ts` places a station's nodes (metres, a row per
  `level_index`, groups joined by walkways, which are our own construct) for
  the two diagrams that can take the map's place: `diagram-layers.ts` and
  `diagram-graph.ts` build SVG strings without a DOM, `diagram-view.ts` holds
  the pane, zoom, orbit and clicks, `diagram-look.ts` where a drawing starts.
  All but `diagram-view.ts` take plain data and touch no page, no URL and no
  data file, so that another app can use them; of those only
  `diagram-gestures.ts` listens to the DOM, and tells a `Steered` what to do. The
  `view` parameter (`map-view.ts`, `AppState.kind`) says which one shows; the
  selection stays the page state.
- The layers are a parallel projection of metres (`diagram-camera.ts`), stacked
  by `diagram-stack.ts`. The reader is always above, so drawing the plates from
  the lowest up is right from any side; what stands between two plates is cut at
  each plate it passes and sorted by nearness in its `data-gap` group. What moves
  with the orbit is a `Mover`, set on the elements with its `data-mover`, so a
  drag builds no new drawing; labels are placed again when it ends. What the
  pointer finds of a shape or a flight shares the mover of its drawing, so that
  it is where the shape is during a drag and costs no projection of its own.
- `diagram-pivot.ts` picks what the layers turn around, once for each drag, and
  that spot stays fixed on the screen: what is under the pointer, else the part
  of a plate in sight nearest the pane's middle; for the compass and keys the
  focus, else the station's middle, if in sight. Only buttons and keys move an
  untouched view to keep all of the station in it, never a drag.
- `diagram-zoom.ts` zooms both diagrams as MapLibre does the map: its numbers are
  MapLibre's own, so check them against `scroll_zoom.ts` there after an update.
  With `prefers-reduced-motion` each zoom is there in one frame, the wheel's too.
- `diagram-flights.ts` draws all stairs that are mapped as a line. Steps are
  square to the way and turn only around a bend, up to the line that halves its
  angle, so that each is level and ends on the outline. The width is a symbol: a
  bend without room for it makes all of the stairs narrower. No landing is drawn,
  since none is published.
- In the graph every node is named or counted. A box names the focus and what
  connects to it and counts the rest in "+N more"; a click on a box lists all
  of it. The opened boxes are `expanded` in `DiagramView`: how the drawing is
  looked at, not a selection, and forgotten with the station.
- Never cut the end of a name, which often tells it from the next one:
  `diagram-text.ts` wraps, or drops the middle where there is no room. The
  focus and its neighbours are always named and complete; in the layers any
  other name that has no room, also of a node within a focused shape, is left
  out until the reader zooms in.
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
