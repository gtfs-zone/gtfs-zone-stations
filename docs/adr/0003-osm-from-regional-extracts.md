---
status: accepted
date: 2026-12-21
---

# OSM stations from regional extracts, converted without guessing

## Context and Problem Statement

Where no feed publishes pathways, OpenStreetMap may have entrances, platforms,
stairs, elevators and indoor corridors. How do we read them worldwide on one
small node, and how far does the conversion go?

## Considered Options

- Overpass queries per station
- The planet file
- Geofabrik regional extracts, one at a time

## Decision Outcome

Chosen option: Geofabrik extracts, because public Overpass servers are not for
bulk use and the planet file does not fit beside the cluster's other work.

- One extract is downloaded, filtered with osmium, converted and deleted
  before the next. An unchanged extract is skipped. Downloads are sequential,
  with an honest User-Agent, monthly at most.
- A station that two extracts contain is kept once, by OSM element id.
- Members come from a `stop_area` relation when there is one, else from
  distance and containment around the station element.
- Pathways come only from ways that share nodes. A gap in the mapping stays a
  gap; no connection, traversal time or level is invented. A line across a
  mapped area is allowed and marked as derived.
- Output is ODbL 1.0 with OpenStreetMap attribution, in files of its own. OSM
  data never fills gaps in a feed's bundle.

### Consequences

- Good, because memory and disk are bounded by the largest extract.
- Good, because a grade reflects what is really mapped.
- Bad, because many OSM stations will be grade B or C.

## More Information

Amended by [0005](0005-every-station-that-is-not-empty.md): no grades, and a missing
entrance does not leave a station out.
