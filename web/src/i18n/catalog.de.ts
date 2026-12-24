import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { en } from './catalog.en';

export const de: Translation<typeof en> = {
  'app.title': 'stations.gtfs.zone - Eingänge, Ebenen und Wege von Stationen',
  'app.noWebgl':
    'Die Karte braucht WebGL, das in diesem Browser ausgeschaltet ist oder nicht unterstützt wird.',

  'shell.loading': 'Stationen werden geladen',
  'shell.browse': 'Ansehen',
  'shell.map': 'Karte',
  'shell.theme': 'Design wechseln',

  'load.indexFailed': 'Der Stationsindex konnte nicht geladen werden: {reason}',
  'load.stationFailed': 'Diese Station konnte nicht geladen werden: {reason}',
  'load.station': 'Station wird geladen',
  'load.shape': '{id} wird aus OpenStreetMap geladen',
  'load.retry': 'Erneut versuchen',
  'load.unknownStation': 'Keine Station mit der ID {id}',
  'load.unknownThing': 'Diese Station enthält nichts mit der ID {id}',
  'load.shapesFailed':
    'Die Daten aus OpenStreetMap konnten nicht geladen werden, daher lässt sich {id} nicht zeigen',
  'load.downloadFailed':
    'Die Station konnte nicht heruntergeladen werden: {reason}',

  'search.stations': 'Stationen',
  'search.nodes': 'In dieser Station',

  'crumb.home': 'Stationen',
  'crumb.allStations': 'Alle Stationen',
  'crumb.pathway': 'Weg',
  'crumb.level': 'Ebene',
  'crumb.shape': 'OpenStreetMap-Objekt',

  'home.title': 'Stationen von innen',
  'home.intro':
    'Eingänge, Bahnsteige, Ebenen und die Wege dazwischen, wie Verkehrsbetriebe und OpenStreetMap sie veröffentlichen.',
  'home.search': 'Eine Station nach Name oder stop_id suchen.',
  'home.click': 'Oder einen Punkt auf der Karte anklicken.',
  'home.inside':
    'In einer Station einen Knoten oder Weg anklicken, um zu sehen, womit er verbunden ist.',
  'home.counts': 'Im Datensatz',
  'home.feeds': 'GTFS-Feeds',

  'source.osm': 'OpenStreetMap',

  'kind.entrances': 'Eingänge',
  'kind.platforms': 'Bahnsteige',
  'kind.boardingAreas': 'Einstiegsbereiche',
  'kind.genericNodes': 'Generische Knoten',
  'kind.others': 'Andere Haltepunkte',
  'kind.levels': 'Ebenen',
  'kind.pathways': 'Wege',
  'kind.lines': 'Linien',

  'station.unnamed': 'Station ohne Namen',
  'station.unknownCountry': 'Land unbekannt',
  'station.contents': 'Inhalt',
  'station.noLevels': 'Die Quelle gibt keine Ebenen an.',
  'station.withoutLevel_one': '{count} Knoten hat keine Ebene.',
  'station.withoutLevel_other': '{count} Knoten haben keine Ebene.',
  'station.noPathways': 'Die Quelle gibt keine Wege an.',
  'station.noLines': 'Die Quelle nennt keine Linie, die hier hält.',
  'station.source': 'Quelle',
  'station.feed': 'GTFS-Feed {name}',
  'station.extract': 'OpenStreetMap, Auszug {extract} vom {date}',
  'station.license': 'Lizenz',
  'station.noLicense': 'Unbekannt: Die Quelle nennt keine Lizenz.',
  'station.download': 'JSON herunterladen',

  'direction.out': 'Nur hinaus',
  'direction.in': 'Nur herein',
  'direction.both': 'Beide Richtungen',
  'direction.loop': 'Zu sich selbst',

  'measure.length': '{length} m',
  'measure.time': '{seconds} s',
  'measure.stepsUp_one': '{count} Stufe hinauf',
  'measure.stepsUp_other': '{count} Stufen hinauf',
  'measure.stepsDown_one': '{count} Stufe hinab',
  'measure.stepsDown_other': '{count} Stufen hinab',
  'measure.out': 'hinaus: {measures}',
  'measure.in': 'herein: {measures}',

  'stop.code': 'Bahnsteigcode {code}',
  'stop.codeLabel': 'Bahnsteigcode',
  'stop.name': 'Name',
  'stop.description': 'Beschreibung',
  'stop.missing': 'Nicht in dieser Station',

  'node.parent': 'Am Bahnsteig',
  'node.connections': 'Verbunden mit',
  'node.noConnections': 'Kein Weg berührt diesen Knoten.',

  'pathway.open': 'Weg',
  'pathway.openOut': 'Hinaus',
  'pathway.openIn': 'Herein',
  'pathway.from': 'Von',
  'pathway.to': 'Nach',
  'pathway.direction': 'Richtung',
  'pathway.oneWay': 'Eine Richtung',
  'pathway.back': 'Der Rückweg, als eigene Zeile veröffentlicht',

  'level.exits': 'Wege zu anderen Ebenen',
  'level.noExits': 'Kein Weg verlässt diese Ebene.',
  'level.nodes': 'Auf dieser Ebene',
  'level.noNodes': 'Kein Knoten liegt auf dieser Ebene.',
  'level.exitEnds': '{here} nach {there}',

  'view.label': 'Ansicht der Station',
  'view.map': 'Karte',
  'buildings.toggle': 'Gebäude in 3D (zum Ansehen hineinzoomen)',

  'shapes.toggle': 'OSM-Formen',
  'shapes.toggleTitle': 'Zeigen, was OpenStreetMap hier kartiert hat',
  'shapes.title': 'Formen aus OpenStreetMap',
  'shapes.about':
    'Gezeichnet, wo OpenStreetMap sie hat, auf der Karte und in den Ebenen. Eine Auswahl zeigt ihre Tags und die Knoten darin.',
  'shapes.estimated':
    'Formen liegen, wo OpenStreetMap sie kartiert; Knoten mit geschätzter Lage nicht, daher müssen beide nicht zusammenpassen.',
  'shapes.download': 'Formen herunterladen ({license})',
  'shapes.openOsm': '{id} auf openstreetmap.org',
  'shapes.noTouching':
    'Es hat mit keiner anderen Form auf seiner Ebene einen Punkt gemeinsam.',
  'shapes.touching': 'OSM-Formen, die es berührt',
  'shapes.withinUnknown':
    'OpenStreetMap nennt keine Ebene, daher ist nicht zu sagen, welche Knoten darin liegen.',
  'shapes.noNodesWithin':
    'Kein Knoten hat seine veröffentlichte Lage hier, auf einer passenden Ebene.',
  'shapes.withinNote':
    'Ihre veröffentlichte Lage ist darin oder höchstens {metres} m davon entfernt, auf einer passenden Ebene. Das macht sie nicht zum selben Objekt.',
  'shapes.nodesWithin': 'GTFS-Knoten darin',
  'shapes.levelNote':
    'Feed und OpenStreetMap nummerieren ihre Ebenen selbst. Welche zu welcher gehört, ist geschätzt, sofern es nicht an der Ebene von Hand gesetzt ist.',
  'shapes.levelUnmatched': 'Der Feed hat keine passende Ebene.',
  'floors.guess': 'geschätzt',
  'floors.byHand': 'von Hand',
  'floors.none': 'Keine OSM-Ebene',
  'floors.on': 'OSM-Ebene auf {level}',
  'floors.unplaced': 'Auf keiner Ebene: {floors}',
  'floors.title': 'OSM-Ebene',
  'floors.note':
    '„geschätzt“: OSM nummeriert dieses Geschoss anders. Wo es nicht stimmt, eine andere wählen.',
  'floors.auto': 'Zurück zu automatisch',

  'row.published': 'Wie veröffentlicht',
};
