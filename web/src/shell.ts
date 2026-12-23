/**
 * Mounts the shared app shell. Imported first by `main.ts`, so the markup
 * exists before any other module looks up an element id.
 */

import { mountAppShell } from 'gtfs-zone-web-common/ui/app-shell';
import { diagramName } from 'gtfs-zone-web-common/gtfs/station/station-labels';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { t } from './i18n/messages';
import { VIEW_KINDS } from './map-view';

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

document.getElementById('map')!.insertAdjacentHTML(
  'afterend',
  `<div id="diagram" class="absolute inset-0 z-10 hidden flex-col bg-base-200"></div>
  <div class="pointer-events-none absolute left-2 top-[4.25rem] z-30 flex flex-wrap gap-2 *:pointer-events-auto">
  <div id="view-switch" role="group" aria-label="${escapeHtml(t('view.label'))}" class="join hidden shadow-lg">${VIEW_KINDS.map(
    (kind) =>
      `<button type="button" class="btn btn-sm join-item" data-kind="${kind}">${escapeHtml(kind === 'map' ? t('view.map') : diagramName(kind))}</button>`
  ).join('')}</div>
  <button type="button" id="shapes-switch" class="btn btn-sm hidden shadow-lg" title="${escapeHtml(t('shapes.toggleTitle'))}">${escapeHtml(t('shapes.toggle'))}</button>
  </div>`
);
