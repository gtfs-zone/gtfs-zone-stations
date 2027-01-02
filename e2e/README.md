# Screenshots

`screenshots.spec.ts` takes the explorer's stills (`pnpm e2e`). On a `v*` tag
`.github/workflows/screenshots.yml` publishes them to
`https://data.gtfs.zone/screenshots/stations/`, where the gtfs.zone homepage
reads them.

`data/` is the part of the published dataset that they show, laid out as
`https://stations-data.gtfs.zone/` and fetched from there on 2027-01-02:

- Park Street in Boston, `gtfs:f-c3a07c2cda:place-pktrm`: its entry in
  `index.json` and its bundle, unchanged. From the MBTA's GTFS feed; data
  provided by MassDOT under the
  [MassDOT Developers License Agreement](https://www.mass.gov/files/documents/2017/10/27/develop_license_agree_0.pdf).
- The OpenStreetMap shapes around it, cut from `osm-cells/us/massachusetts/` to
  those that touch the box of the station's stops plus 60 m. © OpenStreetMap
  contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

The basemap is web-common's pinned fixture.
