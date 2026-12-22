/** The panel section on the selected station, as HTML. */

import { formatNumber } from 'gtfs-zone-web-common/i18n/fmt';
import {
  PATHWAY_CATEGORY_STYLES,
  PATHWAY_MODE_STYLES,
} from 'gtfs-zone-web-common/map/pathway-style';
import { renderCloseIcon } from 'gtfs-zone-web-common/ui/modal-utils';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { t } from './i18n/messages';
import { countryName, modeName, sourceName, stationName } from './labels';
import type {
  StationBundle,
  StationEntry,
  StationLicense,
} from './station-catalog';
import { levelFacts, pathwaysByMode, webUrl } from './station-facts';

function section(title: string, body: string): string {
  return `<section class="space-y-1"><h3 class="text-xs font-semibold uppercase tracking-wide opacity-60">${escapeHtml(title)}</h3>${body}</section>`;
}

function muted(text: string): string {
  return `<p class="text-sm opacity-70">${escapeHtml(text)}</p>`;
}

function link(url: string, text: string): string {
  return `<a class="link break-all" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text)}</a>`;
}

function renderCounts(entry: StationEntry): string {
  const { counts } = entry;
  const cells: Array<[string, number]> = [
    [t('details.pathways'), counts.pathways],
    [t('details.platforms'), counts.platforms],
    [t('details.entrances'), counts.entrances],
    [t('details.levels'), counts.levels],
    [t('details.genericNodes'), counts.genericNodes],
    [t('details.boardingAreas'), counts.boardingAreas],
  ];
  const body = cells
    .map(
      ([label, count]) =>
        `<div><dd class="text-lg font-semibold tabular-nums leading-tight">${formatNumber(count)}</dd><dt class="text-xs opacity-70">${escapeHtml(label)}</dt></div>`
    )
    .join('');
  return section(
    t('details.counts'),
    `<dl class="grid grid-cols-3 gap-2">${body}</dl>`
  );
}

function levelButton(
  id: string | null,
  selected: string | null,
  text: string,
  title = ''
): string {
  const on = id === selected;
  const attribute = id === null ? '' : ` data-level="${escapeHtml(id)}"`;
  return `<button type="button" class="btn btn-xs ${on ? 'btn-primary' : ''}" data-level-button${attribute} aria-pressed="${on}"${title ? ` title="${escapeHtml(title)}"` : ''}>${escapeHtml(text)}</button>`;
}

function renderLevels(bundle: StationBundle, level: string | null): string {
  const levels = levelFacts(bundle);
  if (levels.length === 0) {
    return section(t('details.levels'), muted(t('details.noLevels')));
  }
  const buttons = levels.map(({ id, name, index, stops }) =>
    levelButton(
      id,
      level,
      index === '' ? name : `${index}: ${name}`,
      t('count.stops', { count: stops })
    )
  );
  return section(
    t('details.levels'),
    `${muted(t('details.levelsHint'))}
     <div class="flex flex-wrap gap-1">${levelButton(null, level, t('details.allLevels'))}${buttons.join('')}</div>`
  );
}

function renderModes(bundle: StationBundle): string {
  const modes = pathwaysByMode(bundle.pathways);
  if (modes.length === 0) {
    return section(t('details.pathways'), muted(t('details.noPathways')));
  }
  const rows = modes.map(([mode, count]) => {
    // The map draws a pathway of no known mode as a walkway.
    const { category } =
      PATHWAY_MODE_STYLES[Number(mode)] ?? PATHWAY_MODE_STYLES[1];
    const { color } = PATHWAY_CATEGORY_STYLES[category];
    return `<li class="flex items-center gap-2 text-sm"><span class="h-1 w-4 shrink-0 rounded" style="background:${color}"></span><span class="flex-1">${escapeHtml(modeName(mode))}</span><span class="tabular-nums">${formatNumber(count)}</span></li>`;
  });
  return section(t('details.pathways'), `<ul>${rows.join('')}</ul>`);
}

function renderSource(bundle: StationBundle): string {
  if (bundle.source === 'gtfs') {
    const { feedId, feedName } = bundle.provenance;
    return section(
      t('details.source'),
      `<p class="text-sm">${escapeHtml(t('details.feed', { name: feedName }))} <code class="text-xs opacity-70">${escapeHtml(feedId)}</code></p>`
    );
  }
  const { elements, extract, extractDate } = bundle.provenance;
  const links = elements.map((element) =>
    link(`https://www.openstreetmap.org/${element}`, element)
  );
  return section(
    t('details.source'),
    `<p class="text-sm">${escapeHtml(t('details.extract', { extract, date: extractDate }))}</p><p class="max-h-24 overflow-y-auto text-xs">${links.join(', ')}</p>`
  );
}

function renderLicense(license: StationLicense): string {
  const items = [
    ...license.spdxIds.map((id) => escapeHtml(id)),
    ...license.urls.map((text) => {
      const url = webUrl(text);
      return url ? link(url, text) : escapeHtml(text);
    }),
  ];
  const flags = Object.entries(license.flags).map(
    ([flag, value]) =>
      `<li><code class="text-xs">${escapeHtml(flag)}</code>: ${escapeHtml(value)}</li>`
  );
  const stated =
    items.length === 0
      ? muted(t('details.noLicense'))
      : `<ul class="text-sm">${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
  return section(
    t('details.license'),
    stated + (flags.length ? `<ul class="text-sm">${flags.join('')}</ul>` : '')
  );
}

/** What is known before the bundle is loaded; `body` goes under it. */
export function renderStation(
  entry: StationEntry,
  bundleUrl: string,
  body: string
): string {
  const file = `${entry.path.replace(/\.json$/, '').replace(/\//g, '-')}.json`;
  return `
    <div class="flex items-start gap-2">
      <div class="min-w-0 flex-1">
        <h2 class="text-lg font-bold leading-tight">${escapeHtml(stationName(entry))}</h2>
        <p class="text-sm opacity-70">${escapeHtml(`${countryName(entry.country)} · ${sourceName(entry)}`)}</p>
        <p class="text-xs opacity-60 break-all">${escapeHtml(entry.id)}</p>
      </div>
      <a class="btn btn-sm" data-download href="${escapeHtml(bundleUrl)}" download="${escapeHtml(file)}">${escapeHtml(t('details.download'))}</a>
      <button type="button" class="btn btn-ghost btn-sm btn-square" data-close aria-label="${escapeHtml(t('details.close'))}" title="${escapeHtml(t('details.close'))}">${renderCloseIcon()}</button>
    </div>
    ${renderCounts(entry)}
    ${body}
    ${renderLicense(entry.license)}`;
}

/** What only the bundle says. */
export function renderBundle(
  bundle: StationBundle,
  level: string | null
): string {
  const attribution = bundle.attribution
    ? `<p class="text-sm">${escapeHtml(bundle.attribution)}</p>`
    : muted(t('details.noAttribution'));
  return [
    renderLevels(bundle, level),
    renderModes(bundle),
    renderSource(bundle),
    section(t('details.attribution'), attribution),
  ].join('');
}

export function renderNotice(text: string): string {
  return muted(text);
}
