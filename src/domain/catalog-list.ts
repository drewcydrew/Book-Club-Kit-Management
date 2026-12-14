import { catalogueMatches } from './kit-label-search';
import type { Kit, KitLabel, KitStatus, Title } from './model';

export type CatalogSort = { key: 'title' | 'author' | 'kits'; descending: boolean };
export type CatalogRow = { title: Title; kits: Kit[]; genres: string[]; vibes: string[]; missing: string[]; matchingKitIds: Set<string> };
export type CatalogFilters = { query: string; labelIds: readonly string[]; needsDetails: boolean };

// What still has to be filled in before a title is easy to find and can be scheduled.
export function missingDetails(title: Title, kits: readonly Kit[], labels: ReadonlyMap<string, KitLabel>): string[] {
  return [
    title.labelIds.some((id) => labels.has(id)) ? '' : 'No genre or vibe',
    title.isbn.trim() ? '' : 'No ISBN',
    kits.length ? '' : 'No kits',
  ].filter(Boolean);
}

export function labelNames(title: Title, labels: ReadonlyMap<string, KitLabel>, category: KitLabel['category']): string[] {
  return title.labelIds.flatMap((id) => {
    const label = labels.get(id);
    return label?.category === category ? [label.name] : [];
  }).sort((a, b) => a.localeCompare(b));
}

export function kitAvailability(kits: readonly { status: KitStatus }[]): string {
  if (!kits.length) return 'No kits';
  return `${kits.filter((kit) => kit.status === 'available').length} of ${kits.length} available`;
}

// The catalog's rows. A title must have every selected label, as in member preferences.
export function catalogRows(titles: readonly Title[], kitsByTitle: ReadonlyMap<string, Kit[]>, labels: ReadonlyMap<string, KitLabel>,
  filters: CatalogFilters, sort: CatalogSort): CatalogRow[] {
  const rows = titles.flatMap((title) => {
    if (!filters.labelIds.every((id) => title.labelIds.includes(id))) return [];
    const kits = kitsByTitle.get(title.id) ?? [];
    const missing = missingDetails(title, kits, labels);
    if (filters.needsDetails && !missing.length) return [];
    const { matches, matchingKitIds } = catalogueMatches(title, kits, labels, filters.query);
    return matches ? [{ title, kits, missing, matchingKitIds, genres: labelNames(title, labels, 'genre'), vibes: labelNames(title, labels, 'vibe') }] : [];
  });
  const direction = sort.descending ? -1 : 1;
  const byName = (a: CatalogRow, b: CatalogRow) => a.title.name.localeCompare(b.title.name) || a.title.id.localeCompare(b.title.id);
  const bySort = (a: CatalogRow, b: CatalogRow) => sort.key === 'kits' ? a.kits.length - b.kits.length
    : sort.key === 'author' ? a.title.author.localeCompare(b.title.author) : byName(a, b);
  return rows.sort((a, b) => direction * bySort(a, b) || byName(a, b));
}
