import type { Translation } from 'gtfs-zone-web-common/i18n/index';
import type { en } from './catalog.en';

export const fr: Translation<typeof en> = {
  'app.title':
    'stations.gtfs.zone - Entrées, niveaux et cheminements des stations',
  'app.noWebgl':
    'La carte a besoin de WebGL, que ce navigateur a désactivé ou ne prend pas en charge.',

  'shell.loading': 'Chargement des stations',
  'shell.browse': 'Parcourir',
  'shell.map': 'Carte',
  'shell.theme': 'Changer de thème',

  'load.indexFailed': "Impossible de charger l'index des stations : {reason}",
  'load.stationFailed': 'Impossible de charger cette station : {reason}',
  'load.station': 'Chargement de la station',
  'load.shape': 'Chargement de {id} depuis OpenStreetMap',
  'load.retry': 'Réessayer',
  'load.unknownStation': "Aucune station avec l'identifiant {id}",
  'load.unknownThing': "Cette station n'a rien avec l'identifiant {id}",
  'load.shapesFailed':
    "Impossible de charger les données d'OpenStreetMap, {id} ne peut donc pas être affiché",
  'load.downloadFailed': 'Impossible de télécharger la station : {reason}',

  'search.stations': 'Stations',
  'search.nodes': 'Dans cette station',

  'crumb.home': 'Stations',
  'crumb.allStations': 'Toutes les stations',
  'crumb.pathway': 'Cheminement',
  'crumb.level': 'Niveau',
  'crumb.shape': 'Objet OpenStreetMap',

  'home.title': "L'intérieur des stations",
  'home.intro':
    'Entrées, quais, niveaux et cheminements qui les relient, tels que les publient les réseaux de transport et OpenStreetMap.',
  'home.search': 'Cherchez une station par nom ou stop_id.',
  'home.click': 'Ou cliquez sur un point de la carte.',
  'home.inside':
    'Dans une station, cliquez sur un nœud ou un cheminement pour voir à quoi il est relié.',
  'home.counts': 'Dans le jeu de données',
  'home.feeds': 'Flux GTFS',

  'source.osm': 'OpenStreetMap',

  'kind.entrances': 'Entrées',
  'kind.platforms': 'Quais',
  'kind.boardingAreas': "Zones d'embarquement",
  'kind.genericNodes': 'Nœuds génériques',
  'kind.others': 'Autres arrêts',
  'kind.levels': 'Niveaux',
  'kind.pathways': 'Cheminements',
  'count.nodes_one': '{count} nœud',
  'count.nodes_other': '{count} nœuds',

  'station.unnamed': 'Station sans nom',
  'station.unknownCountry': 'Pays inconnu',
  'station.contents': 'Contenu',
  'station.noLevels': 'La source ne donne aucun niveau.',
  'station.withoutLevel_one': "{count} nœud n'a pas de niveau.",
  'station.withoutLevel_other': "{count} nœuds n'ont pas de niveau.",
  'station.noPathways': 'La source ne donne aucun cheminement.',
  'station.source': 'Source',
  'station.feed': 'Flux GTFS {name}',
  'station.extract': 'OpenStreetMap, extrait {extract} du {date}',
  'station.license': 'Licence',
  'station.noLicense': "Inconnue : la source n'indique aucune licence.",
  'station.download': 'Télécharger le JSON',

  'mode.1': 'Couloir',
  'mode.2': 'Escalier',
  'mode.3': 'Trottoir roulant',
  'mode.4': 'Escalier mécanique',
  'mode.5': 'Ascenseur',
  'mode.6': 'Portillon de validation',
  'mode.7': 'Portillon de sortie',
  'mode.other': 'Mode {mode}',
  'mode.none': 'Mode non indiqué',

  'direction.out': 'Sens unique, sortant',
  'direction.in': 'Sens unique, entrant',
  'direction.both': 'Dans les deux sens',
  'direction.loop': 'Vers lui-même',

  'measure.length': '{length} m',
  'measure.time': '{seconds} s',
  'measure.stepsUp_one': '{count} marche à monter',
  'measure.stepsUp_other': '{count} marches à monter',
  'measure.stepsDown_one': '{count} marche à descendre',
  'measure.stepsDown_other': '{count} marches à descendre',
  'measure.out': 'sortant : {measures}',
  'measure.in': 'entrant : {measures}',

  'stop.platform': 'Quai',
  'stop.code': 'Code du quai {code}',
  'stop.codeLabel': 'Code du quai',
  'stop.name': 'Nom',
  'stop.description': 'Description',
  'stop.missing': 'Absent de cette station',

  'node.parent': 'Sur le quai',
  'node.connections': 'Relié à',
  'node.noConnections': 'Aucun cheminement ne touche ce nœud.',

  'pathway.open': 'Cheminement',
  'pathway.openOut': 'Sortant',
  'pathway.openIn': 'Entrant',
  'pathway.from': 'De',
  'pathway.to': 'Vers',
  'pathway.direction': 'Sens',
  'pathway.oneWay': 'Sens unique',
  'pathway.back': 'Le retour, publié sur sa propre ligne',

  'level.none': 'Niveau non indiqué',
  'level.exits': 'Accès aux autres niveaux',
  'level.noExits': 'Aucun cheminement ne quitte ce niveau.',
  'level.nodes': 'À ce niveau',
  'level.noNodes': "Aucun nœud n'est à ce niveau.",
  'level.exitEnds': '{here} vers {there}',

  'view.label': 'Vue de la station',
  'view.map': 'Carte',
  'view.layers': 'Niveaux',
  'view.graph': 'Graphe',
  'buildings.toggle': 'Bâtiments en 3D (zoomer pour les voir)',
  'diagram.more': '+{count} autres',
  'diagram.fewer': 'Afficher moins',
  'diagram.legend': 'Légende',
  'diagram.estimated': "Position estimée d'après les cheminements",
  'diagram.northLetter': 'N',
  'diagram.gap': 'Espace entre les niveaux',
  'diagram.turnLeft': 'Tourner à gauche',
  'diagram.turnRight': 'Tourner à droite',
  'diagram.orbit':
    'Tourner et incliner : faites glisser, ou utilisez les flèches. Un clic réinitialise la vue.',
  'diagram.reset': 'Réinitialiser la vue',
  'diagram.zoomIn': 'Zoom avant',
  'diagram.zoomOut': 'Zoom arrière',
  'diagram.fit': 'Tout afficher',
  'diagram.empty': 'La source ne donne aucun nœud à dessiner.',

  'shapes.toggle': 'Formes OSM',
  'shapes.toggleTitle': "Afficher ce qu'OpenStreetMap a cartographié ici",
  'shapes.title': "Formes d'OpenStreetMap",
  'shapes.about':
    "Dessinées là où OpenStreetMap les place, sur la carte et dans les niveaux. Sélectionnez-en une pour voir ses tags et les nœuds à l'intérieur.",
  'shapes.estimated':
    'Les formes sont là où OpenStreetMap les cartographie ; les nœuds dont la position est estimée ne le sont pas, les deux peuvent donc ne pas coïncider.',
  'shapes.download': 'Télécharger les formes ({license})',
  'shapes.openOsm': '{id} sur openstreetmap.org',
  'shapes.noTouching':
    'Il ne partage aucun point avec une autre forme de son niveau.',
  'shapes.touching': "Formes OSM qu'il touche",
  'shapes.withinUnknown':
    "OpenStreetMap ne donne pas de niveau : impossible de dire quels nœuds sont à l'intérieur.",
  'shapes.noNodesWithin':
    "Aucun nœud n'a sa position publiée ici, à un niveau correspondant.",
  'shapes.withinNote':
    "Leur position publiée est à l'intérieur ou à {metres} m au plus, à un niveau correspondant. Cela n'en fait pas le même objet.",
  'shapes.nodesWithin': "Nœuds GTFS à l'intérieur",
  'shapes.levelNote':
    'Associés seulement par numéro égal. Le flux et OpenStreetMap numérotent leurs niveaux chacun à sa façon : le même numéro peut être un autre étage.',
  'shapes.shifted':
    'Les niveaux OSM sont décalés de {shift} ici pour rejoindre ceux du flux.',
  'shapes.levelUnmatched': "Le flux n'a pas de niveau correspondant.",
  'shapes.osmLevel': 'Niveau OSM {level}',
  'floors.value': 'Niveaux OSM : {shift}',
  'floors.down': 'Descendre les niveaux OSM',
  'floors.up': 'Monter les niveaux OSM',
  'floors.auto': 'Auto',
  'floors.autoTitle':
    'Décaler les niveaux OSM pour faire correspondre le plus de quais',
  'floors.label': 'Niveaux OSM par rapport à ceux du flux',
  'shape.building': 'Bâtiment',
  'shape.area': 'Étage ou hall',
  'shape.corridor': 'Couloir ou chemin',
  'shape.room': 'Salle',
  'shape.platform': 'Quai',
  'shape.wall': 'Mur',
  'shape.stairs': 'Escalier ou escalator',
  'shape.elevator': 'Ascenseur',
  'shape.entrance': 'Entrée ou porte',
  'shape.noLevel': 'Pas de niveau dans OpenStreetMap',
  'shape.levels': 'Niveau OSM {levels}',

  'row.published': 'Tel que publié',
};
