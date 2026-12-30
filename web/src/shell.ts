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
  mapControlsExtra:
    '<div id="buildings-mount" class="pointer-events-auto flex-shrink-0"></div>',
  dock: [
    { id: 'dock-browse', label: t('shell.browse'), active: true },
    { id: 'dock-map', label: t('shell.map') },
  ],
});
