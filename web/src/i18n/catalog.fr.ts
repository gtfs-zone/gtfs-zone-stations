import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { en } from './catalog.en';

export const fr: Translation<typeof en> = {
  'app.title':
    'stations.gtfs.zone - Entrées, niveaux et cheminements des stations',
  'app.noWebgl':
    'La carte a besoin de WebGL, que ce navigateur a désactivé ou ne prend pas en charge.',

  'shell.loading': 'Chargement des stations',
  'shell.stations': 'Stations',
  'shell.map': 'Carte',
  'shell.theme': 'Changer de thème',
  'shell.moveUp': 'Station précédente',
  'shell.moveDown': 'Station suivante',

  'load.indexFailed': "Impossible de charger l'index des stations : {reason}",
  'load.stationFailed': 'Impossible de charger cette station : {reason}',
  'load.station': 'Chargement de la station',
  'load.unknownStation': "Aucune station avec l'identifiant {id}",
  'load.downloadFailed': 'Impossible de télécharger la station : {reason}',

  'list.search': 'Rechercher par nom, flux ou identifiant',
  'list.source': 'Source',
  'list.allSources': 'Toutes les sources',
  'list.country': 'Pays',
  'list.allCountries': 'Tous les pays',
  'list.unknownCountry': 'Pays inconnu',
  'list.hasPathways': 'Avec cheminements',
  'list.count_one': '{count} station',
  'list.count_other': '{count} stations',
  'list.none': 'Aucune station ne correspond à ces filtres.',
  'list.optionCount': '{name} ({count})',

  'source.osm': 'OpenStreetMap',

  'count.platforms_one': '{count} quai',
  'count.platforms_other': '{count} quais',
  'count.entrances_one': '{count} entrée',
  'count.entrances_other': '{count} entrées',
  'count.levels_one': '{count} niveau',
  'count.levels_other': '{count} niveaux',
  'count.pathways_one': '{count} cheminement',
  'count.pathways_other': '{count} cheminements',
  'count.stops_one': '{count} arrêt',
  'count.stops_other': '{count} arrêts',

  'details.close': 'Fermer la station',
  'details.unnamed': 'Station sans nom',
  'details.counts': 'Contenu',
  'details.platforms': 'Quais',
  'details.entrances': 'Entrées',
  'details.genericNodes': 'Nœuds génériques',
  'details.boardingAreas': "Zones d'embarquement",
  'details.levels': 'Niveaux',
  'details.levelsHint':
    'Choisissez un niveau pour estomper les autres sur la carte.',
  'details.noLevels': 'La source ne donne aucun niveau.',
  'details.allLevels': 'Tous les niveaux',
  'details.pathways': 'Cheminements',
  'details.noPathways': 'La source ne donne aucun cheminement.',
  'details.source': 'Source',
  'details.feed': 'Flux GTFS {name}',
  'details.extract': 'OpenStreetMap, extrait {extract} du {date}',
  'details.license': 'Licence',
  'details.noLicense': "Inconnue : la source n'indique aucune licence.",
  'details.attribution': 'Attribution',
  'details.noAttribution': "La source n'en indique aucune.",
  'details.download': 'Télécharger le JSON',

  'mode.1': 'Couloir',
  'mode.2': 'Escalier',
  'mode.3': 'Trottoir roulant',
  'mode.4': 'Escalier mécanique',
  'mode.5': 'Ascenseur',
  'mode.6': 'Portillon de validation',
  'mode.7': 'Portillon de sortie',
  'mode.other': 'Mode {mode}',
  'mode.none': 'Mode non indiqué',

  'stop.platform': 'Quai',
  'stop.level': 'Niveau : {name}',
  'stop.code': 'Code du quai : {code}',
};
