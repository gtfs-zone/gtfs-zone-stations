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
  'load.shape': 'Loading {id} from OpenStreetMap',
  'load.retry': 'Try again',
  'load.unknownStation': 'No station with the id {id}',
  'load.unknownThing': 'This station has nothing with the id {id}',
  'load.shapesFailed':
    'Could not load what OpenStreetMap has here, so {id} cannot be shown',
  'load.downloadFailed': 'Could not download the station: {reason}',

  'search.stations': 'Stations',
  'search.nodes': 'In this station',

  'crumb.home': 'Stations',
  'crumb.allStations': 'All stations',
  'crumb.pathway': 'Pathway',
  'crumb.level': 'Level',
  'crumb.shape': 'OpenStreetMap object',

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
  'kind.lines': 'Lines',

  'station.unnamed': 'Unnamed station',
  'station.unknownCountry': 'Country unknown',
  'station.contents': 'Contents',
  'station.noLevels': 'The source gives no levels.',
  'station.withoutLevel_one': '{count} node has no level.',
  'station.withoutLevel_other': '{count} nodes have no level.',
  'station.noPathways': 'The source gives no pathways.',
  'station.noLines': 'The source lists no line that calls here.',
  'station.source': 'Source',
  'station.feed': 'GTFS feed {name}',
  'station.extract': 'OpenStreetMap, extract {extract} of {date}',
  'station.license': 'License',
  'station.noLicense': 'Unknown: the source states no license.',
  'station.download': 'Download JSON',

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

  'level.exits': 'Ways to other levels',
  'level.noExits': 'No pathway leaves this level.',
  'level.nodes': 'On this level',
  'level.noNodes': 'No node is on this level.',
  'level.exitEnds': '{here} to {there}',

  'view.label': 'View of the station',
  'view.map': 'Map',
  'buildings.toggle': '3D buildings (zoom in to see them)',

  'shapes.toggle': 'OSM shapes',
  'shapes.toggleTitle': 'Show what OpenStreetMap has mapped here',
  'shapes.title': 'Shapes from OpenStreetMap',
  'shapes.about':
    'Drawn where OpenStreetMap has them, on the map and in Layers. Select one to see its tags and the nodes within it.',
  'shapes.estimated':
    'Shapes are where OpenStreetMap maps them; nodes whose position is estimated are not, so the two need not line up.',
  'shapes.download': 'Download shapes ({license})',
  'shapes.openOsm': '{id} on openstreetmap.org',
  'shapes.noTouching': 'It shares no point with another shape on its level.',
  'shapes.touching': 'OSM shapes it touches',
  'shapes.withinUnknown':
    'OpenStreetMap gives no level, so it cannot be told which nodes are within it.',
  'shapes.noNodesWithin':
    'No node has its published position here, on a matching level.',
  'shapes.withinNote':
    'Their published position is inside it or at most {metres} m from it, on a matching level. That does not make them the same thing.',
  'shapes.nodesWithin': 'GTFS nodes within it',
  'shapes.levelNote':
    'The feed and OpenStreetMap number levels on their own. Which one belongs to which is a guess, unless it is set by hand on the level.',
  'shapes.levelUnmatched': 'The feed has no level to match.',
  'floors.guess': 'guess',
  'floors.byHand': 'by hand',
  'floors.none': 'No OSM floor',
  'floors.on': 'OSM floor drawn on {level}',
  'floors.unplaced': 'On no level: {floors}',
  'floors.title': 'OSM floor',
  'floors.note':
    '"guess": OSM numbers this floor differently. Choose another where it is wrong.',
  'floors.auto': 'Back to auto',

  'row.published': 'As published',
} as const;
