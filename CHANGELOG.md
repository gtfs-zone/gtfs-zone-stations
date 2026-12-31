# Changelog

## [0.5.0](https://github.com/gtfs-zone/gtfs-zone-stations/compare/v0.4.0...v0.5.0) (2026-12-31)


### New Features

* let search engines index the explorer and say what it does ([c47769c](https://github.com/gtfs-zone/gtfs-zone-stations/commit/c47769c15237bf5ec2fdbe5d6e63888e8b533b82))
* let search engines index the explorer and say what it does ([4340706](https://github.com/gtfs-zone/gtfs-zone-stations/commit/4340706ff76ec77eca38e161a234aaf3226e4f59))


### Chores

* **deps:** update gtfs-zone/.github digest to caba4f4 ([1919432](https://github.com/gtfs-zone/gtfs-zone-stations/commit/1919432c18ab3b865bb6546ff0854daced125697))
* **deps:** update gtfs-zone/.github digest to caba4f4 ([e8a198e](https://github.com/gtfs-zone/gtfs-zone-stations/commit/e8a198ea579bd04d2b27ffa72fe14437bd4cef3d))

## [0.4.0](https://github.com/gtfs-zone/gtfs-zone-stations/compare/v0.3.0...v0.4.0) (2026-12-31)


### ⚠ BREAKING CHANGES

* osm-shapes/ is no longer published; read osm-cells/ instead.

### New Features

* stop publishing OSM shapes per station ([29a54a4](https://github.com/gtfs-zone/gtfs-zone-stations/commit/29a54a4c73a4c1b4ec21106e7a87a6ac801ee66b))

## [0.3.0](https://github.com/gtfs-zone/gtfs-zone-stations/compare/v0.2.0...v0.3.0) (2026-12-30)


### New Features

* show stations with the editor's views and OSM shapes from grid cells ([8bb91ec](https://github.com/gtfs-zone/gtfs-zone-stations/commit/8bb91ec2f2dad2bd6ab62ed7dc5ecbb9ba46e92b))


### Bug Fixes

* **deps:** update gtfs-zone-web-common to v15.0.0 ([b92fa3a](https://github.com/gtfs-zone/gtfs-zone-stations/commit/b92fa3a4c679a58cc34f2ec8fe8064830ca36383))


### Chores

* merge main into feat/shared-station-view ([cfcb11e](https://github.com/gtfs-zone/gtfs-zone-stations/commit/cfcb11ebf98c95d1531063f58106ee9e23f4b783))

## [0.2.0](https://github.com/gtfs-zone/gtfs-zone-stations/compare/v0.1.0...v0.2.0) (2026-12-30)


### New Features

* cut cells for every region that has a published station ([ca2eea1](https://github.com/gtfs-zone/gtfs-zone-stations/commit/ca2eea1ac9625209c4dab8bf91f5fedac896c1e3))
* publish how a feed wants to be credited ([8cd4187](https://github.com/gtfs-zone/gtfs-zone-stations/commit/8cd41877ad2c10b00a934a2a0ee9de4fb0c57807))
* publish how a feed wants to be credited ([d54e6b1](https://github.com/gtfs-zone/gtfs-zone-stations/commit/d54e6b1bc93644234fbb6449ffa6590ba677b76c))
* publish OSM shapes near transit in grid cells ([3da8c19](https://github.com/gtfs-zone/gtfs-zone-stations/commit/3da8c19285d8d9f2de5b4afb10cfecee44c8bbe8))
* publish OSM shapes near transit in grid cells ([5ee9157](https://github.com/gtfs-zone/gtfs-zone-stations/commit/5ee91573d470a6e984344abb6a2e87b4465083de))


### Bug Fixes

* **deps:** update gtfs-zone-web-common digest to 3afd040 ([1cbe6f4](https://github.com/gtfs-zone/gtfs-zone-stations/commit/1cbe6f46e4066dcb9b805b36982fe151d0d294ce))
* **deps:** update gtfs-zone-web-common digest to 3afd040 ([2b8ed9f](https://github.com/gtfs-zone/gtfs-zone-stations/commit/2b8ed9f68896d34172af09a7e3592b6ac9e5d2a6))
* read licenses as the feed catalog writes them ([ea7dc58](https://github.com/gtfs-zone/gtfs-zone-stations/commit/ea7dc58ffc116265a0fb8424396e8ce5b04e0e91))
* read licenses as the feed catalog writes them ([79673d6](https://github.com/gtfs-zone/gtfs-zone-stations/commit/79673d6c3d857275675e7e5bde9e74e5136813e0))


### Chores

* **deps:** update gtfs-zone/.github digest to e0d258c ([35c07c9](https://github.com/gtfs-zone/gtfs-zone-stations/commit/35c07c9a4032aaf4d42201d4fe25dbc75376fffb))
* **deps:** update gtfs-zone/.github digest to e0d258c ([7499639](https://github.com/gtfs-zone/gtfs-zone-stations/commit/74996396ae21c005518a360e4fbfdbbff3893fab))

## 0.1.0 (2026-12-24)


### New Features

* add the data contract for station bundles, index and coverage ([6fdefbd](https://github.com/gtfs-zone/gtfs-zone-stations/commit/6fdefbd5c35573e45a340d8d51784b49a59a0ae0))
* harvest stations from GTFS zips ([41c6c46](https://github.com/gtfs-zone/gtfs-zone-stations/commit/41c6c4670ff97967dd185903b05a63972e567b83))
* list the stations that have OSM shapes ([5b25ad8](https://github.com/gtfs-zone/gtfs-zone-stations/commit/5b25ad87cd2ee4087af9284a4f8b0057746e7e24))
* name a feed's zip in coverage, not in its bundles ([9cb18a8](https://github.com/gtfs-zone/gtfs-zone-stations/commit/9cb18a86e42e5ccdb9fc0b91637d23cebc17e104))
* **pipeline:** publish the stations from Dagster, so that every feed is covered and stays current ([2e5ac61](https://github.com/gtfs-zone/gtfs-zone-stations/commit/2e5ac61d05e203d1ae67974e7f60a7395b22c724))
* publish the lines that call at each station ([21433c4](https://github.com/gtfs-zone/gtfs-zone-stations/commit/21433c4e5498be98535c02e3c1f993a78a266b75))
* **web:** browse the stations in a list and on a map ([1f8e612](https://github.com/gtfs-zone/gtfs-zone-stations/commit/1f8e612e8463863c9d0a317cc5cde054a2e73950))
* **web:** draw every station as a plain point ([990283c](https://github.com/gtfs-zone/gtfs-zone-stations/commit/990283c3ee0c3a9d0f442336d975b0a6b369d953))
* **web:** draw stations and stops with the shared markers ([4f6a8b9](https://github.com/gtfs-zone/gtfs-zone-stations/commit/4f6a8b99e7994d8f8662823d45cd02b66a81b433))
* **web:** draw the OSM shapes on the map and the layers ([900a702](https://github.com/gtfs-zone/gtfs-zone-stations/commit/900a702ddfcdf7d9ffb040bc62bd8259febbf7b4))
* **web:** hold the focus in one page state ([5035092](https://github.com/gtfs-zone/gtfs-zone-stations/commit/5035092d5b65c4bba780204abcdd5193c0d07319))
* **web:** hover and select the OSM shapes ([7c12823](https://github.com/gtfs-zone/gtfs-zone-stations/commit/7c128233022ecca18e5a7d06423dd215d4acab26))
* **web:** match each OSM floor to a level of its own ([0c7b4c0](https://github.com/gtfs-zone/gtfs-zone-stations/commit/0c7b4c0f52ae2d8a58d3ea327b3b640f9f9ec6fc))
* **web:** move OSM's floors to the feed's by one number per station ([0bd6df3](https://github.com/gtfs-zone/gtfs-zone-stations/commit/0bd6df3c29475b5a8ccaf2a1f82e1a96cef3a7c2))
* **web:** name or count every node in the diagrams ([98574bb](https://github.com/gtfs-zone/gtfs-zone-stations/commit/98574bbbc9a7f05cc3a63491f977d625da486e31))
* **web:** orbit around what is pointed at and zoom as the map does ([62914d6](https://github.com/gtfs-zone/gtfs-zone-stations/commit/62914d64dffb1c12c4d58178b637c7e11198ebcb))
* **web:** point at and select stairs between the layers ([f361fec](https://github.com/gtfs-zone/gtfs-zone-stations/commit/f361fec22bf3243d08229e7f8ef0fb45f895d53a))
* **web:** relate a station's nodes, pathways and levels ([79985b3](https://github.com/gtfs-zone/gtfs-zone-stations/commit/79985b37cbbe219f034b5b4ad4fb7207b01e8ec1))
* **web:** show each agency as one dot when zoomed out ([f751986](https://github.com/gtfs-zone/gtfs-zone-stations/commit/f7519869567cfd7d3a29ebf617c732b4a69c187d))
* **web:** show the city's buildings in 3D around a station ([6c11b0f](https://github.com/gtfs-zone/gtfs-zone-stations/commit/6c11b0fde0587d37bc8412913a6aa9b857d5614f))
* **web:** show the focus and its relations in the panel ([e025a9f](https://github.com/gtfs-zone/gtfs-zone-stations/commit/e025a9f8074c8078f4ab29f71e8051fb9c91656c))
* **web:** show the station as layers and as a graph ([3cab239](https://github.com/gtfs-zone/gtfs-zone-stations/commit/3cab239d77509ca0b63e7d67a498cb60df454b8e))
* **web:** step up one level on a click on empty space ([ab80525](https://github.com/gtfs-zone/gtfs-zone-stations/commit/ab805250298e1c68ac22c523bd32169f864e1209))
* **web:** turn the layers in 3D and draw stairs between plates ([40d73ba](https://github.com/gtfs-zone/gtfs-zone-stations/commit/40d73ba0f668340c64cbfc758e7fd3713160e112))
* write the OSM shapes at each GTFS station ([b78d222](https://github.com/gtfs-zone/gtfs-zone-stations/commit/b78d222d3905a09b27fca3b2348a52ef0ee9b5b9))
* write the station index from the bundles ([0cb9b4b](https://github.com/gtfs-zone/gtfs-zone-stations/commit/0cb9b4bfcd6e138e4380e72d1530e2f1d8abfaf3))


### Bug Fixes

* make the checks pass on every run ([00e3a8a](https://github.com/gtfs-zone/gtfs-zone-stations/commit/00e3a8ad2a144b09d0260721b5fbfd9648194770))
* **web:** leave a stub at the end of stairs out of their drawing ([9c42856](https://github.com/gtfs-zone/gtfs-zone-stations/commit/9c42856f4010b346260f2e70f31d8960e55c419c))
* **web:** turn the steps of stairs with their bends ([e9a1489](https://github.com/gtfs-zone/gtfs-zone-stations/commit/e9a1489af076260925494bc075e35b65786a920e))
* **web:** wrap long names in the panel and the search results ([e181f2c](https://github.com/gtfs-zone/gtfs-zone-stations/commit/e181f2c21c2558115d0a4c68dda237ffabfb0a56))


### Documentation

* describe how each OSM floor finds its level ([539d0f1](https://github.com/gtfs-zone/gtfs-zone-stations/commit/539d0f14add91b02b60963c01c989ea8ef861ea4))
* describe how OSM's floors meet the feed's ([9ac004d](https://github.com/gtfs-zone/gtfs-zone-stations/commit/9ac004defa100d6b300287e00bb73309dce288b4))
* describe how shapes stay under the pointer in the layers ([3353086](https://github.com/gtfs-zone/gtfs-zone-stations/commit/3353086f646e5dcb5e83a0c54f7d32479ff9af40))
* describe how the explorer shows OSM shapes ([e504dae](https://github.com/gtfs-zone/gtfs-zone-stations/commit/e504dae3be2c585e13b00e934235ee67fa7aa5fc))
* describe the 3D buildings ([8b9687f](https://github.com/gtfs-zone/gtfs-zone-stations/commit/8b9687f5f93a22a9dd804eccde6eeeb4d3f2b8ad))
* describe the box rule, long names and the click up ([08c26e2](https://github.com/gtfs-zone/gtfs-zone-stations/commit/08c26e2c8ae4db47368a4e44e329915f3006d35e))
* describe the focus state and the station graph ([4d5b414](https://github.com/gtfs-zone/gtfs-zone-stations/commit/4d5b414f69166f4a2c3af36eb29b74dc0296f80c))
* describe the orbit, the flights and which names are shown ([8d3f032](https://github.com/gtfs-zone/gtfs-zone-stations/commit/8d3f032a13658982cab9b2906b77a5f380e4b315))
* describe the OSM shape as a focus ([e15285b](https://github.com/gtfs-zone/gtfs-zone-stations/commit/e15285b35a48f16969a33361c7fa79f6bd35b939))
* describe the OSM shapes and which station they belong to ([8045dba](https://github.com/gtfs-zone/gtfs-zone-stations/commit/8045dbac030182d2c687387e13df2d754e8935ca))
* describe the pivot, the zoom and the steps of stairs ([8ce4198](https://github.com/gtfs-zone/gtfs-zone-stations/commit/8ce41984b01208c8185f2194d3095e9b0a1c40fc))
* describe the scaffold for agents and contributors ([e81a725](https://github.com/gtfs-zone/gtfs-zone-stations/commit/e81a725154ee297b649bbd76fa301e17e4c55ad4))
* describe the station diagrams ([37e5158](https://github.com/gtfs-zone/gtfs-zone-stations/commit/37e51585c559798f47fb120d8bcc287ff69f6700))
* match the synced agents block exactly ([3e4fcd4](https://github.com/gtfs-zone/gtfs-zone-stations/commit/3e4fcd4be75fc0222a899d768f8267155ee6b3b1))
* point to web-common for the station diagram ([97222e7](https://github.com/gtfs-zone/gtfs-zone-stations/commit/97222e78dae1a173f27ff3b42ab027b5c4e22664))
* publish every station that is not empty, without grades ([822a6a6](https://github.com/gtfs-zone/gtfs-zone-stations/commit/822a6a69e61bfeb9e524a784377f578fa1c999b9))
* start the repo with its decisions, license and project files ([0a84dfd](https://github.com/gtfs-zone/gtfs-zone-stations/commit/0a84dfd6010671bf5e7af6d0e7cd636e7210f2c8))


### Code Refactoring

* **web:** take the station diagram from web-common ([42c3207](https://github.com/gtfs-zone/gtfs-zone-stations/commit/42c32076bbe634d031072b96871714032347f26f))


### Automated Testing

* give the test zip a fixed date ([79c7f02](https://github.com/gtfs-zone/gtfs-zone-stations/commit/79c7f02f328782f36fd9e6ff3dc373293b8d10bc))
* **web:** read the shared fixtures with vitest ([fbb4748](https://github.com/gtfs-zone/gtfs-zone-stations/commit/fbb4748262c3223d84ae412aa9275ea64c9ddc20))


### Build System

* add an empty explorer shell on web-common ([45e525d](https://github.com/gtfs-zone/gtfs-zone-stations/commit/45e525d1655541e9a6c11e98a08162d444aa772b))
* add the Python package with a stub CLI ([04f5bbd](https://github.com/gtfs-zone/gtfs-zone-stations/commit/04f5bbdf7ff57c940fbfaa42b2d4f562820e2df1))
* pin web-common to the merged stop markers and stair shafts ([35d385e](https://github.com/gtfs-zone/gtfs-zone-stations/commit/35d385e59d71d79683371cf1530a0637289b3938))


### CI Improvements

* add the shared checks, hooks and release-please ([7e56bdb](https://github.com/gtfs-zone/gtfs-zone-stations/commit/7e56bdbd1ff62c177e81afebb91866ebaceb5ae5))
* deploy the explorer to its Worker, because it goes live at stations.gtfs.zone ([1d09fc4](https://github.com/gtfs-zone/gtfs-zone-stations/commit/1d09fc4663d1d02bb90d7bfd54f262be7c7fd99d))
* release with the gtfs-zone app ([c348e9f](https://github.com/gtfs-zone/gtfs-zone-stations/commit/c348e9f135b00447eef9868557283606f9ac5901))
* tag releases as plain versions ([342f1eb](https://github.com/gtfs-zone/gtfs-zone-stations/commit/342f1eb7132117663b007fc3b9f403d3705abf18))


### Chores

* **deps:** update gtfs-zone/.github digest to b65ca78 ([443a46f](https://github.com/gtfs-zone/gtfs-zone-stations/commit/443a46f815c2b87302396fbc6b8b436344bece03))
* **deps:** update gtfs-zone/.github digest to b65ca78 ([aa239d9](https://github.com/gtfs-zone/gtfs-zone-stations/commit/aa239d9228f80cef0840e1cfcd3221c9580fb8c2))
