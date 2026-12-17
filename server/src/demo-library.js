const { randomUUID } = require('node:crypto');
const books = require('../data/demo-titles.json');

// The library anyone can explore, with or without an account: made-up clubs and people partway through a reading plan,
// with votes in for the next one. Only the books are real. Everything is dated from the day it is made.

const name = 'Harbour Library (demo)';
const branches = ['Central', 'West', 'Riverside'];
const loanDays = 42;
const bufferDays = 7;
// Name, branch, size, weekday (0 is Sunday), week of the month, pickup days after the previous meeting, and delivery address.
const clubRows = [
  ['Harbour Readers', 'Central', 10, 1, 1, -2, ''],
  ['Westside Page Turners', 'West', 9, 3, 2, 0, ''],
  ['Riverside Reading Circle', 'Riverside', 10, 4, 3, -3, ''],
  ['Lantern Lane Lit Club', 'Central', 8, 2, 4, 0, 'Lantern Lane community centre'],
  ['Evening Chapter', 'West', 10, 3, -1, -1, ''],
];
const people = [
  ['Nora Whitfield', 'Priya Nair', 'Tom Alvarez', 'Marcus Okoye'],
  ['Elena Larsen', 'Sam Hughes', 'Hannah Becker', 'Luca Moretti'],
  ['Maya Singh', 'Owen Kerr', 'Ruth Dunn', 'Ivan Petrov'],
  ['Chloe Ng', 'Dev Rao', 'Freya Bell', 'Jonas Voss'],
  ['Leila Haddad', 'Ben Gray', 'Aisha Khan', 'Cal Lowe'],
];
const monthsBefore = 3;
const currentMonths = 8;
const nextMonths = 6;
// Neighbouring clubs are this many books apart, so a kit has months between loans.
const bookStep = 3;
const clashMonth = monthsBefore + 3;

const day = 86400000;
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * day).toISOString().slice(0, 10);
function shiftMonth(month, by) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}
const lastDay = (month) => addDays(`${shiftMonth(month, 1)}-01`, -1);
const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
// The same dates the app works out in src/domain/meeting-rule.ts. tests/demo-library.test.ts checks they agree.
function meetingDate(month, club) {
  if (club.meeting_occurrence === -1) return addDays(lastDay(month), -((weekday(lastDay(month)) - club.meeting_weekday + 7) % 7));
  const first = `${month}-01`;
  return addDays(first, (club.meeting_weekday - weekday(first) + 7) % 7 + 7 * (club.meeting_occurrence - 1));
}
function loanDates(month, club, first) {
  const meeting = meetingDate(month, club);
  const previous = meetingDate(shiftMonth(month, -1), club);
  return { ready: first ? previous : addDays(previous, club.pickup_offset_days), meeting, due: addDays(meeting, 7) };
}

// A fixed sequence, so every demo has the same votes.
function sequence(seed) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}
// Keeps roughly the given order, so a club's members mostly agree.
const shuffle = (items, random) => items.map((item, index) => ({ item, place: index + random() * 5 }))
  .sort((a, b) => a.place - b.place).map(({ item }) => item);

// Every row of a demo made on `today` (YYYY-MM-DD), by table, in the order they can be inserted.
function demoLibrary(today) {
  const random = sequence(20270101);
  const thisMonth = today.slice(0, 7);
  const genres = [...new Set(books.map((book) => book.genres))].sort();
  const labels = genres.map((genre) => ({ id: randomUUID(), category: 'genre', name: genre }));
  const titles = books.map((book) => ({ id: randomUUID(), name: book.name, author: book.author, isbn: book.isbn, pages: book.pages, genres: book.genres, cover_url: book.coverUrl, synopsis: book.synopsis }));
  const kits = titles.map((title, index) => ({ id: randomUUID(), title_id: title.id, branch: branches[index % branches.length], copies: 10,
    extras: index % 4 === 0 ? 'Discussion guide' : '', status: 'available' }));
  const clubs = clubRows.map(([clubName, branch, size, meetingWeekday, occurrence, offset, address]) => ({ id: randomUUID(), name: clubName, branch, size,
    cadence: 1, meeting_weekday: meetingWeekday, meeting_occurrence: occurrence, pickup_offset_days: offset, skip_months: 0,
    pickup: address ? 'delivery' : 'pickup', address }));
  const members = people.map((names) => names.map((person) => ({ id: randomUUID(), name: person, role: 'member' })));

  const plan = (planName, first, months, flags) => ({ id: randomUUID(), name: planName, starts_on: `${first}-01`, ends_on: lastDay(shiftMonth(first, months - 1)),
    status: 'drafted', ...flags });
  const firstMonth = shiftMonth(thisMonth, -monthsBefore);
  const current = plan('Current reading plan', firstMonth, currentMonths, { deadline: addDays(`${firstMonth}-01`, -14), is_active: true, voting_open: false });
  const next = plan('Next reading plan', shiftMonth(firstMonth, currentMonths), nextMonths, { deadline: addDays(today, 21), is_active: false, voting_open: true });

  const slots = [];
  const assignments = [];
  clubs.forEach((club, clubIndex) => {
    for (let index = 0; index < currentMonths; index += 1) {
      const month = shiftMonth(firstMonth, index);
      const dates = loanDates(month, club, index === 0);
      const slot = { id: randomUUID(), cycle_id: current.id, club_id: club.id, month, meeting: dates.meeting };
      slots.push(slot);
      // The one thing to fix: the first club has been given the kit the second club needs that month.
      const clash = clubIndex === 0 && index === clashMonth;
      const book = (clash ? bookStep : clubIndex * bookStep) + index;
      assignments.push({ id: randomUUID(), cycle_id: current.id, slot_id: slot.id, club_id: club.id, kit_id: kits[book].id, ...dates, locked: false });
    }
    for (let index = 0; index < nextMonths; index += 1) {
      slots.push({ id: randomUUID(), cycle_id: next.id, club_id: club.id, month: shiftMonth(firstMonth, currentMonths + index), meeting: null });
    }
  });

  const ballots = [];
  const marks = [];
  const history = [];
  function vote(cycle, club, person, ranking) {
    const key = { cycle_id: cycle.id, club_id: club.id, person_id: person.id };
    ballots.push(key);
    ranking.forEach((book, index) => marks.push({ ...key, title_id: titles[book].id, mark: 'selected', rank: index + 1 }));
  }
  clubs.forEach((club, clubIndex) => {
    const planned = Array.from({ length: currentMonths }, (_, index) => clubIndex * bookStep + index);
    const reading = new Set([...planned, ...(clubIndex === 0 ? [bookStep + clashMonth] : [])]);
    const unread = books.map((_, index) => (index + clubIndex * 5) % books.length).filter((book) => !reading.has(book));
    const read = unread.splice(-2);
    history.push(...read.map((book) => ({ club_id: club.id, title_id: titles[book].id })));
    members[clubIndex].forEach((person, memberIndex) => {
      vote(current, club, person, shuffle([...planned, ...unread.slice(-3)], random));
      // Two members haven't voted yet.
      if (memberIndex < 3 || clubIndex % 2 === 0) vote(next, club, person, shuffle(unread.slice(0, 12), random));
    });
  });

  const events = [];
  const loans = [];
  const event = (kitId, action, date, notes, details = {}) => events.push({ id: randomUUID(), kit_id: kitId, action, at: `${date}T00:00:00Z`, notes, returned_copies: null, ...details });
  const kitOf = (assignment) => kits.find((kit) => kit.id === assignment.kit_id);
  // The club whose kit was due back most recently still has it.
  const overdue = assignments.filter((assignment) => assignment.due < today).sort((a, b) => b.due.localeCompare(a.due))[0];
  for (const assignment of assignments.filter((item) => item.ready <= today)) {
    const club = clubs.find((item) => item.id === assignment.club_id);
    event(assignment.kit_id, club.address ? 'delivered' : 'picked up', assignment.ready, club.name);
    if (assignment.due >= today || assignment === overdue) {
      kitOf(assignment).status = 'out';
      loans.push({ kit_id: assignment.kit_id, club_id: club.id, ready: assignment.ready, due: assignment.due, assignment_id: assignment.id });
    } else {
      event(assignment.kit_id, 'returned', addDays(assignment.due, -2), '');
      event(assignment.kit_id, 'inspected', addDays(assignment.due, -1), 'All copies present.', { returned_copies: 10 });
    }
  }
  // A kit no club is waiting for, back on the desk to be checked.
  const toInspect = kits[kits.length - 1];
  toInspect.status = 'inspection';
  event(toInspect.id, 'picked up', addDays(today, -30), '');
  event(toInspect.id, 'returned', addDays(today, -1), '');

  return [
    ['lending_settings', [{ name, branches, loan_days: loanDays, buffer_days: bufferDays }]],
    ['kit_labels', labels],
    ['titles', titles],
    ['title_label_assignments', titles.map((title) => ({ title_id: title.id, label_id: labels.find((label) => label.name === title.genres).id }))],
    ['kits', kits],
    ['kit_identifiers', kits.map((kit, index) => ({ kit_id: kit.id, identifier: `HBR-${String(index + 1).padStart(3, '0')}`, kind: 'kit' }))],
    ['clubs', clubs],
    ['people', members.flat()],
    ['membership_versions', clubs.map((club) => ({ club_id: club.id, revision: 1 }))],
    ['memberships', clubs.flatMap((club, clubIndex) => members[clubIndex].map((person, index) => ({ club_id: club.id, person_id: person.id, leader: index === 0 })))],
    ['club_history', history],
    ['cycles', [current, next]],
    ['meeting_slots', slots],
    ['ballots', ballots],
    ['ballot_marks', marks],
    ['schedule_assignments', assignments],
    ['circulation_events', events],
    ['kit_loans', loans],
  ];
}

// Call it inside the new library, in a transaction.
async function insertDemo(c, today) {
  for (const [table, rows] of demoLibrary(today)) {
    // Only the columns given, so the rest keep their defaults.
    const columns = Object.keys(rows[0]).join(',');
    await c.query(`INSERT INTO ${table}(${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::${table},$1::jsonb)`, [JSON.stringify(rows)]);
  }
}

module.exports = { demoLibrary, insertDemo, demoName: name };
