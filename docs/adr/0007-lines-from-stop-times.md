---
status: proposed
date: 2026-12-24
---

# Lines at a station, from stop_times

## Context and Problem Statement

A map should draw a station in the colours of its lines and name them. GTFS says
which routes call at a stop only through `stop_times`, `trips` and `routes`, and
`stop_times.txt` can be over 1 GB. What do we publish, and what counts as a call?

## Considered Options

- Leave the join to every tool that reads a station
- The route rows and the calls of each stop in the bundle, and a short list in
  the index

## Decision Outcome

Chosen option: in the bundle and the index, because no browser can read
`stop_times.txt`, and a map of all stations cannot open every bundle.

- A bundle has `routes`, the rows of `routes.txt` that call at the station, and
  `stopRoutes`, the `route_id`s by `stop_id`. Only a stop that `stop_times` names
  is in `stopRoutes`; the station's routes are those of all its stops together.
- Of a route only the columns that name, colour and order it are taken: they are
  copied into every station of the route. Values are as published. Of two rows
  with one `route_id` the first counts.
- An entry of the index has `lines`: the bundle's routes that differ in label,
  type, colour or text colour. The label is `route_short_name`, or
  `route_long_name` when that is empty. All lines are listed, without a limit,
  ordered by `route_sort_order` as a number and then by label. Empty values are
  left out, and no default colour is filled in.
- When the files do not say what calls, the fields are absent, and when they say
  that nothing calls, empty. A missing or unreadable file, or one without its id
  columns, costs the lines and never a station; `coverage.json` has the reason.
- The fields are optional and `schemaVersion` stays 1, so a bundle from before
  is valid. `CONTENT` in `harvest.py` is part of the harvest cache: raising it
  has every feed read again.

### What counts as a call

- A row of `stop_times` with the stop's `stop_id` and a trip that has a route.
  Rows whose trip or route does not exist are counted in `coverage.json`.
- Not when `pickup_type` and `drop_off_type` are both 1: the feed itself says
  that nobody may board or alight, so the line only passes. One of them being 1
  is a first or last stop, or a restriction, and counts, as does boarding by
  arrangement.
- The calendar is not looked at. A line that runs once a year, only at night, or
  in a period that is over or yet to come counts like any other. The answer would
  otherwise depend on the day of the harvest, and which services are the usual
  ones is a judgment.
- `frequencies.txt` changes nothing: its trips have their stops in `stop_times`.
- Rows with a `location_group_id` or `location_id` instead of a `stop_id` give no
  line. Such a trip serves an area on request, and does not say that it calls at
  a given stop of it.

### How it is read

- `stop_times` and `trips` are read only when the feed has a station to publish,
  by pyarrow, in blocks of 4 MB. Only pairs of a stop and a route are kept, and of
  the trips their id and the place of their route.
- pyarrow was installed already, for gtfs-zone-feed-fetch.
- Measured on made-up feeds, the whole harvest of 1,000 stations: 3 million rows
  in 2.4 s with 0.2 GB of memory, 30 million (1.8 GB) in 12.9 s with 0.3 GB. The
  join alone took csv.reader 6.1 s and 56.5 s. Eight million trips take 0.9 GB,
  of the 4 GB a worker may use.

### Consequences

- Good, because a reader draws a station's lines from the index alone.
- Good, because the lines can be checked against the feed row by row.
- Bad, because the index grows, by about 70 bytes for each line of a station, 4
  when compressed.
- Bad, because a replacement bus or a line that has ended is shown as a line.
- Bad, because a feed's `stop_times` must be downloaded whole.

## More Information

Beside [0005](0005-every-station-that-is-not-empty.md): a file that is not UTF-8
CSV withholds the feed there, but only the lines here. It publishes every column
of a row, which holds for stops, levels and pathways, not for routes.
