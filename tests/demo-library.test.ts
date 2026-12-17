import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { addDays, daysBetween } from '../src/domain/dates';
import { assignmentIssues, blockedByLoan, draft, longLoanIssue, meetingFor, previousMeetingFor, rankings, windowFor } from '../src/domain/logic';
import { demoMembers } from '../src/domain/demo-members';
import type { Data, Kit, KitLoan, MeetingOccurrence, MeetingWeekday } from '../src/domain/model';
import { starterTitles } from '../src/domain/starter-titles';

type Row = Record<string, any>;
const { formatSynopsis } = createRequire(__filename)('../server/src/synopsis.js') as { formatSynopsis: (value: string, max: number) => string | null };
const { demoLibrary } = createRequire(__filename)('../server/src/demo-library.js') as { demoLibrary: (today: string) => [string, Row[]][] };

// The demo as the app would load it.
function load(today: string): Data {
  const rows = Object.fromEntries(demoLibrary(today));
  const [library] = rows.lending_settings;
  const loans = new Map<string, KitLoan>(rows.kit_loans.map((row) => [row.kit_id, { clubId: row.club_id, ready: row.ready, due: row.due, assignmentId: row.assignment_id }]));
  return {
    version: 1, selectedPersonId: '', kitLabels: [],
    library: { name: library.name, branches: library.branches, loanDays: library.loan_days, bufferDays: library.buffer_days, revision: 1 },
    people: rows.people.map((row) => ({ id: row.id, name: row.name, role: row.role, revision: 1 })),
    memberships: rows.memberships.map((row) => ({ clubId: row.club_id, personId: row.person_id, leader: row.leader })),
    titles: rows.titles.map((row) => ({ id: row.id, name: row.name, author: row.author, isbn: row.isbn, pages: row.pages, genres: row.genres, labelIds: [], notes: '', largePrint: false, audio: false, coverUrl: row.cover_url })),
    kits: rows.kits.map((row): Kit => ({ id: row.id, titleId: row.title_id, barcode: '', branch: row.branch, copies: row.copies, extras: row.extras, components: [], status: row.status, labelIds: [], loan: loans.get(row.id) ?? null })),
    clubs: rows.clubs.map((row) => ({
      id: row.id, name: row.name, branch: row.branch, leaderId: '', size: row.size, cadence: row.cadence, meetingWeekday: row.meeting_weekday as MeetingWeekday,
      meetingOccurrence: row.meeting_occurrence as MeetingOccurrence, pickupOffsetDays: row.pickup_offset_days, skipMonths: row.skip_months, pickup: row.pickup, address: row.address,
      history: rows.club_history.filter((item) => item.club_id === row.id).map((item) => item.title_id), revision: 1, membershipRevision: 1,
    })),
    cycles: rows.cycles.map((row) => ({
      id: row.id, name: row.name, deadline: row.deadline, startsOn: row.starts_on, endsOn: row.ends_on, active: row.is_active, votingOpen: row.voting_open, wasActive: row.is_active, finalized: {}, revision: 1,
      slots: rows.meeting_slots.filter((slot) => slot.cycle_id === row.id).map((slot) => ({ id: slot.id, clubId: slot.club_id, month: slot.month, meeting: slot.meeting })),
    })),
    ballots: rows.ballots.map((row) => {
      const marks = rows.ballot_marks.filter((mark) => mark.cycle_id === row.cycle_id && mark.club_id === row.club_id && mark.person_id === row.person_id).sort((a, b) => a.rank - b.rank);
      return { cycleId: row.cycle_id, clubId: row.club_id, personId: row.person_id, marks: Object.fromEntries(marks.map((mark) => [mark.title_id, mark.mark])), ranking: marks.map((mark) => mark.title_id), revision: 1 };
    }),
    assignments: rows.schedule_assignments.map((row) => ({ id: row.id, cycleId: row.cycle_id, slotId: row.slot_id, clubId: row.club_id, kitId: row.kit_id, ready: row.ready, meeting: row.meeting, due: row.due, locked: row.locked })),
    events: rows.circulation_events.map((row) => ({ id: row.id, kitId: row.kit_id, action: row.action, at: row.at, notes: row.notes })),
  };
}

// Every day for two years and a bit, including a leap February.
const days = Array.from({ length: 800 }, (_, index) => addDays('2026-12-01', index));

test('whatever day it is made, the demo has one clash to fix, one overdue kit and kits out on loan', () => {
  for (const today of days) {
    const data = load(today);
    const cycle = data.cycles.find((item) => item.active)!;
    assert.equal(data.assignments.length, cycle.slots.length, today);
    const flagged = data.assignments.map((assignment) => ({ assignment, issues: assignmentIssues(data, assignment, data.assignments) }))
      .map(({ assignment, issues }) => ({ assignment, kinds: issues.filter((issue) => issue.kind !== 'kitOnLoan').map((issue) => issue.kind) })).filter(({ kinds }) => kinds.length);
    assert.deepEqual(flagged.map(({ kinds }) => kinds), [['loanClash'], ['loanClash']], today);
    assert.ok(flagged.every(({ assignment }) => assignment.ready > today), today);
    // The club's own choice for that month is free, so changing the book is all it takes.
    const harbour = data.clubs.find((club) => club.name === 'Harbour Readers')!;
    const mistake = flagged.find(({ assignment }) => assignment.clubId === harbour.id)!.assignment;
    const used = new Set(data.assignments.filter((item) => item.clubId === harbour.id && item !== mistake).map((item) => data.kits.find((kit) => kit.id === item.kitId)!.titleId));
    const wanted = rankings(data, cycle, harbour.id).filter((titleId) => !used.has(titleId)).slice(0, 2).map((titleId) => data.kits.find((kit) => kit.titleId === titleId)!);
    assert.ok(wanted.some((kit) => {
      const fixed = data.assignments.map((item) => item === mistake ? { ...item, kitId: kit.id } : item);
      return fixed.every((item) => assignmentIssues(data, item, fixed).every((issue) => issue.kind === 'kitOnLoan'));
    }), today);

    for (const assignment of data.assignments) {
      const club = data.clubs.find((item) => item.id === assignment.clubId)!;
      const slot = cycle.slots.find((item) => item.id === assignment.slotId)!;
      const previous = previousMeetingFor(cycle, slot, club, () => undefined);
      assert.deepEqual({ ready: assignment.ready, meeting: assignment.meeting, due: assignment.due }, windowFor(data, club, meetingFor({ ...slot, meeting: null }, club), previous), today);
      assert.equal(longLoanIssue(data, assignment), null, today);
      // assignmentIssues uses the real date, so the demo's own date is checked here.
      const kit = data.kits.find((item) => item.id === assignment.kitId)!;
      if (kit.status === 'out') assert.equal(blockedByLoan(kit.loan, assignment, data.library.bufferDays, today), false, today);
    }
    const loans = data.kits.filter((kit) => kit.status === 'out').map((kit) => kit.loan!);
    assert.equal(loans.filter((loan) => loan.due! < today).length, 1, today);
    assert.ok(loans.length >= 5, today);
    const late = daysBetween(loans.find((loan) => loan.due! < today)!.due!, today);
    assert.ok(late > 0 && late < 21, `${today}: ${late} days late`);
    assert.equal(data.kits.filter((kit) => kit.status === 'inspection').length, 1, today);
    assert.ok(data.events.every((event) => event.at.slice(0, 10) <= today), today);
  }
});

test('the votes fill every meeting in the next plan', () => {
  for (const today of days.filter((_, index) => index % 40 === 0)) {
    const data = load(today);
    // Loans are all back long before the next plan, whatever the real date is.
    data.kits.forEach((kit) => { if (kit.status === 'out') { kit.status = 'available'; kit.loan = null; } });
    const cycle = data.cycles.find((item) => item.votingOpen)!;
    assert.equal(cycle.active, false);
    assert.ok(cycle.startsOn > addDays(today, 21) && cycle.deadline! < cycle.startsOn, today);
    const result = draft(data, cycle);
    assert.equal(result.assignments.filter((item) => item.cycleId === cycle.id).length, cycle.slots.length, `${today}: ${result.problems.join(' ')}`);
  }
});

test('the demo can be seen as any of its members', () => {
  const data = load('2026-12-17');
  const options = demoMembers(data);
  assert.equal(options.length, 20);
  assert.equal(options.filter((option) => option.detail.includes('leader')).length, 5);
  assert.deepEqual(options.slice(0, 1).map(({ label, detail }) => ({ label, detail })), [{ label: 'Leila Haddad', detail: 'Evening Chapter, leader' }]);
  // Someone's first vote can be tried too.
  assert.equal(options.filter((option) => option.detail.endsWith('hasn’t voted yet')).length, 2);
});

test('every demo book has a synopsis, saved as the API would save it', () => {
  for (const title of Object.fromEntries(demoLibrary('2026-12-17')).titles) {
    assert.ok(title.synopsis, title.name);
    assert.equal(formatSynopsis(title.synopsis, 4000), title.synopsis, title.name);
  }
});

test('every demo book is one of the starter books', () => {
  const data = load('2026-12-17');
  for (const { name, author, isbn, pages, genres, coverUrl } of data.titles) {
    assert.deepEqual({ name, author, isbn, pages, genres, coverUrl }, starterTitles.find((title) => title.isbn === isbn));
  }
});
