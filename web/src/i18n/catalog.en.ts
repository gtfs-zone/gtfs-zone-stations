/** stations.gtfs.zone's UI strings, in English: the source of the keys. */
export const en = {
  'app.title': 'stations.gtfs.zone - Station entrances, levels and pathways',
  'app.noWebgl':
    'The map needs WebGL, which this browser has turned off or does not support.',

  'shell.loading': 'Loading stations',
  'shell.browse': 'Browse',
  'shell.map': 'Map',
  'shell.theme': 'Toggle theme',

  'load.indexFailed': 'Could not load the station index: {reason}',
  'load.stationFailed': 'Could not load this station: {reason}',
  'load.station': 'Loading the station',
  'load.retry': 'Try again',
  'load.unknownStation': 'No station with the id {id}',
  'load.unknownThing': 'This station has nothing with the id {id}',
  'load.downloadFailed': 'Could not download the station: {reason}',

  'search.stations': 'Stations',
  'search.nodes': 'In this station',

  'crumb.home': 'Stations',
  'crumb.allStations': 'All stations',
  'crumb.pathway': 'Pathway',
  'crumb.level': 'Level',

  'home.title': 'Inside stations',
  'home.intro':
    'Entrances, platforms, levels and the pathways between them, as transit agencies and OpenStreetMap publish them.',
  'home.search': 'Search for a station by name or stop_id.',
  'home.click': 'Or click a point on the map.',
  'home.inside':
    'In a station, click a node or a pathway to see what it is connected to.',
  'home.counts': 'In the dataset',
  'home.feeds': 'GTFS feeds',

  'source.osm': 'OpenStreetMap',

  'kind.entrances': 'Entrances',
  'kind.platforms': 'Platforms',
  'kind.boardingAreas': 'Boarding areas',
  'kind.genericNodes': 'Generic nodes',
  'kind.others': 'Other stops',
  'kind.levels': 'Levels',
  'kind.pathways': 'Pathways',
  'count.nodes_one': '{count} node',
  'count.nodes_other': '{count} nodes',

  'station.unnamed': 'Unnamed station',
  'station.unknownCountry': 'Country unknown',
  'station.contents': 'Contents',
  'station.noLevels': 'The source gives no levels.',
  'station.withoutLevel_one': '{count} node has no level.',
  'station.withoutLevel_other': '{count} nodes have no level.',
  'station.noPathways': 'The source gives no pathways.',
  'station.source': 'Source',
  'station.feed': 'GTFS feed {name}',
  'station.extract': 'OpenStreetMap, extract {extract} of {date}',
  'station.license': 'License',
  'station.noLicense': 'Unknown: the source states no license.',
  'station.download': 'Download JSON',

  'mode.1': 'Walkway',
  'mode.2': 'Stairs',
  'mode.3': 'Moving sidewalk',
  'mode.4': 'Escalator',
  'mode.5': 'Elevator',
  'mode.6': 'Fare gate',
  'mode.7': 'Exit gate',
  'mode.other': 'Mode {mode}',
  'mode.none': 'No mode given',

  'direction.out': 'One way, out',
  'direction.in': 'One way, in',
  'direction.both': 'Both ways',
  'direction.loop': 'Back to itself',

  'measure.length': '{length} m',
  'measure.time': '{seconds} s',
  'measure.stepsUp_one': '{count} step up',
  'measure.stepsUp_other': '{count} steps up',
  'measure.stepsDown_one': '{count} step down',
  'measure.stepsDown_other': '{count} steps down',
  'measure.out': 'out: {measures}',
  'measure.in': 'in: {measures}',

  'stop.platform': 'Platform',
  'stop.code': 'Platform code {code}',
  'stop.codeLabel': 'Platform code',
  'stop.name': 'Name',
  'stop.description': 'Description',
  'stop.missing': 'Not in this station',

  'node.parent': 'On platform',
  'node.connections': 'Connected to',
  'node.noConnections': 'No pathway touches this node.',

  'pathway.open': 'Pathway',
  'pathway.openOut': 'Out',
  'pathway.openIn': 'In',
  'pathway.from': 'From',
  'pathway.to': 'To',
  'pathway.direction': 'Direction',
  'pathway.oneWay': 'One way',
  'pathway.back': 'The way back, published as its own row',

  'level.none': 'No level given',
  'level.exits': 'Ways to other levels',
  'level.noExits': 'No pathway leaves this level.',
  'level.nodes': 'On this level',
  'level.noNodes': 'No node is on this level.',
  'level.exitEnds': '{here} to {there}',

  'view.label': 'View of the station',
  'view.map': 'Map',
  'view.layers': 'Layers',
  'view.graph': 'Graph',
  'buildings.toggle': '3D buildings (zoom in to see them)',
  'diagram.layersCaption':
    'Each plate is the extent of the mapped points of one level_index, not a floor. Heights are not to scale, and points that coincide are drawn apart.',
  'diagram.graphCaption':
    'One row per level_index, the highest on top. Positions say nothing about distance.',
  'diagram.groupsCaption':
    'A box is our own grouping of nodes that walkways join on one level; the source does not publish it.',
  'diagram.walkwaysHidden_one':
    '{count} walkway is not drawn. Select a node to see its own.',
  'diagram.walkwaysHidden_other':
    '{count} walkways are not drawn. Select a node to see its own.',
  'diagram.boxRule':
    'A box names the selected node and what connects directly to it, and counts the rest. Click a box or its "+ more" to list every node in it, and again to fold it; this selects nothing.',
  'diagram.insideHidden_one':
    '{count} pathway inside a box is not drawn. Select a node to see its own.',
  'diagram.insideHidden_other':
    '{count} pathways inside boxes are not drawn. Select a node to see its own.',
  'diagram.more': '+{count} more',
  'diagram.fewer': 'Show fewer',
  'diagram.unnamed_one':
    '{count} name has no room. Point at the marker, or zoom in.',
  'diagram.unnamed_other':
    '{count} names have no room. Point at the markers, or zoom in.',
  'diagram.legend': 'Legend',
  'diagram.estimated': 'Position estimated from pathways',
  'diagram.north': 'North',
  'diagram.northLetter': 'N',
  'diagram.gap': 'Room between levels',
  'diagram.turnLeft': 'Turn left',
  'diagram.turnRight': 'Turn right',
  'diagram.zoomIn': 'Zoom in',
  'diagram.zoomOut': 'Zoom out',
  'diagram.fit': 'Show all of it',
  'diagram.empty': 'The source gives no nodes to draw.',

  'shapes.toggle': 'OSM shapes',
  'shapes.toggleTitle': 'Show what OpenStreetMap has mapped here',
  'shapes.title': 'Shapes from OpenStreetMap',
  'shapes.about':
    'Drawn where OpenStreetMap has them, on the map and in Layers. They are background: only the nodes and pathways of the source can be selected.',
  'shapes.estimated':
    'Shapes are where OpenStreetMap maps them; nodes whose position is estimated are not, so the two need not line up.',
  'shapes.download': 'Download shapes ({license})',
  'shapes.onPlates':
    'Shapes are from OpenStreetMap, on the plate whose level_index equals their OSM level. The two sources number levels on their own, so the numbers may differ and a shape may be on the wrong plate.',
  'shapes.overhang':
    'A shape that reaches far beyond the nodes goes on past the edge of its plate.',
  'shapes.withoutLevel_one':
    '{count} shape has no level in OpenStreetMap and is on no plate.',
  'shapes.withoutLevel_other':
    '{count} shapes have no level in OpenStreetMap and are on no plate.',
  'shapes.onOtherLevel_one':
    '{count} shape is on an OSM level that no plate has, and is not drawn.',
  'shapes.onOtherLevel_other':
    '{count} shapes are on OSM levels that no plate has, and are not drawn.',
  'shape.building': 'Building',
  'shape.area': 'Floor or hall',
  'shape.corridor': 'Corridor or path',
  'shape.room': 'Room',
  'shape.platform': 'Platform',
  'shape.wall': 'Wall',
  'shape.stairs': 'Stairs or escalator',
  'shape.elevator': 'Elevator',
  'shape.entrance': 'Entrance or door',

  'row.published': 'As published',
} as const;
