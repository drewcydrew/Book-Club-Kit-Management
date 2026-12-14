import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogRows, kitAvailability, missingDetails, type CatalogFilters, type CatalogSort } from '../src/domain/catalog-list';
import { indexKits } from '../src/domain/kit-label-search';
import type { Kit, KitLabel, Title } from '../src/domain/model';

const title = (id: string, name: string, author: string, labelIds: string[], isbn = '123'): Title =>
  ({ id, name, author, isbn, pages: 1, genres: '', labelIds, notes: '', largePrint: false, audio: false });
const kit = (id: string, titleId: string, status: Kit['status'] = 'available'): Kit =>
  ({ id, titleId, barcode: `bar-${id}`, components: [], branch: 'Central', copies: 1, extras: '', status, labelIds: [] });
const labels = new Map<string, KitLabel>([
  ['g', { id: 'g', category: 'genre', name: 'Mystery', revision: 1 }],
  ['v', { id: 'v', category: 'vibe', name: 'Cosy', revision: 1 }],
]);
const titles = [title('1', 'Beta', 'Young', ['g', 'v']), title('2', 'Alpha', 'Zed', ['g']), title('3', 'Gamma', 'Adams', [], '')];
const kits = indexKits([kit('a', '1'), kit('b', '1', 'out'), kit('c', '2')]);
const rows = (filters: Partial<CatalogFilters>, sort: CatalogSort = { key: 'title', descending: false }) =>
  catalogRows(titles, kits, labels, { query: '', labelIds: [], needsDetails: false, ...filters }, sort);
const ids = (...args: Parameters<typeof rows>) => rows(...args).map((row) => row.title.id);

test('catalog rows sort by title, author and kit count', () => {
  assert.deepEqual(ids({}), ['2', '1', '3']);
  assert.deepEqual(ids({}, { key: 'title', descending: true }), ['3', '1', '2']);
  assert.deepEqual(ids({}, { key: 'author', descending: false }), ['3', '1', '2']);
  assert.deepEqual(ids({}, { key: 'kits', descending: true }), ['1', '2', '3']);
});

test('a title must have every selected label', () => {
  assert.deepEqual(ids({ labelIds: ['g'] }), ['2', '1']);
  assert.deepEqual(ids({ labelIds: ['g', 'v'] }), ['1']);
});

test('needs details finds titles with no label, ISBN or kits', () => {
  assert.deepEqual(ids({ needsDetails: true }), ['3']);
  assert.deepEqual(missingDetails(titles[2], [], labels), ['No genre or vibe', 'No ISBN', 'No kits']);
  assert.deepEqual(missingDetails(title('4', 'Delta', 'X', ['deleted']), [kit('d', '4')], labels), ['No genre or vibe']);
  assert.deepEqual(missingDetails(titles[0], [kit('a', '1')], labels), []);
});

test('filters combine with search, including kit barcodes', () => {
  assert.deepEqual(ids({ query: 'bar-c', labelIds: ['g'] }), ['2']);
  assert.deepEqual(ids({ query: 'bar-c', needsDetails: true }), []);
  assert.deepEqual([...rows({ query: 'bar-b' })[0].matchingKitIds], ['b']);
});

test('availability counts only available kits', () => {
  assert.equal(kitAvailability(kits.get('1') ?? []), '1 of 2 available');
  assert.equal(kitAvailability([]), 'No kits');
});
