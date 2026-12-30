---
status: proposed
date: 2026-12-29
---

# OSM shapes in grid cells, cut without any feed

## Context and Problem Statement

[0006](0006-osm-shapes-at-gtfs-stations.md) publishes a file of OSM shapes for each
GTFS station. A new station, a moved stop or a feed we do not harvest has no
shapes until the next monthly run, and every change to the matching is a change
to the pipeline. The editor needs the shapes for any feed a user opens. How do
we serve them?

## Considered Options

- Keep one file per GTFS station
- Vector tiles
- GeoJSON files in the cells of a fixed grid, cut near OSM's own transit objects

## Decision Outcome

Chosen option: GeoJSON in grid cells. The pipeline reads no feed for them: it
cuts OSM and serves it. Only the browser brings a feed and OSM together, so a
better rule needs no new files, and the two can change and fail apart.

- Not vector tiles, because they clip and round shapes. A station needs whole
  outlines, with their ids and tags.
- No matching in the pipeline: no level is read, nothing is grouped into
  stations and no stop is compared. If a browser turns out too slow for that,
  a processing step is a new decision.

### What is taken

- The elements that 0006 lists, buildings and building parts included, with all
  their tags as published.
- Only those within 200 m of a transit object of OSM: `railway=station`, `halt`,
  `platform`, `subway_entrance` or `train_station_entrance`, and
  `public_transport=station` or `platform`. A platform node is a stop's sign and
  does not count. Metres are measured at each shape's own latitude.
- All buildings and roofs, not only those tagged as stations: that rule lost the
  building of Alewife and most platform roofs in Berlin. The rule is one
  function, `is_published_building` in `osm_cells.py`, to be cut down if the
  files get too large.

200 m comes from the stations of the MBTA and VBB feeds: of the shapes that 0006
gives them, buildings aside, it loses none of 1,213 and 7 of 14,107. 150 m loses
34 in Berlin, and 300 m still 1.

### Files

- `osm-cells/<region>/<x>_<y>.json`, described by `schema/osm-cell.schema.json`.
  `x` and `y` are the longitude and latitude times 50, rounded down, so a cell is
  0.02 degrees. `<region>` is Geofabrik's id of the extract and can contain `/`.
- A shape is whole in every cell it touches. The browser drops doubles by OSM id.
- A folder for each region, because extracts overlap at their borders: with one
  file per cell, the region that runs last would erase the shapes of the other.
- `osm-cells/index.json` (`schema/osm-cells-list.schema.json`) names the covered
  regions and the cells each one has. It is sent after the cells it names. A cell
  that is not listed has nothing; one that is listed and does not load has
  failed.
- ODbL 1.0 and the OpenStreetMap attribution are in each file. No date or
  element version is, so an unchanged cell is not sent again.

| Within 200 m, cells of 0.02 degrees | Massachusetts |  Berlin |
| ----------------------------------- | ------------: | ------: |
| Shapes                              |        42,724 | 367,263 |
| Of these buildings                  |        37,570 | 288,536 |
| Of these building parts alone       |         1,886 |  19,614 |
| Cells                               |           329 |     341 |
| All cells, compressed               |        3.3 MB | 26.4 MB |
| The same without parts alone        |        3.1 MB | 25.0 MB |
| Median cell, compressed             |          4 kB |   57 kB |
| Largest cell, compressed            |        216 kB |  334 kB |
| Median station, compressed          |         49 kB |  149 kB |
| Largest station, compressed         |        338 kB |  751 kB |

With only the buildings tagged as stations it would be 0.3 and 2.2 MB. The larger
size is accepted, because a new run replaces the files and does not add to them.

### Regions and runs

- The regions are a plain list, `CELL_REGIONS` in `regions.py`. It has no region
  that Geofabrik splits further, such as a continent or Germany.
- A run is monthly, one extract at a time ([0003](0003-osm-from-regional-extracts.md)).
  An unchanged extract is not downloaded.
- A cell that is gone leaves the list at once and the bucket when its region is
  next published, for browsers that hold an old list.
- A region that fails keeps its files and its place in the list. Losing over 20%
  of its shapes counts as a failure; raising `CELLS_CONTENT` lets a real loss
  through.
- The files of 0006 and their job stay until the explorer no longer reads them.

### Consequences

- Good, because the shapes are there for any feed, a new station and a moved
  stop.
- Good, because no feed can break the run, and no region another one's files.
- Bad, because a browser loads shapes that are not at its station.
- Bad, because buildings are most of what is published.
- Bad, because the list names regions but not their outlines: a station outside
  all of them looks like one where OSM has nothing.
- Bad, because a shape is missed when the only transit object near it is across
  the border of its extract.
- Bad, because a region taken off the list leaves its files in the bucket.
- Bad, because near the 180th meridian a shape is not found from the other side.

## More Information

Supersedes [0006](0006-osm-shapes-at-gtfs-stations.md). What that says about
reading levels, matching OSM's floors to the feed's and showing the shapes still
holds as the browser's part, until web-common has it.
