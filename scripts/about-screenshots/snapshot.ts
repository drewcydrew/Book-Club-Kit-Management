/// <reference types="node" />
// Reads the Hume catalogue once, read-only, to choose real book titles and covers for the About page screenshots.
// Usage (from the repository root): node --import tsx scripts/about-screenshots/snapshot.ts [--refresh]
// With --synopses, it only adds catalogue synopses to the titles already in data/titles.json, matched by ISBN, and keeps
// the selection and covers as they are.
//
// Safety: this script only ever issues unauthenticated GET requests, so it cannot change anything in Hume. It keeps
// a whitelist of catalogue fields and a popularity count; no club, member, ballot or schedule detail is saved.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..', '..');
const dataFile = path.join(__dirname, 'data', 'titles.json');
const coverDir = path.join(root, '.expo', 'about-screenshots', 'covers');
const wanted = 40;
const minimumWidth = 250;
const service = 'hume';

export type SnapshotTitle = {
  name: string; author: string; isbn: string; pages: number; genre: string; publisher: string | null;
  datePublished: string | null; largePrint: boolean; audio: boolean; coverUrl: string; popularity: number; synopsis?: string | null;
};

const allowed = ['name', 'author', 'isbn', 'pages', 'genre', 'publisher', 'datePublished', 'largePrint', 'audio', 'coverUrl', 'popularity', 'synopsis'];
// Synopses are shown in a details panel, so a long one is cut at the last sentence that fits.
const synopsisLimit = 420;

function apiBase(): string {
  const env = fs.readFileSync(path.join(root, '.env'), 'utf8');
  const line = env.split(/\r?\n/).find((item) => item.startsWith('EXPO_PUBLIC_API_URL='));
  if (!line) throw new Error('EXPO_PUBLIC_API_URL is not set in .env.');
  return line.slice('EXPO_PUBLIC_API_URL='.length).trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
}

// The only network entry point: GET, no credentials.
async function get(url: string): Promise<Response> {
  return fetch(url, { method: 'GET', headers: { 'X-Library-Service-Id': service } });
}

type ApiTitle = {
  id: string; name: string; author: string; isbn: string; pages: number; genres: string; coverUrl?: string | null;
  publisher?: string | null; datePublished?: string | null; largePrint: boolean; audio: boolean; synopsis?: string | null;
};
type ApiSchedule = { assignments: { kitId: string }[]; kits: { id: string; titleId: string }[]; titles: ApiTitle[] };

// JPEG dimensions come from the start-of-frame marker, so no image library is needed.
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue; }
    const marker = bytes[offset + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) { offset += marker === 0xff ? 1 : 2; continue; }
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: (bytes[offset + 5] << 8) | bytes[offset + 6], width: (bytes[offset + 7] << 8) | bytes[offset + 8] };
    }
    offset += 2 + length;
  }
  return null;
}

// Display tidy only: the catalogue text is otherwise left exactly as stored.
export function tidyTitle(name: string): string {
  return name.replace(/\s+/g, ' ').replace(/\s+:\s.*$/, '').replace(/\s+a (novel|memoir)$/i, '').trim();
}

// Catalogue text is stored as proper UTF-8; this only normalises whitespace.
export function repairText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function tidySynopsis(text: string | null | undefined): string | null {
  const clean = repairText(text ?? '');
  if (!clean) return null;
  if (clean.length <= synopsisLimit) return clean;
  const cut = clean.slice(0, synopsisLimit);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > synopsisLimit / 3 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

// "Surname, Given" becomes "Given Surname"; anything more complex is left alone.
export function tidyAuthor(author: string): string {
  const fixed = repairText(author).replace(/\s*\(.*\)\s*$/, '');
  const parts = fixed.split(',').map((part) => part.trim());
  return parts.length === 2 && !/\s/.test(parts[0]) ? `${parts[1]} ${parts[0]}` : fixed;
}

// Reviewed by hand against the books themselves, for the few titles whose catalogue text is too long to display.
const nameOverrides: Record<string, string> = {
  'Dropping the Mask The Long-Awaited Inspiring New Memoir from the Legendary Australian Screen Icon Beloved by All': 'Dropping the Mask',
};

// Source genres in the catalogue are inconsistent (mixed languages, stray words, some plainly wrong), so the
// screenshots use one conservative label per book instead. Memoir and mystery are the only inferences made.
export function deriveGenre(genres: string, name: string): string {
  if (/butter/i.test(name)) return 'Fiction';
  if (/memoir|biograph|autobiograph/i.test(genres)) return 'Memoir';
  if (/mystery|thriller|suspense|crime|detective/i.test(genres)) return 'Mystery';
  if (/histor/i.test(genres)) return 'Historical';
  if (/romance/i.test(genres)) return 'Romance';
  return 'Fiction';
}

// Every scheduled title in the catalogue, with how many clubs scheduled it.
async function readCatalogue(base: string) {
  console.log(`Reading the ${service} catalogue (GET only) from ${new URL(base).host}`);
  const clubs = await get(`${base}/api/club-schedules`).then((response) => response.json() as Promise<{ id: string }[]>);
  const popularity = new Map<string, number>();
  const titles = new Map<string, ApiTitle>();
  for (const club of clubs) {
    const schedule = await get(`${base}/api/club-schedules/${encodeURIComponent(club.id)}`).then((response) => response.json() as Promise<ApiSchedule>);
    const seen = new Set<string>();
    for (const assignment of schedule.assignments) {
      const kit = schedule.kits.find((item) => item.id === assignment.kitId);
      if (kit && !seen.has(kit.titleId)) { seen.add(kit.titleId); popularity.set(kit.titleId, (popularity.get(kit.titleId) ?? 0) + 1); }
    }
    for (const title of schedule.titles) titles.set(title.id, title);
  }
  console.log(`${titles.size} scheduled titles across ${clubs.length} clubs`);
  return { titles, popularity };
}

async function addSynopses(base: string) {
  const { titles } = await readCatalogue(base);
  // Shared schedules list titles only while a schedule is published, so an empty read changes nothing.
  if (!titles.size) throw new Error('The catalogue returned no scheduled titles (no schedule is published), so titles.json was left unchanged.');
  const byIsbn = new Map([...titles.values()].map((title) => [title.isbn, title]));
  const saved: SnapshotTitle[] = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  let found = 0;
  for (const item of saved) {
    item.synopsis = tidySynopsis(byIsbn.get(item.isbn)?.synopsis);
    if (item.synopsis) found += 1;
  }
  fs.writeFileSync(dataFile, `${JSON.stringify(saved, null, 2)}\n`);
  console.log(`Added synopses to ${found} of ${saved.length} titles in ${path.relative(root, dataFile)}.`);
}

async function main() {
  const base = apiBase();
  if (process.argv.includes('--synopses')) return addSynopses(base);
  const { titles, popularity } = await readCatalogue(base);

  fs.mkdirSync(coverDir, { recursive: true });
  const ranked = [...popularity].sort((a, b) => b[1] - a[1] || (titles.get(a[0])!.name).localeCompare(titles.get(b[0])!.name));
  const picked: SnapshotTitle[] = [];
  const skipped: string[] = [];
  for (const [id, count] of ranked) {
    if (picked.length >= wanted) break;
    const title = titles.get(id)!;
    if (!title.coverUrl || !/^[0-9]{10}([0-9]{3})?$/.test(title.isbn)) { skipped.push(`${title.name}: no cover or ISBN`); continue; }
    const response = await get(title.coverUrl);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const size = response.ok ? jpegSize(bytes) : null;
    if (!size || size.width < minimumWidth || size.height / size.width < 1.3 || size.height / size.width > 1.6) {
      skipped.push(`${title.name}: ${size ? `${size.width}x${size.height}` : 'cover did not load as a JPEG'}`);
      continue;
    }
    fs.writeFileSync(path.join(coverDir, `${title.isbn}.jpg`), bytes);
    picked.push({
      name: nameOverrides[title.name] ?? tidyTitle(repairText(title.name)), author: tidyAuthor(title.author), isbn: title.isbn, pages: title.pages,
      genre: deriveGenre(title.genres, title.name), publisher: title.publisher ?? null, datePublished: title.datePublished ?? null,
      largePrint: title.largePrint, audio: title.audio, coverUrl: title.coverUrl, popularity: count, synopsis: tidySynopsis(title.synopsis),
    });
  }
  if (picked.length < wanted) throw new Error(`Only ${picked.length} titles had a usable cover; ${wanted} are needed.`);
  for (const item of picked) {
    const extra = Object.keys(item).filter((key) => !allowed.includes(key));
    if (extra.length) throw new Error(`Unexpected field in snapshot: ${extra.join(', ')}`);
    if (/\uFFFD|\s:\s|\(/.test(`${item.name} ${item.author}`)) throw new Error(`Untidy catalogue text needs an override: ${item.name} / ${item.author}`);
  }
  fs.writeFileSync(dataFile, `${JSON.stringify(picked, null, 2)}\n`);
  console.log(`Saved ${picked.length} titles to ${path.relative(root, dataFile)}; skipped ${skipped.length}:`);
  skipped.slice(0, 8).forEach((line) => console.log(`  - ${line}`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) main().catch((error) => { console.error(error); process.exitCode = 1; });
