/** The map tool that turns the 3D buildings on and off. */

import { renderOutlineIcon } from 'gtfs-zone-web-common/ui/navbar-action-list';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { t } from './i18n/messages';

const CUBE_ICON =
  'm21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9';

/** Draws the button into `mount`; returns what repaints it for a state. */
export function mountBuildingsControl(
  mount: HTMLElement,
  onToggle: (on: boolean) => void
): (on: boolean) => void {
  const label = escapeHtml(t('buildings.toggle'));
  mount.innerHTML =
    '<div class="card card-bordered bg-base-100 shadow-lg p-1 flex-shrink-0">' +
    `<button type="button" class="btn btn-sm btn-square" title="${label}" aria-label="${label}">${renderOutlineIcon(CUBE_ICON)}</button>` +
    '</div>';
  const button = mount.querySelector('button')!;
  const sync = (on: boolean) => {
    button.classList.toggle('btn-primary', on);
    button.setAttribute('aria-pressed', String(on));
  };
  button.addEventListener('click', () => {
    const on = button.getAttribute('aria-pressed') !== 'true';
    sync(on);
    onToggle(on);
  });
  return sync;
}
