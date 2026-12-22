/**
 * Mounts the shared app shell. Imported first by `main.ts`, so the markup
 * exists before any other module looks up an element id.
 */

import { mountAppShell } from 'gtfs-zone-web-common/ui/app-shell';
import { t } from './i18n/messages';

mountAppShell({
  brandPrefix: 'stations',
  brandSuffix: '.gtfs.zone',
  version: `v${__APP_VERSION__}`,
  panelPlaceholder: t('shell.loading'),
  dock: [
    { id: 'dock-stations', label: t('shell.stations'), active: true },
    { id: 'dock-map', label: t('shell.map') },
  ],
});
