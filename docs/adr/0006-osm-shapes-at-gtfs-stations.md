---
status: proposed
date: 2026-12-23
---

# OSM shapes at GTFS stations, in files of their own

## Context and Problem Statement

A feed places a station's stops as points. OpenStreetMap often has the real
outlines there: floors, rooms, platforms, stairs, elevators, buildings. How do
we give the explorer these shapes, anywhere in the world, without mixing
licenses or judging the match?

## Considered Options

- Add the shapes to the GTFS bundles
- Query Overpass from the browser
- One file per GTFS station, made from an OSM file by the pipeline

## Decision Outcome

Chosen option: one file per GTFS station, because ODbL data stays apart from the
feed's rows and public Overpass servers are not a backend.

- The file is `osm-shapes/` plus the key of the station's bundle, described by
  `schema/osm-shapes.schema.json`. A browser joins the two by station id.
- It is GeoJSON, with ODbL 1.0 and the OpenStreetMap attribution in each file.
  A feature has the element as its id, its `tags` as published, limited to a
  fixed list of keys (`TAGS` in `osm.py`), and coordinates to seven decimals,
  which is all OSM has.
- No date or element version is in the file, so that a new extract does not
  rewrite a station that has not changed.
- `osm-shapes/index.json` lists the ids of the stations that have a file, so that
  a browser asks for none that is not there. It has its own schema,
  `schema/osm-shapes-list.schema.json`, and license, is made from the files in
  the folder, and is kept out of `index.json` for the license's sake.
- A station without shapes gets no file, and a file from an earlier run is not
  deleted: one regional extract cannot tell what is outside it.

### What is taken

- `indoor=*` except `no`; on nodes only `indoor=door`, since `indoor=yes` on a
  node marks a shop or a machine
- `railway=platform`, `railway=platform_edge` and `public_transport=platform`,
  not as nodes, which are bus stop signs
- `highway=steps`, `highway=corridor` and `highway=elevator`; any other highway
  with `conveying`; `footway`, `path` and `pedestrian` with `level`
- `entrance=*`, `railway=subway_entrance` and `railway=train_station_entrance`
- `building=*` and `building:part=*`

Ways and `type=multipolygon` relations are read. One whose outline is not
closed, or lacks nodes, cannot be drawn: it is logged and left out. An outline
that crosses itself is published as mapped.

### Which station a shape belongs to

- The places of a station are its stops that have a position. When none has,
  the place is the station's own point.
- A shape belongs to the station when it comes within 30 m of a place, or within
  100 m when the station's own point is the only one. It is kept whole.
- A building belongs when a place is inside its outline. A building part belongs
  when a place is inside it, or when a point on its surface is in such a
  building.
- Level, name and operator play no role. A shape can belong to several stations.

30 m comes from seven stations in Berlin, Boston and Santiago: 50 m added mostly
street entrances of neighbouring buildings, and 10 m lost steps and walls.

### Levels

`levels` and `repeatOn` are read from `level` and `repeat_on` only as the
[OSM wiki](https://wiki.openstreetmap.org/wiki/Key:level) defines them: numbers,
`;` between them, `-` for a range of whole floors. Any other value, such as
`0,5` or `e`, gives an empty list. The raw tag is always there.

The numbers are OSM's own. They are not matched to `level_index` or shifted.
Where OSM gives a platform a level, the numbers were the same at Berlin
Hauptbahnhof, Alexanderplatz, Park Street, South Station and Porter. At Neukölln
the feed's -3 is OSM's -2 and its 2 is OSM's 1, which no single shift fixes.
Many entrances and surface platforms have no level in OSM, and Universidad de
Chile has none at all.

### How the explorer shows them

- The shapes are loaded after the station. Without them, or when they fail to
  load, the station is as before. `shapes=off` in the URL hides them, but for a
  selected one.
- A shape can be selected, by its OSM id. The feed's nodes and pathways win over
  a shape in the same place, and a smaller shape over a larger one.
- Its panel lists the feed's stops whose published position is within it, or at
  most 1 m from it, on a level with the same number. It never says that a stop
  and an OSM object are the same thing.
- Only the kind, the levels and the outline are drawn. The panel shows the tags
  as published, and the tip the name or reference. A building
  part is not drawn; the 3D buildings show those.
- On the map, a focused level fades the shapes of other levels. Shapes without a
  level stay.
- In the layers a shape is on the plate whose `level_index` equals one of its OSM
  levels, `repeat_on` included. Any other is on no plate.
- Stairs mapped as a line are a flight from one plate to another when `level`
  names two levels that both have a plate, there is no `repeat_on`, and `incline`
  is `up`, `down` or a slope with a sign, which count along the way. The order in
  `level` says nothing about the rise. All other stairs lie flat on their plates.
- A plate grows to hold its shapes up to a quarter of the station's extent (at
  least 20 m) beyond the box around all of its nodes, and to hold all of a
  platform and the ends of a flight. Any other shape that is longer is drawn
  whole, over the edge of the plate, so that it does not shrink the rest.

### Consequences

- Good, because a feed's bundle keeps one license and does not change with OSM.
- Good, because the rule needs no tuning by country or operator.
- Bad, because at Neukölln the platforms are drawn one plate off from the feed's
  platform nodes, with nothing to warn of it.
- Bad, because a shop beside an entrance is taken, and a platform far from the
  feed's points is not.
- Bad, because a building with no corner within 500 m of a place is not found.
- Bad, because a shape across the 180th meridian from its station is not found.

## More Information

Beside [0003](0003-osm-from-regional-extracts.md), which makes stations from OSM
alone; its rule that OSM data never fills gaps in a bundle holds here too.
