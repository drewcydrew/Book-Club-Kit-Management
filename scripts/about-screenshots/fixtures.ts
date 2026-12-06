// Entirely fictional demo data for the About page screenshots. No real library, club, person or book appears here.
import { cadenceMonths, slotMeetingDate } from '../../src/domain/cadence';
import { draft, rankings } from '../../src/domain/logic';
import type { Ballot, Club, Cycle, Data, Event, Kit, KitLabel, Membership, Person, Slot, Title } from '../../src/domain/model';
import type { ClubKit, SharedClub, SharedData } from '../../src/state/api';

export const serviceId = 'harbour';
export const services = [{ id: serviceId, name: 'Harbour Library' }];

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const palettes = [
  ['#0e7a78', '#073f46'], ['#9b2585', '#4a1260'], ['#e8a317', '#a4500e'], ['#c8382f', '#6a1530'],
  ['#2f6f9f', '#16365e'], ['#4c8b5a', '#1f4a3a'], ['#7a5ea8', '#34265e'], ['#d9772b', '#8a2f1d'],
];

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && `${line} ${word}`.length > width) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Generated artwork stands in for real book covers, so no copyrighted images are used.
function cover(index: number, name: string, author: string): string {
  const [from, to] = palettes[index % palettes.length];
  const shape = index % 4;
  const art = shape === 0 ? '<circle cx="150" cy="86" r="46" fill="#ffffff" fill-opacity=".22"/><circle cx="150" cy="86" r="26" fill="#ffffff" fill-opacity=".3"/>'
    : shape === 1 ? '<path d="M0 190 Q60 120 120 170 T240 150 V300 H0Z" fill="#ffffff" fill-opacity=".18"/><path d="M0 220 Q70 170 130 205 T240 190 V300 H0Z" fill="#000000" fill-opacity=".16"/>'
      : shape === 2 ? '<rect x="28" y="34" width="184" height="6" fill="#ffffff" fill-opacity=".55"/><rect x="28" y="48" width="120" height="6" fill="#ffffff" fill-opacity=".35"/><circle cx="178" cy="132" r="22" fill="#ffffff" fill-opacity=".25"/>'
        : '<polygon points="120,40 190,150 50,150" fill="#ffffff" fill-opacity=".2"/><polygon points="120,70 168,150 72,150" fill="#ffffff" fill-opacity=".18"/>';
  const lines = wrap(name, 15).slice(0, 4).map((line, row) =>
    `<text x="120" y="${176 + row * 24}" text-anchor="middle" font-family="Georgia, serif" font-size="20" font-weight="700" fill="#fff">${escapeXml(line)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="240" height="360" fill="url(#g)"/>${art}${lines}<text x="120" y="338" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" letter-spacing="1.5" fill="#fff" fill-opacity=".85">${escapeXml(author.toUpperCase())}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const labels: KitLabel[] = [
  ...['Fiction', 'Mystery', 'Historical', 'Memoir', 'Romance', 'Science fiction', 'Nature']
    .map((name, index) => ({ id: `g${index + 1}`, category: 'genre' as const, name, revision: 1 })),
  ...['Cosy', 'Page-turner', 'Thought-provoking', 'Uplifting', 'Atmospheric']
    .map((name, index) => ({ id: `v${index + 1}`, category: 'vibe' as const, name, revision: 1 })),
];
const labelId = (name: string) => labels.find((label) => label.name === name)!.id;

const titleRows: [string, string, string, string[], number, string][] = [
  ['The Salt Road Home', 'Imogen Hale', 'Fiction', ['Uplifting', 'Atmospheric'], 312, 'A long walk along a forgotten coastal road becomes a family’s way of finding each other again.'],
  ['A Quiet Orchard', 'Tomas Reyes', 'Fiction', ['Cosy'], 268, 'When an old orchard is put up for sale, a small town decides to save it one harvest at a time.'],
  ['Midnight at Marrow Pier', 'Dana Okafor', 'Mystery', ['Page-turner'], 344, 'A lighthouse keeper’s ledger holds the key to a disappearance nobody has talked about for thirty years.'],
  ['The Cartographer’s Daughter', 'Lena Voss', 'Historical', ['Atmospheric'], 402, 'Maps, secrets and a daring journey across a divided continent.'],
  ['Paper Lanterns, Open Skies', 'Hiro Tanaka', 'Fiction', ['Thought-provoking'], 296, 'Three generations meet at a summer festival and quietly rewrite their family’s story.'],
  ['What the River Remembers', 'Alma Fairweather', 'Historical', ['Thought-provoking'], 378, 'A flood reveals a letter that changes how a valley understands its own history.'],
  ['The Last Bookshop on Alder Lane', 'Ruth Calloway', 'Fiction', ['Cosy', 'Uplifting'], 284, 'A struggling bookshop and its regulars prove that the best stories are shared.'],
  ['Copper Hill Confessions', 'Marcus Bell', 'Mystery', ['Page-turner'], 356, 'Every resident of a mining town has something to hide, and one of them is lying loudest.'],
  ['Winter Orchard Letters', 'Sofia Lindqvist', 'Romance', ['Cosy'], 252, 'Two strangers exchange letters through a long winter and slowly discover each other.'],
  ['A Field Guide to Small Joys', 'Naomi Archer', 'Memoir', ['Uplifting'], 224, 'Short, funny and warm reflections on noticing the good things in an ordinary year.'],
  ['The Glass Season', 'Elias Rowan', 'Science fiction', ['Thought-provoking'], 330, 'On a world where seasons are rationed, one family questions who decides when winter ends.'],
  ['Beneath the Tide Line', 'Marisol Vega', 'Mystery', ['Atmospheric'], 318, 'A marine biologist finds more than coral on a night dive off a quiet island.'],
  ['Heirloom', 'Patrick O’Dwyer', 'Historical', ['Page-turner'], 390, 'A single brooch links five women across two centuries and one very stubborn secret.'],
  ['The Understudy’s Secret', 'Camille Durand', 'Fiction', ['Page-turner'], 301, 'Opening night approaches and the understudy knows something the whole theatre is afraid of.'],
  ['Seven Summers at Wattle Creek', 'Georgia Pell', 'Fiction', ['Uplifting'], 276, 'Seven summers on a country farm, told through the people who kept coming back.'],
  ['Starlight Over Ferndale', 'Oliver Brandt', 'Romance', ['Cosy'], 240, 'A new observatory brings a stargazer and a sceptical local councillor into the same room.'],
  ['The Weight of Quiet', 'Anika Rao', 'Fiction', ['Thought-provoking'], 288, 'A quiet novel about what is said, and not said, at a family’s long kitchen table.'],
  ['Salt and Honey', 'Yusuf Karim', 'Memoir', ['Uplifting'], 232, 'Recipes, migration and the kitchen that connected two homes.'],
  ['The Lighthouse Keeper’s Almanac', 'Beatrice Wren', 'Nature', ['Atmospheric'], 262, 'A year of tides, birds and weather observed from a remote lighthouse.'],
  ['Orbit of Small Things', 'Jonah Pryce', 'Science fiction', ['Page-turner'], 336, 'A repair technician on a long-haul station discovers a signal no one is meant to hear.'],
  ['The Clockwork Orchard', 'Isla Mackenzie', 'Fiction', ['Atmospheric'], 310, 'In an orchard where time runs differently, one family guards a very unusual harvest.'],
  ['A House Called Kindness', 'Daniel Osei', 'Fiction', ['Uplifting'], 272, 'A neighbourhood rallies around a house that has quietly helped everyone on the street.'],
  ['Echoes of Harrow Hall', 'Vivian Lowe', 'Mystery', ['Atmospheric'], 364, 'A restoration team uncovers whispers in the walls of an old estate.'],
  ['The Slow Garden', 'Tessa Moreau', 'Nature', ['Cosy'], 214, 'A gentle guide to gardens that reward patience, and gardeners who learn to wait.'],
];

const titles: (Title & { revision: number })[] = titleRows.map(([name, author, genre, vibes, pages, synopsis], index) => ({
  id: `t${index + 1}`, name, author, isbn: `97800001${String(index + 1).padStart(5, '0')}`, pages, genres: genre,
  labelIds: [labelId(genre), ...vibes.map(labelId)], notes: '', largePrint: index % 5 === 0, audio: index % 3 === 0,
  coverUrl: cover(index, name, author), publisher: 'Fictional House Press', synopsis: `<p>${synopsis}</p>`,
  datePublished: `${2018 + (index % 8)}`, binding: 'Paperback', language: 'English', revision: 1,
}));

const library = { name: 'Harbour Library', branches: ['Central', 'West', 'Riverside'], loanDays: 42, bufferDays: 3, revision: 1 };

const kits: (Kit & { revision: number })[] = titles.flatMap((title, index) => {
  const make = (branch: string, copy: number): Kit & { revision: number } => ({
    id: `k${index + 1}-${copy}`, titleId: title.id, barcode: `HBR-${String(index + 1).padStart(3, '0')}${copy === 1 ? 'A' : 'B'}`, branch,
    copies: 8 + ((index + copy) % 5), extras: copy === 1 ? 'Discussion guide' : 'Discussion guide, tote bag', components: ['Discussion guide', 'Tote bag'],
    status: 'available', labelIds: title.labelIds, revision: 1,
  });
  return [make(library.branches[index % 3], 1), make(library.branches[(index + 1) % 3], 2)];
});

const clubRows: [string, string, 1 | 2, 0 | 1 | 2 | 3 | 4 | 5 | 6, 1 | 2 | 3 | 4 | -1, number, 'pickup' | 'delivery', number][] = [
  ['Harbour Readers', 'Central', 1, 1, 1, 12, 'pickup', -2],
  ['Westside Page Turners', 'West', 1, 3, 2, 10, 'pickup', 0],
  ['Riverside Reading Circle', 'Riverside', 1, 4, 3, 14, 'pickup', -3],
  ['Lantern Lane Lit Club', 'Central', 1, 2, 2, 9, 'delivery', 0],
  ['Sunday Chapter', 'West', 1, 0, 3, 11, 'pickup', -1],
  ['Mystery Mondays', 'Central', 1, 1, 3, 8, 'pickup', 0],
  ['Tide and Tales', 'Riverside', 1, 5, 1, 10, 'delivery', -2],
  ['Garden Gate Readers', 'West', 1, 4, 4, 13, 'pickup', -4],
  ['Evening Chapter', 'Central', 1, 3, -1, 12, 'pickup', 0],
  ['Wattle Street Readers', 'Riverside', 1, 2, 4, 9, 'delivery', -2],
];

const firstNames = ['Nora', 'Priya', 'Tom', 'Marcus', 'Elena', 'Sam', 'Hannah', 'Luca', 'Maya', 'Owen', 'Ruth', 'Ivan', 'Chloe', 'Dev', 'Freya', 'Jonas', 'Leila', 'Ben', 'Aisha', 'Cal', 'Rosa', 'Theo', 'Mei', 'Hugo', 'Zara', 'Neil', 'Ada', 'Finn', 'Sana', 'Rhys', 'Iris', 'Kofi', 'Tilly', 'Omar', 'Greta', 'Joel', 'Anya', 'Seth', 'Wren', 'Pablo'];
const lastNames = ['Whitfield', 'Nair', 'Alvarez', 'Okoye', 'Larsen', 'Hughes', 'Becker', 'Moretti', 'Singh', 'Kerr', 'Dunn', 'Petrov', 'Ng', 'Rao', 'Bell', 'Voss', 'Haddad', 'Gray', 'Khan', 'Lowe'];

export const admin: Person = { id: 'admin', name: 'Alex Morgan', role: 'admin', revision: 1, firebaseManaged: true };

export type Built = { shared: SharedData; members: Person[]; clubs: SharedClub[]; cycle: Cycle; problems: string[] };

export function build(): Built {
  const rng = random(20270101);
  const clubs: Club[] = clubRows.map(([name, branch, cadence, weekday, occurrence, size, pickup, offset], index) => ({
    id: `c${index + 1}`, name, branch, leaderId: `m${index + 1}-1`, size, cadence, meetingWeekday: weekday, meetingOccurrence: occurrence,
    pickupOffsetDays: offset, skipMonths: 0, pickup, address: pickup === 'delivery' ? 'Fictional community centre' : '', history: [], revision: 1, membershipRevision: 1,
  }));
  const members: Person[] = [];
  const memberships: Membership[] = [];
  clubs.forEach((club, clubIndex) => {
    for (let slot = 1; slot <= 4; slot++) {
      const id = `m${clubIndex + 1}-${slot}`;
      const index = clubIndex * 4 + slot - 1;
      members.push({ id, name: `${firstNames[index % firstNames.length]} ${lastNames[(index * 7) % lastNames.length]}`, role: 'member', revision: 1 });
      memberships.push({ personId: id, clubId: club.id, leader: slot === 1 });
    }
  });
  const staff: Person = { id: 'staff', name: 'Jordan Reed', role: 'staff', revision: 1 };

  const cycle: Cycle = { id: 'cycle-2027', name: '2027 reading cycle', deadline: '2026-11-15', startsOn: '2027-01-01', endsOn: '2027-12-31', status: 'drafted', finalized: {}, revision: 1, slots: [] };
  const slots: Slot[] = clubs.flatMap((club) => cadenceMonths(cycle, club).map((month) => ({
    id: `s-${club.id}-${month}`, clubId: club.id, month, meeting: slotMeetingDate(cycle, club, month),
  })));
  cycle.slots = slots;

  // Each club prefers a different slice of the catalogue, with a few widely popular titles.
  const popular = [0, 6, 14, 21, 9, 1, 12, 2];
  const ballots: Ballot[] = [];
  clubs.forEach((club, clubIndex) => {
    const pool = titles.map((_, index) => index)
      .sort((a, b) => (popular.includes(a) ? 0 : 1) - (popular.includes(b) ? 0 : 1) + (rng() - 0.5) * 1.6)
      .slice(0, 17);
    members.filter((member) => member.id.startsWith(`m${clubIndex + 1}-`)).forEach((member, memberIndex) => {
      const ranking = pool.slice().sort(() => (rng() - 0.5) * (memberIndex === 0 ? 0.2 : 1.4)).slice(0, 13).map((index) => titles[index].id);
      const marks = Object.fromEntries(ranking.map((id) => [id, 'selected' as const]));
      ballots.push({ cycleId: cycle.id, clubId: club.id, personId: member.id, marks, ranking, revision: 1 });
    });
  });

  const data: Data = {
    version: 1, library, people: [admin, staff, ...members], memberships, titles, kits, kitLabels: labels, clubs, cycles: [cycle], ballots, assignments: [], events: [], selectedPersonId: admin.id,
  };
  clubs.forEach((club) => { cycle.finalized[club.id] = rankings(data, cycle, club.id); });
  const result = draft(data, cycle);
  data.assignments = result.assignments;

  const now = Date.now();
  const when = (days: number) => new Date(now - days * 86400000).toISOString();
  // Every kit ends the history back on the shelf, so no scheduled kit is shown as out on loan.
  const events: Event[] = [
    { id: 'e1', kitId: 'k1-1', action: 'picked up', at: when(14), notes: 'Collected by Harbour Readers.' },
    { id: 'e2', kitId: 'k1-1', action: 'returned', at: when(7), notes: 'Returned at Central.' },
    { id: 'e3', kitId: 'k1-1', action: 'inspected', at: when(6), notes: 'All components present.', returnedCopies: 9, missingComponents: [] },
    { id: 'e4', kitId: 'k7-1', action: 'delivered', at: when(12), notes: 'Delivered to Lantern Lane Lit Club.' },
    { id: 'e5', kitId: 'k7-1', action: 'returned', at: when(4), notes: 'Returned at Central.' },
    { id: 'e6', kitId: 'k7-1', action: 'inspected', at: when(3), notes: 'All components present.', returnedCopies: 10, missingComponents: [] },
  ];
  data.events = events;

  const shared: SharedData = {
    people: data.people, memberships, membershipRevisions: clubs.map((club) => ({ clubId: club.id, revision: 1 })),
    cycles: [cycle], ballots, assignments: data.assignments, library, events,
    history: clubs.map((club) => ({ clubId: club.id, titles: [] })), titles, kits,
    kitLabels: labels, clubs: clubs.map(({ leaderId: _leader, history: _history, membershipRevision: _revision, ...club }) => club),
    links: [] as ClubKit[],
  };
  return { shared, members, clubs: shared.clubs, cycle, problems: result.problems };
}

// A member's own view: their ballots and clubs only, as the server scopes it.
export function viewFor(built: Built, personId: string): SharedData {
  const { shared } = built;
  const person = shared.people.find((item) => item.id === personId);
  if (!person) throw new Error('Unknown person.');
  if (person.role !== 'member') return { ...shared, people: [person] };
  const clubIds = new Set(shared.memberships.filter((item) => item.personId === personId).map((item) => item.clubId));
  return {
    ...shared, people: [person],
    memberships: shared.memberships.filter((item) => item.personId === personId),
    ballots: shared.ballots.filter((item) => item.personId === personId),
    clubs: shared.clubs.filter((club) => clubIds.has(club.id)),
    assignments: shared.assignments.filter((item) => clubIds.has(item.clubId)),
    cycles: shared.cycles.map((item) => ({ ...item, slots: item.slots.filter((slot) => clubIds.has(slot.clubId)) })),
    events: [], history: shared.history.filter((item) => clubIds.has(item.clubId)),
  };
}

export function clubSchedule(built: Built, clubId: string) {
  const { shared } = built;
  const club = shared.clubs.find((item) => item.id === clubId);
  if (!club) return null;
  const assignments = shared.assignments.filter((item) => item.clubId === clubId);
  const kitIds = new Set(assignments.map((item) => item.kitId));
  const kitsUsed = shared.kits.filter((kit) => kitIds.has(kit.id));
  const titleIds = new Set(kitsUsed.map((kit) => kit.titleId));
  return {
    club, assignments, kits: kitsUsed, titles: shared.titles.filter((title) => titleIds.has(title.id)), kitLabels: shared.kitLabels,
    cycles: shared.cycles.filter((item) => item.status !== 'collecting').map((item) => ({ ...item, slots: item.slots.filter((slot) => slot.clubId === clubId) })),
  };
}
