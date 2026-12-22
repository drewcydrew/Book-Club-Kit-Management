// Demonstration data for the About page screenshots. Book titles, authors and covers are real catalogue records chosen by
// snapshot.ts; the library, clubs, people and ballots are entirely fictional, so no real club or member appears here.
import fs from 'node:fs';
import path from 'node:path';
import { cadenceMonths, slotMeetingDate } from '../../src/domain/cadence';
import { addDays, daysBetween, today } from '../../src/domain/dates';
import { assignmentIssues, draft, rankings } from '../../src/domain/logic';
import type { Assignment, Ballot, Club, Cycle, Data, Event, Kit, KitLabel, Membership, Person, Slot, Title } from '../../src/domain/model';
import type { ClubKit, SharedClub, SharedData } from '../../src/state/api';
import type { SnapshotTitle } from './snapshot';
import { demoSynopses } from './synopses';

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

export const snapshot: SnapshotTitle[] = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'titles.json'), 'utf8'));

// Only genres are labelled: catalogue vibes would have to be invented for real books.
const genreNames = [...new Set(snapshot.map((item) => item.genre))].sort();
const labels: KitLabel[] = genreNames.map((name, index) => ({ id: `g${index + 1}`, category: 'genre' as const, name, revision: 1 }));
const labelId = (name: string) => labels.find((label) => label.name === name)!.id;

// Covers are served by the capture harness from a local cache, so the browser never contacts a third party.
const titles: (Title & { revision: number })[] = snapshot.map((item, index) => ({
  id: `t${index + 1}`, name: item.name, author: item.author, isbn: item.isbn, pages: item.pages, genres: item.genre,
  labelIds: [labelId(item.genre)], notes: '', largePrint: item.largePrint, audio: item.audio,
  coverUrl: `/covers/${item.isbn}.jpg`, publisher: item.publisher, datePublished: item.datePublished, binding: 'Paperback', language: 'English', revision: 1,
  synopsis: item.synopsis ?? demoSynopses[item.isbn] ?? null,
}));

// Fictional discussion notes, written for the demonstration library. They are general prompts that suit any novel or
// memoir, so nothing is claimed about a real book. Each title gets three, chosen by its position.
const discussionPrompts = [
  'Which character changed the most over the story, and what drove that change?',
  'Was there a moment that shifted how you felt about the narrator?',
  'How did the setting shape the choices people made?',
  'Which scene would you most like to talk through as a group?',
  'Did the ending feel earned? What would you have changed?',
  'What did the title come to mean for you by the last page?',
  'Which relationship in the book felt the most true to life?',
];
export function discussionNotesFor(titleId: string): string | null {
  const index = titles.findIndex((title) => title.id === titleId);
  if (index < 0) return null;
  return [0, 1, 2].map((step) => `• ${discussionPrompts[(index * 3 + step) % discussionPrompts.length]}`).join('\n');
}

const library = { name: 'Harbour Library', branches: ['Central', 'West', 'Riverside'], loanDays: 42, bufferDays: 7, revision: 1 };

// Like the real catalogue, a kit holds ten copies. Titles several clubs chose get a second kit so a year of meetings has capacity.
const kits: (Kit & { revision: number })[] = titles.flatMap((title, index) => {
  const make = (branch: string, copy: number): Kit & { revision: number } => ({
    id: `k${index + 1}-${copy}`, titleId: title.id, barcode: `HBR-${String(index + 1).padStart(3, '0')}${copy === 1 ? 'A' : 'B'}`, branch,
    copies: 10, extras: '', components: [], status: 'available', labelIds: title.labelIds, revision: 1,
  });
  return snapshot[index].popularity >= 5
    ? [make(library.branches[index % 3], 1), make(library.branches[(index + 1) % 3], 2)]
    : [make(library.branches[index % 3], 1)];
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

export function build(active = false): Built {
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

  const cycle: Cycle = { id: 'cycle-2027', name: '2027 reading plan', deadline: addDays(today(), 21), startsOn: '2027-01-01', endsOn: '2027-12-31',
    active, votingOpen: true, wasActive: active, finalized: {}, revision: 1, slots: [] };
  const slots: Slot[] = clubs.flatMap((club) => cadenceMonths(cycle, club).map((month) => ({
    id: `s-${club.id}-${month}`, clubId: club.id, month, meeting: slotMeetingDate(cycle, club, month),
  })));
  cycle.slots = slots;

  // Each fictional club ranks its own slice of the catalogue, leaning toward the titles the real catalogue's clubs chose most.
  const ballots: Ballot[] = [];
  clubs.forEach((club, clubIndex) => {
    const pool = titles.map((_, index) => index)
      .sort((a, b) => (snapshot[b].popularity - snapshot[a].popularity) * 0.35 + (rng() - 0.5) * 3.2)
      .slice(0, 22);
    members.filter((member) => member.id.startsWith(`m${clubIndex + 1}-`)).forEach((member, memberIndex) => {
      const ranking = pool.slice().sort(() => (rng() - 0.5) * (memberIndex === 0 ? 0.2 : 1.4)).slice(0, 14).map((index) => titles[index].id);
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
    { id: 'e3', kitId: 'k1-1', action: 'inspected', at: when(6), notes: 'All components present.', returnedCopies: 10, missingComponents: [] },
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

// The kit with a modest number of loans reads best on the calendar, and is named in the screenshot's scroll target.
export function featuredKit(built: Built): { barcode: string; title: string } {
  const loans = new Map<string, number>();
  built.shared.assignments.forEach((assignment) => loans.set(assignment.kitId, (loans.get(assignment.kitId) ?? 0) + 1));
  const pick = [...loans].filter(([, count]) => count === 3).map(([kitId]) => kitId)[0] ?? [...loans.keys()][0];
  const kit = built.shared.kits.find((item) => item.id === pick)!;
  return { barcode: kit.barcode, title: built.shared.titles.find((title) => title.id === kit.titleId)!.name };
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
    cycles: shared.cycles.filter((item) => item.active).map((item) => ({ ...item, slots: item.slots.filter((slot) => slot.clubId === clubId) })),
  };
}

// The club-schedule share video shows one club's full-year overview, so it uses the published fixture schedule for club c1.
export function buildClubShareShowcase(): { built: Built; clubId: string } {
  return { built: build(true), clubId: 'c1' };
}

// The preference video follows one fictional Harbour Readers member adding a title to their ranking, then staff compare every club.
export function buildPreferenceDemoShowcase(built: Built = build()): { built: Built; memberId: string; clubId: string } {
  const memberId = 'm1-2';
  const ballot = built.shared.ballots.find((item) => item.personId === memberId && item.clubId === 'c1');
  if (!ballot) throw new Error('The demo member has no ballot.');
  if (ballot.ranking.length >= built.shared.titles.length) throw new Error('The demo member has no title left to add.');
  return { built, memberId, clubId: 'c1' };
}

// The app's own view of the shared data, so flagged assignments here match what the schedule screen shows.
export function toData(shared: SharedData): Data {
  return {
    version: 1, library: shared.library, people: shared.people, memberships: shared.memberships, titles: shared.titles, kits: shared.kits,
    kitLabels: shared.kitLabels, clubs: shared.clubs.map((club) => ({ ...club, leaderId: '', history: [], membershipRevision: 1 })),
    cycles: shared.cycles, ballots: shared.ballots, assignments: shared.assignments, events: shared.events, selectedPersonId: 'admin',
  };
}

export function flaggedAssignments(shared: SharedData): Assignment[] {
  const data = toData(shared);
  return shared.assignments.filter((assignment) => assignmentIssues(data, assignment, shared.assignments.filter((other) => other.id !== assignment.id)).length > 0);
}

export type Showcase = {
  title: string; clubCount: number; clubs: string[];
  // The two clubs whose loans of the same kit collide, in date order, and the days between the return and the next pickup.
  clash: { returning: string; collecting: string; gapDays: number };
};

// A published schedule with one realistic turnaround clash on a title several clubs read, for the highlight video.
// One club's meeting is moved onto the kit another club has just returned, so its pickup follows that return too closely.
export function buildHighlightShowcase(): { built: Built; showcase: Showcase } {
  const built = build(true);
  const { shared } = built;
  const clubName = (clubId: string) => shared.clubs.find((club) => club.id === clubId)!.name;
  const titleOf = (kitId: string) => shared.kits.find((kit) => kit.id === kitId)!.titleId;
  const byTitle = new Map<string, Assignment[]>();
  shared.assignments.forEach((assignment) => {
    const list = byTitle.get(titleOf(assignment.kitId)) ?? [];
    list.push(assignment);
    byTitle.set(titleOf(assignment.kitId), list);
  });
  const order = [...shared.clubs].sort((a, b) => a.name.localeCompare(b.name)).map((club) => club.id);
  type Candidate = { first: Assignment; second: Assignment; titleId: string; clubCount: number; rank: number };
  const candidates: Candidate[] = [];
  for (const [titleId, list] of byTitle) {
    const clubCount = new Set(list.map((assignment) => assignment.clubId)).size;
    if (clubCount < 3 || clubCount > 5) continue;
    for (const first of list) for (const second of list) {
      const gap = daysBetween(first.due, second.ready);
      // A gap inside the 7-day cleaning buffer is flagged as "only N days before"; 0 means the same day.
      if (first.clubId === second.clubId || gap < 0 || gap > 7) continue;
      // Prefer four clubs, and clashes among the clubs listed first, so the flagged cover is on screen when the video opens.
      const position = Math.min(order.indexOf(first.clubId), order.indexOf(second.clubId));
      candidates.push({ first, second, titleId, clubCount, rank: Math.abs(clubCount - 4) * 100 + position * 10 + Math.abs(gap - 5) });
    }
  }
  candidates.sort((a, b) => a.rank - b.rank);
  for (const { first, second, titleId, clubCount } of candidates) {
    const original = second.kitId;
    second.kitId = first.kitId;
    const flagged = flaggedAssignments(shared).map((assignment) => assignment.id).sort();
    if (flagged.length === 2 && flagged.includes(first.id) && flagged.includes(second.id)) {
      return {
        built,
        showcase: {
          title: shared.titles.find((title) => title.id === titleId)!.name, clubCount,
          clubs: [...new Set(byTitle.get(titleId)!.map((assignment) => clubName(assignment.clubId)))].sort(),
          clash: { returning: clubName(first.clubId), collecting: clubName(second.clubId), gapDays: daysBetween(first.due, second.ready) },
        },
      };
    }
    second.kitId = original;
  }
  throw new Error('No title allows a single clean turnaround clash; adjust the fixtures.');
}

// For the marketing film: the demo member has ranked only two titles, so adding more and reordering them is easy to follow.
export function buildGatherShowcase(): Built {
  const { built, memberId, clubId } = buildPreferenceDemoShowcase(build(true));
  const ballot = built.shared.ballots.find((item) => item.personId === memberId && item.clubId === clubId)!;
  ballot.ranking = ballot.ranking.slice(0, 2);
  ballot.marks = Object.fromEntries(ballot.ranking.map((id) => [id, 'selected' as const]));
  return built;
}

// For the marketing film: a clean schedule in which one meeting could be given a title whose nearest kit would clash,
// while another copy is free. `club` and `from` name the meeting to edit, and `title` is the book to give it.
export function buildAdjustShowcase(): { built: Built; club: string; from: string; title: string } {
  const { built, showcase } = buildHighlightShowcase();
  const { shared } = built;
  const titleOf = (kitId: string) => shared.kits.find((kit) => kit.id === kitId)!.titleId;
  const club = shared.clubs.find((item) => item.name === showcase.clash.collecting)!;
  const meeting = flaggedAssignments(shared).find((item) => item.clubId === club.id)!;
  const read = new Set(shared.assignments.filter((item) => item.clubId === club.id).map((item) => titleOf(item.kitId)));
  for (const kit of shared.kits) {
    if (read.has(kit.titleId)) continue;
    const original = meeting.kitId;
    meeting.kitId = kit.id;
    if (flaggedAssignments(shared).length === 0) return { built, club: club.name, from: shared.titles.find((title) => title.id === kit.titleId)!.name, title: showcase.title };
    meeting.kitId = original;
  }
  throw new Error('No other title fits that meeting without a clash; adjust the fixtures.');
}

// The active plan before anything is scheduled: clubs have ranked their titles and every meeting still needs a book.
export function buildUnscheduledShowcase(): Built {
  const built = build(true);
  built.shared.assignments = [];
  return built;
}

// A working day at the desk: kits for the first meetings are already out, one has just come back, and one is set aside.
export function buildCirculationShowcase(): Built {
  const built = build(true);
  const { shared } = built;
  const first = [...shared.assignments].sort((a, b) => a.ready.localeCompare(b.ready) || a.id.localeCompare(b.id)).filter((item) => item.ready <= today());
  shared.kits = shared.kits.map((kit) => {
    const loan = first.find((item) => item.kitId === kit.id);
    return loan ? { ...kit, status: 'out' as const, loan: { clubId: loan.clubId, ready: loan.ready, due: loan.due, assignmentId: loan.id } } : kit;
  });
  const idle = shared.kits.filter((kit) => kit.status === 'available');
  const change = (id: string, status: Kit['status']) => { shared.kits = shared.kits.map((kit) => (kit.id === id ? { ...kit, status } : kit)); };
  change(idle[3].id, 'inspection');
  change(idle[9].id, 'reserved');
  return built;
}
