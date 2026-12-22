---
status: accepted
date: 2026-12-22
---

# Publish every station that is not empty, without grades

## Context and Problem Statement

[0001](0001-one-bundle-per-station-per-source.md) grades a station by which
platforms an entrance reaches, and leaves out those below grade `C`. A grade is
our judgment of someone else's data, and it depends on details that sources
record differently: in a sample of OSM extracts most stations were left out
only because no entrance was tagged. What do we publish, and what do we say
about it?

## Considered Options

- Grades by reachability
- Every station that is not empty, with plain counts

## Decision Outcome

Chosen option: every station that is not empty, because the dataset is first a
database of stations and their pathways as the sources have them.

- A station is empty when it has no pathway and no entrance. Empty stations are
  counted in `coverage.json`, not published.
- A bundle carries counts of its rows by kind. No grade, score or
  reachability is computed or published.
- Rows are published as the source has them, every column, every value a
  string. Our reading of a row never changes it.
- A pathway that joins two stations, or has an end that belongs to no station,
  fits no bundle. It is counted and listed in `coverage.json`.
- The rule is the same for OSM: a missing entrance alone does not leave a
  station out. When a station has a `stop_area` relation, its members are the
  station; distance never adds a kind of member the relation lacks.

### Consequences

- Good, because what is published can be checked against the source row by row.
- Good, because the rule needs no graph search and no tuning.
- Bad, because a user must look at a station to see if its pathways are usable.

## More Information

Amends [0001](0001-one-bundle-per-station-per-source.md), whose quality block
and grades it replaces, and [0003](0003-osm-from-regional-extracts.md), whose
consequences mention grades.
