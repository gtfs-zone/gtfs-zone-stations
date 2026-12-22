/** Words for values of the data, in the page's language. */

import { getLocale } from 'gtfs-zone-web-common/i18n/index';
import { t } from './i18n/messages';
import { UNKNOWN_COUNTRY } from './station-filter';
import type { StationEntry } from './station-catalog';

let regions: Intl.DisplayNames | undefined;

export function countryName(code: string | null): string {
  if (code === null || code === UNKNOWN_COUNTRY) {
    return t('list.unknownCountry');
  }
  regions ??= new Intl.DisplayNames(getLocale(), { type: 'region' });
  return regions.of(code) ?? code;
}

export function sourceName(entry: StationEntry): string {
  return entry.feedName ?? entry.feedId ?? t('source.osm');
}

export function stationName(entry: StationEntry): string {
  return entry.name || t('details.unnamed');
}

export function modeName(mode: string): string {
  switch (mode) {
    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
    case '6':
    case '7':
      return t(`mode.${mode}`);
    case '':
      return t('mode.none');
    default:
      return t('mode.other', { mode });
  }
}
