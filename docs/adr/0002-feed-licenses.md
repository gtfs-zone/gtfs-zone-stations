---
status: accepted
date: 2026-12-22
---

# Stations follow the org license policy, with the license in each bundle

## Context and Problem Statement

A bundle repeats a publisher's rows and is meant to be copied into other feeds.
Whose stations may we publish, and how does the license travel with them?

## Decision Outcome

Org ADR 0014 (feed licenses) applies: every feed is published unless the catalog
marks it `redistribution_allowed: no`.

- License data comes from `feeds.json` only. This repo keeps no license list.
- Every bundle carries its feed's license URL, SPDX id, flags, attribution
  text and attribution instructions, or says the license is unknown.
- The index has the license too, so a tool can filter before loading a bundle.
- A tool that imports a bundle shows its license, attribution and
  attribution instructions first.
- A feed that becomes blocked, or leaves the catalog, has its bundles deleted on the next run.

### Consequences

- Good, because coverage does not depend on license metadata being complete.
- Bad, because a user may copy rows whose terms are unknown; the tool must say
  so.
