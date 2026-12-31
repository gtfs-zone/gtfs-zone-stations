/** Home's heading and lede, also what the panel shows while the app loads. */

import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { t } from './i18n/messages';

export function introHtml(): string {
  const steps = [t('home.search'), t('home.click'), t('home.inside')];
  return `
    <section class="space-y-3 text-sm">
      <h1 class="text-lg font-semibold">${escapeHtml(t('home.title'))}</h1>
      <p>${escapeHtml(t('home.intro'))}</p>
      <ul class="list-disc space-y-1 pl-5">${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}</ul>
    </section>`;
}
