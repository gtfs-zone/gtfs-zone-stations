---
status: accepted
date: 2026-12-21
---

# Static data files and a static explorer on web-common

## Context and Problem Statement

The editor, the viewer and others should be able to use station data as simply
as the explorer does. How are data and explorer served?

## Considered Options

- An API with a spatial database
- Static files read directly by every tool

## Decision Outcome

Chosen option: static files.

- Data: a public Garage website bucket at `stations-data.gtfs.zone`, CORS open
  to all, written only by the pipeline. No object depends on the build date,
  and an unchanged bundle is not rewritten.
- The pipeline is a code location in feed-catalog's Dagster. The harvest follows
  each catalog run; the OSM shapes are monthly. A file goes one run after the
  index stops naming it, and a run that loses over 20% of the stations fails.
- The index is made from the bundles alone, so a bundle carries everything the
  index says about it, its country included.
- Explorer: a static Vite app at `stations.gtfs.zone`, deployed by the org's
  reusable `deploy.yml`. The pipeline never renders pages.
- The explorer is built from gtfs-zone-web-common: shell, panels, lists, state
  in the URL, i18n, basemap, stop and pathway layers. Generic code it lacks is
  added there and released, not written here.
- The client that reads the index and bundles lives in web-common, so every
  tool loads stations the same way.

### Consequences

- Good, because there is no server to run and any tool can fetch a station.
- Bad, because lookup by place needs an index small enough to download, or
  one split by area.

## More Information

[Org ADR 0006](https://github.com/gtfs-zone/.github/blob/main/docs/adr/0006-versioned-deploys.md)
for the deploy.
