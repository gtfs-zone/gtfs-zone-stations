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
  'load.retry': 'Erneut versuchen',
  'load.unknownStation': 'Keine Station mit der ID {id}',
  'load.unknownThing': 'Diese Station enthält nichts mit der ID {id}',
  'load.downloadFailed':
    'Die Station konnte nicht heruntergeladen werden: {reason}',

  'search.stations': 'Stationen',
  'search.nodes': 'In dieser Station',

  'crumb.home': 'Stationen',
  'crumb.allStations': 'Alle Stationen',
  'crumb.pathway': 'Weg',
  'crumb.level': 'Ebene',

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
  'count.nodes_one': '{count} Knoten',
  'count.nodes_other': '{count} Knoten',

  'station.unnamed': 'Station ohne Namen',
  'station.unknownCountry': 'Land unbekannt',
  'station.contents': 'Inhalt',
  'station.noLevels': 'Die Quelle gibt keine Ebenen an.',
  'station.withoutLevel_one': '{count} Knoten hat keine Ebene.',
  'station.withoutLevel_other': '{count} Knoten haben keine Ebene.',
  'station.noPathways': 'Die Quelle gibt keine Wege an.',
  'station.source': 'Quelle',
  'station.feed': 'GTFS-Feed {name}',
  'station.extract': 'OpenStreetMap, Auszug {extract} vom {date}',
  'station.license': 'Lizenz',
  'station.noLicense': 'Unbekannt: Die Quelle nennt keine Lizenz.',
  'station.download': 'JSON herunterladen',

  'mode.1': 'Gehweg',
  'mode.2': 'Treppe',
  'mode.3': 'Fahrsteig',
  'mode.4': 'Rolltreppe',
  'mode.5': 'Aufzug',
  'mode.6': 'Fahrkartensperre',
  'mode.7': 'Ausgangssperre',
  'mode.other': 'Modus {mode}',
  'mode.none': 'Kein Modus angegeben',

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

  'stop.platform': 'Bahnsteig',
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

  'level.none': 'Keine Ebene angegeben',
  'level.exits': 'Wege zu anderen Ebenen',
  'level.noExits': 'Kein Weg verlässt diese Ebene.',
  'level.nodes': 'Auf dieser Ebene',
  'level.noNodes': 'Kein Knoten liegt auf dieser Ebene.',
  'level.exitEnds': '{here} nach {there}',

  'view.label': 'Ansicht der Station',
  'view.map': 'Karte',
  'view.layers': 'Ebenen',
  'view.graph': 'Graph',
  'buildings.toggle': 'Gebäude in 3D (zum Ansehen hineinzoomen)',
  'diagram.layersCaption':
    'Jede Platte ist die Ausdehnung der kartierten Punkte eines level_index, kein Stockwerk. Höhen sind nicht maßstäblich, und zusammenfallende Punkte sind auseinandergerückt.',
  'diagram.graphCaption':
    'Eine Zeile je level_index, die höchste oben. Die Lage sagt nichts über Entfernungen.',
  'diagram.groupsCaption':
    'Ein Kasten ist unsere eigene Gruppierung von Knoten, die Gehwege auf einer Ebene verbinden; die Quelle veröffentlicht sie nicht.',
  'diagram.walkwaysHidden_one':
    '{count} Gehweg ist nicht gezeichnet. Wähle einen Knoten, um seine zu sehen.',
  'diagram.walkwaysHidden_other':
    '{count} Gehwege sind nicht gezeichnet. Wähle einen Knoten, um seine zu sehen.',
  'diagram.boxRule':
    'Ein Kasten nennt den gewählten Knoten und was direkt mit ihm verbunden ist, und zählt die übrigen. Ein Klick auf den Kasten oder auf „+ weitere“ listet alle seine Knoten auf, ein zweiter klappt ihn zu; ausgewählt wird dabei nichts.',
  'diagram.insideHidden_one':
    '{count} Weg innerhalb eines Kastens ist nicht gezeichnet. Wähle einen Knoten, um seine zu sehen.',
  'diagram.insideHidden_other':
    '{count} Wege innerhalb der Kästen sind nicht gezeichnet. Wähle einen Knoten, um seine zu sehen.',
  'diagram.more': '+{count} weitere',
  'diagram.fewer': 'Weniger zeigen',
  'diagram.unnamed_one':
    'Für {count} Namen fehlt der Platz. Zeige auf die Markierung oder vergrößere.',
  'diagram.unnamed_other':
    'Für {count} Namen fehlt der Platz. Zeige auf die Markierungen oder vergrößere.',
  'diagram.legend': 'Legende',
  'diagram.estimated': 'Lage aus Wegen geschätzt',
  'diagram.north': 'Norden',
  'diagram.northLetter': 'N',
  'diagram.gap': 'Abstand der Ebenen',
  'diagram.turnLeft': 'Nach links drehen',
  'diagram.turnRight': 'Nach rechts drehen',
  'diagram.zoomIn': 'Vergrößern',
  'diagram.zoomOut': 'Verkleinern',
  'diagram.fit': 'Alles zeigen',
  'diagram.empty': 'Die Quelle nennt keine Knoten zum Zeichnen.',

  'shapes.toggle': 'OSM-Formen',
  'shapes.toggleTitle': 'Zeigen, was OpenStreetMap hier kartiert hat',
  'shapes.title': 'Formen aus OpenStreetMap',
  'shapes.about':
    'Gezeichnet, wo OpenStreetMap sie hat, auf der Karte und in den Ebenen. Sie sind Hintergrund: Auswählen lassen sich nur die Knoten und Wege der Quelle.',
  'shapes.estimated':
    'Formen liegen, wo OpenStreetMap sie kartiert; Knoten mit geschätzter Lage nicht, daher müssen beide nicht zusammenpassen.',
  'shapes.download': 'Formen herunterladen ({license})',
  'shapes.onPlates':
    'Die Formen stammen aus OpenStreetMap und liegen auf der Platte, deren level_index ihrer OSM-Ebene gleicht. Beide Quellen nummerieren ihre Ebenen selbst; die Nummern können sich unterscheiden, und eine Form kann auf der falschen Platte liegen.',
  'shapes.overhang':
    'Eine Form, die weit über die Knoten hinausreicht, geht über den Rand ihrer Platte hinaus.',
  'shapes.withoutLevel_one':
    '{count} Form hat in OpenStreetMap keine Ebene und liegt auf keiner Platte.',
  'shapes.withoutLevel_other':
    '{count} Formen haben in OpenStreetMap keine Ebene und liegen auf keiner Platte.',
  'shapes.onOtherLevel_one':
    '{count} Form liegt auf einer OSM-Ebene ohne Platte und ist nicht gezeichnet.',
  'shapes.onOtherLevel_other':
    '{count} Formen liegen auf OSM-Ebenen ohne Platte und sind nicht gezeichnet.',
  'shape.building': 'Gebäude',
  'shape.area': 'Geschoss oder Halle',
  'shape.corridor': 'Gang oder Fußweg',
  'shape.room': 'Raum',
  'shape.platform': 'Bahnsteig',
  'shape.wall': 'Wand',
  'shape.stairs': 'Treppe oder Rolltreppe',
  'shape.elevator': 'Aufzug',
  'shape.entrance': 'Eingang oder Tür',

  'row.published': 'Wie veröffentlicht',
};
