import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { en } from './catalog.en';

export const de: Translation<typeof en> = {
  'app.title': 'stations.gtfs.zone - Eingänge, Ebenen und Wege von Stationen',
  'app.noWebgl':
    'Die Karte braucht WebGL, das in diesem Browser ausgeschaltet ist oder nicht unterstützt wird.',

  'shell.loading': 'Stationen werden geladen',
  'shell.stations': 'Stationen',
  'shell.map': 'Karte',
  'shell.theme': 'Design wechseln',
  'shell.moveUp': 'Vorherige Station',
  'shell.moveDown': 'Nächste Station',

  'load.indexFailed': 'Der Stationsindex konnte nicht geladen werden: {reason}',
  'load.stationFailed': 'Diese Station konnte nicht geladen werden: {reason}',
  'load.station': 'Station wird geladen',
  'load.unknownStation': 'Keine Station mit der ID {id}',
  'load.downloadFailed':
    'Die Station konnte nicht heruntergeladen werden: {reason}',

  'list.search': 'Nach Name, Feed oder ID suchen',
  'list.source': 'Quelle',
  'list.allSources': 'Alle Quellen',
  'list.country': 'Land',
  'list.allCountries': 'Alle Länder',
  'list.unknownCountry': 'Land unbekannt',
  'list.hasPathways': 'Mit Wegen',
  'list.count_one': '{count} Station',
  'list.count_other': '{count} Stationen',
  'list.none': 'Keine Station passt zu diesen Filtern.',
  'list.optionCount': '{name} ({count})',

  'source.osm': 'OpenStreetMap',

  'count.platforms_one': '{count} Bahnsteig',
  'count.platforms_other': '{count} Bahnsteige',
  'count.entrances_one': '{count} Eingang',
  'count.entrances_other': '{count} Eingänge',
  'count.levels_one': '{count} Ebene',
  'count.levels_other': '{count} Ebenen',
  'count.pathways_one': '{count} Weg',
  'count.pathways_other': '{count} Wege',
  'count.stops_one': '{count} Haltepunkt',
  'count.stops_other': '{count} Haltepunkte',

  'details.close': 'Station schließen',
  'details.unnamed': 'Station ohne Namen',
  'details.counts': 'Inhalt',
  'details.platforms': 'Bahnsteige',
  'details.entrances': 'Eingänge',
  'details.genericNodes': 'Generische Knoten',
  'details.boardingAreas': 'Einstiegsbereiche',
  'details.levels': 'Ebenen',
  'details.levelsHint':
    'Eine Ebene wählen, um die anderen auf der Karte abzublenden.',
  'details.noLevels': 'Die Quelle gibt keine Ebenen an.',
  'details.allLevels': 'Alle Ebenen',
  'details.pathways': 'Wege',
  'details.noPathways': 'Die Quelle gibt keine Wege an.',
  'details.source': 'Quelle',
  'details.feed': 'GTFS-Feed {name}',
  'details.extract': 'OpenStreetMap, Auszug {extract} vom {date}',
  'details.license': 'Lizenz',
  'details.noLicense': 'Unbekannt: Die Quelle nennt keine Lizenz.',
  'details.attribution': 'Namensnennung',
  'details.noAttribution': 'Die Quelle nennt keine.',
  'details.download': 'JSON herunterladen',

  'mode.1': 'Gehweg',
  'mode.2': 'Treppe',
  'mode.3': 'Fahrsteig',
  'mode.4': 'Rolltreppe',
  'mode.5': 'Aufzug',
  'mode.6': 'Fahrkartensperre',
  'mode.7': 'Ausgangssperre',
  'mode.other': 'Modus {mode}',
  'mode.none': 'Kein Modus angegeben',

  'stop.platform': 'Bahnsteig',
  'stop.level': 'Ebene: {name}',
  'stop.code': 'Bahnsteigcode: {code}',
};
