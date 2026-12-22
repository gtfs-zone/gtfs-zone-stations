---
status: accepted
date: 2026-12-21
---

# One bundle per station per source, never merged

## Context and Problem Statement

The same station appears in several GTFS feeds and in OpenStreetMap, with
different ids, coordinates, detail and licenses. What is the unit we collect
and publish, and how do the versions of one station relate?

## Considered Options

- One merged record per real-world station
- One bundle per station per source, linked by proximity

## Decision Outcome

Chosen option: one bundle per station per source, because a wrong merge
corrupts a pathway graph and mixes licenses, while a missed link only shows a
station twice.

- A bundle holds the station's rows in GTFS shape: `stops` (the parent and its
  children), `levels`, `pathways`. Feed rows keep every column as published;
  OSM rows are generated in the same shape.
- A bundle carries its provenance: source, feed id or OSM element ids and
  extract date, license, attribution. The sha256 of a feed's zip is in the
  feed's entry in `coverage.json`: in the bundles it would rewrite every
  station of a feed with each new zip.
- A bundle carries a quality block of plain counts plus a grade:
  - `A`: every platform is reachable from an entrance through pathways
  - `B`: some pathways, but not every platform is reachable
  - `C`: entrances and platforms, no pathways
- A station with less than `C` is counted in the report, not published.
- Bundles of the same place are linked in the index (`near`), by distance and
  name. Links never change a bundle.
- The bundle and index formats have a JSON Schema in this repo, the contract
  for every consumer.

### Consequences

- Good, because a consumer can import a bundle as is into a feed.
- Good, because each bundle has exactly one license.
- Bad, because the explorer must present several versions of one station.

## More Information

Amended by [0005](0005-every-station-that-is-not-empty.md): counts only, no grades,
and only empty stations are left out.
