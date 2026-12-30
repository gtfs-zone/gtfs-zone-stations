---
status: superseded by 0008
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

The numbers in the file are OSM's own. They are not matched to `level_index`
there: how the two relate is a guess, and the explorer makes it.

### How OSM's floors meet the feed's

The feed and OSM number floors on their own. In 348 of the 1,094 stations with
shapes a platform can be compared, and in 132 of those some or all numbers
differ. The explorer finds a level for each OSM floor:

1. An OSM floor goes to the feed's level that most of its platforms have a stop
   of within 8 m; a tie goes to the smallest move, then down.
2. A floor without a platform to compare moves like the nearest one that has,
   and the street, 0, counts as one that stays; a tie goes to the smaller move.
3. A floor never lands below a lower one: where platforms contradict that, the
   floor with fewer of them counts as not compared.

- Compared are OSM platforms (`railway=platform` or `public_transport=platform`)
  that have a level number with the feed's stops (`location_type` empty, 0 or 4)
  that have a position and a `level_index`. A platform counts once per level, and
  for each of its own floors.
- Without anything to compare, nothing moves. Two floors may land on one level,
  and a floor may land on a number that the feed does not have.
- Numbers such as -1.7 follow the same rule, so stairs move with the floor they
  are nearest to. A compared floor that moves by part of a floor says nothing
  about others.
- The browser works it out when the shapes are loaded. Nothing is written to the
  data, so a better rule needs no new files.
- It holds for every shape of the station and wherever levels are compared: the
  plates, both ends of a flight, the stops within a shape, the links and lists
  of levels, and what a level or a shape lights.
- OSM's own number stays on show. The list of levels and the page of a level name
  the OSM floor drawn there, and say "guess" where the numbers differ and "by
  hand" where the reader chose it. In the layers a plate's name has OSM's number
  where that is another. Floors on no level are listed below the levels.
- The reader can choose another OSM floor for a level, or none, and go back to
  the guess for the whole station. That moves the chosen floor alone; what was on
  the level goes back to where it is guessed to be, or to no level. The reader
  may break the order.
- `floors=-2:-3,1:2,3:none` in the URL keeps the reader's choices and nothing
  else; the browser may write `:` and `,` as `%3A` and `%2C`. Parts that make no
  sense, or name a floor or a level that is not there, are ignored. It belongs to
  the station and goes when the reader opens another.

In 345 of the 348 stations every compared platform is on a level with its stops.
One number for all of a station's floors gave 315, and no station has fewer than
with that. No votes contradicted the order.

Rule 2 was chosen by hiding one compared floor at a time, in stations with more
than one, and by the entrances, elevators and stairs that OSM has on floors
without platforms, against the level of the feed's nodes beside them:

| A floor without platforms        | Hidden floors | Entrances | Elevators |  Stairs |
| -------------------------------- | ------------: | --------: | --------: | ------: |
| moves like the nearest compared  |        52/118 |    63/108 |     21/53 | 108/198 |
| the same, on its side of 0       |        52/118 |    63/108 |     22/53 | 109/198 |
| moves like most of the station   |        53/118 |    68/108 |     24/53 | 112/198 |
| keeps its number                 |        70/118 |    92/108 |     23/53 | 126/198 |
| nearest compared, 0 stays (used) |        64/118 |    96/108 |     25/53 | 130/198 |

Keeping the number is as good by these counts, but puts twice as many floors on
a level that another floor is on already (28 against 14), as at Gesundbrunnen,
where OSM's -3 and -1 are the feed's -4 and -2.

### How the explorer shows them

- The shapes are loaded after the station. Without them, or when they fail to
  load, the station is as before. `shapes=off` in the URL hides them, but for a
  selected one.
- A shape can be selected, by its OSM id. The feed's nodes and pathways win over
  a shape in the same place, and a smaller shape over a larger one.
- Its panel lists the feed's stops whose published position is within it, or at
  most 1 m from it, on a level that one of its floors lands on. It never says
  that a stop and an OSM object are the same thing.
- Only the kind, the levels and the outline are drawn. The panel shows the tags
  as published, and the tip the name or reference. A building
  part is not drawn; the 3D buildings show those.
- On the map, a focused level fades the shapes of other levels. Shapes without a
  level stay.
- In the layers a shape is on the plate whose `level_index` equals one of its
  OSM levels as they land, `repeat_on` included. Any other is on no plate.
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
- Bad, because a floor without platforms is a guess that is often wrong: at
  Neukölln OSM's -1 stays on the feed's -1, a landing, and not on the mezzanine
  that the feed has at -2.
- Bad, because in stations with one or two platforms to compare, one wrong level
  or a stop above another platform is enough to move a floor.
- Bad, because a shop beside an entrance is taken, and a platform far from the
  feed's points is not.
- Bad, because a building with no corner within 500 m of a place is not found.
- Bad, because a shape across the 180th meridian from its station is not found.

## More Information

Beside [0003](0003-osm-from-regional-extracts.md), which makes stations from OSM
alone; its rule that OSM data never fills gaps in a bundle holds here too.
