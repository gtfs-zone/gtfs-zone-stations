/** The filters and the list of stations, in the panel. */

import {
  bindListSearch,
  mountLazyList,
} from 'gtfs-zone-web-common/ui/lazy-list';
import type { LazyList } from 'gtfs-zone-web-common/ui/lazy-list';
import { SELECTED_ROW_CLASS } from 'gtfs-zone-web-common/ui/selectable-row';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { t } from './i18n/messages';
import { countryName, sourceName, stationName } from './labels';
import type { StationEntry } from './station-catalog';
import { countBy, countryKey, type StationFilters } from './station-filter';

const PAGE_SIZE = 50;
/** A row further down than this is not drawn just to show it as selected. */
const MAX_DRAWN_FOR_SELECTION = 3000;
const SELECTED = SELECTED_ROW_CLASS.split(' ');

export interface StationListOptions {
  stations: readonly StationEntry[];
  filters: StationFilters;
  onFilter: (filters: StationFilters) => void;
  onSelect: (id: string) => void;
}

function option(value: string, name: string, count: number): string {
  return `<option value="${escapeHtml(value)}">${escapeHtml(t('list.optionCount', { name, count }))}</option>`;
}

function renderFilters(stations: readonly StationEntry[]): string {
  const sources = countBy(stations, (entry) => entry.source);
  const countries = [...countBy(stations, countryKey)]
    .map(([key, count]) => ({ key, name: countryName(key), count }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const sourceOptions = [
    option('gtfs', 'GTFS', sources.get('gtfs') ?? 0),
    option('osm', t('source.osm'), sources.get('osm') ?? 0),
  ];
  return `
    <input id="list-search" type="search" class="input input-sm w-full" placeholder="${escapeHtml(t('list.search'))}" aria-label="${escapeHtml(t('list.search'))}" />
    <div class="flex flex-wrap items-center gap-2">
      <select id="list-source" class="select select-sm min-w-32 flex-1" aria-label="${escapeHtml(t('list.source'))}">
        <option value="">${escapeHtml(t('list.allSources'))}</option>${sourceOptions.join('')}
      </select>
      <select id="list-country" class="select select-sm min-w-32 flex-1" aria-label="${escapeHtml(t('list.country'))}">
        <option value="">${escapeHtml(t('list.allCountries'))}</option>${countries.map(({ key, name, count }) => option(key, name, count)).join('')}
      </select>
      <label class="flex cursor-pointer items-center gap-2 text-sm">
        <input id="list-pathways" type="checkbox" class="toggle toggle-sm" />${escapeHtml(t('list.hasPathways'))}
      </label>
    </div>`;
}

export class StationList {
  private readonly rows: HTMLElement;
  private readonly count: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly source: HTMLSelectElement;
  private readonly country: HTMLSelectElement;
  private readonly pathways: HTMLInputElement;
  private readonly list: LazyList<StationEntry>;
  private shown: StationEntry[] = [];
  private selected: string | null = null;

  constructor(host: HTMLElement, options: StationListOptions) {
    host.innerHTML = `
      ${renderFilters(options.stations)}
      <p id="list-count" class="text-xs opacity-70" aria-live="polite"></p>
      <div class="scroll-rows">
        <ul id="station-rows" role="listbox" tabindex="0" aria-label="${escapeHtml(t('shell.stations'))}"></ul>
      </div>`;
    const find = <T extends HTMLElement>(id: string) =>
      host.querySelector<T>(`#${id}`)!;
    this.rows = find('station-rows');
    this.count = find('list-count');
    this.search = find('list-search');
    this.source = find('list-source');
    this.country = find('list-country');
    this.pathways = find('list-pathways');
    this.setFilters(options.filters);

    const changed = () =>
      options.onFilter({
        query: this.search.value.trim(),
        source: (this.source.value || null) as StationFilters['source'],
        country: this.country.value || null,
        hasPathways: this.pathways.checked,
      });
    bindListSearch(this.search, changed);
    for (const control of [this.source, this.country, this.pathways]) {
      control.addEventListener('change', changed);
    }
    this.rows.addEventListener('click', (event) => {
      const row = (event.target as Element).closest<HTMLElement>('[data-id]');
      if (row) {
        options.onSelect(row.dataset.id!);
      }
    });
    this.list = mountLazyList<StationEntry>(this.rows, {
      items: [],
      pageSize: PAGE_SIZE,
      renderPage: (slice, start) =>
        slice.map((entry, i) => this.renderRow(entry, start + i)).join(''),
      afterAppend: (_nodes, _slice, start) => {
        if (start === 0) {
          this.reveal();
        }
      },
      empty: t('list.none'),
      name: 'stations',
    });
  }

  /** The search box, where the arrow keys still move through the list. */
  get searchInput(): HTMLElement {
    return this.search;
  }

  focus(): void {
    this.rows.focus({ preventScroll: true });
  }

  setFilters(filters: StationFilters): void {
    if (this.search.value.trim() !== filters.query) {
      this.search.value = filters.query;
    }
    this.source.value = filters.source ?? '';
    this.country.value = filters.country ?? '';
    this.pathways.checked = filters.hasPathways;
  }

  show(stations: StationEntry[]): void {
    this.shown = stations;
    this.count.textContent = t('list.count', { count: stations.length });
    this.rows.parentElement!.scrollTop = 0;
    this.list.setItems(stations, { through: this.selectedIndex(true) });
  }

  select(id: string | null): void {
    this.selected = id;
    for (const row of this.rows.querySelectorAll<HTMLElement>('[data-id]')) {
      const on = row.dataset.id === id;
      row.classList.toggle('hover:bg-base-200', !on);
      SELECTED.forEach((name) => row.classList.toggle(name, on));
      row.setAttribute('aria-selected', String(on));
    }
    const index = this.selectedIndex(true);
    if (index >= this.list.shown()) {
      this.list.setItems(this.shown, { keep: true, through: index });
    } else {
      this.reveal();
    }
  }

  /** The station `step` rows from the selected one; the first when none is. */
  neighbour(step: number): StationEntry | undefined {
    const index = this.selectedIndex(false);
    return this.shown[index < 0 ? 0 : index + step];
  }

  private selectedIndex(drawable: boolean): number {
    const index = this.shown.findIndex(({ id }) => id === this.selected);
    return drawable && index > MAX_DRAWN_FOR_SELECTION ? -1 : index;
  }

  private reveal(): void {
    const row = this.rows.querySelector('[aria-selected="true"]');
    if (row) {
      this.rows.setAttribute('aria-activedescendant', row.id);
      row.scrollIntoView({ block: 'nearest' });
    } else {
      this.rows.removeAttribute('aria-activedescendant');
    }
  }

  private renderRow(entry: StationEntry, index: number): string {
    const { counts } = entry;
    const on = entry.id === this.selected;
    const place = `${countryName(entry.country)} · ${sourceName(entry)}`;
    const kinds = [
      t('count.platforms', { count: counts.platforms }),
      t('count.entrances', { count: counts.entrances }),
      t('count.levels', { count: counts.levels }),
    ].join(' · ');
    return `
      <li id="station-row-${index}" role="option" aria-selected="${on}" data-id="${escapeHtml(entry.id)}" class="cursor-pointer rounded px-2 py-1.5 ${on ? SELECTED_ROW_CLASS : 'hover:bg-base-200'}">
        <div class="flex items-baseline gap-2">
          <span class="min-w-0 flex-1 truncate text-sm font-medium">${escapeHtml(stationName(entry))}</span>
          <span class="shrink-0 text-xs tabular-nums">${escapeHtml(t('count.pathways', { count: counts.pathways }))}</span>
        </div>
        <div class="flex flex-wrap gap-x-3 text-xs opacity-70"><span>${escapeHtml(place)}</span><span>${escapeHtml(kinds)}</span></div>
      </li>`;
  }
}
