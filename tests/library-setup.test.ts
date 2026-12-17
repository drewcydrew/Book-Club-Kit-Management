import assert from 'node:assert/strict';
import test from 'node:test';
import { chosenBranch, clubDefaults, isBlankSetup, newSetup, opensVoting, readSetup, setupRequest, stepProblem, type SetupClub, type SetupDraft } from '../src/domain/library-setup';
import { starterTitles } from '../src/domain/starter-titles';

const day = '2026-12-17';
const club = (id: string, name: string, branch = 'Central'): SetupClub => ({ ...clubDefaults, id, name, size: '8', branch, meetingWeekday: 2, meetingOccurrence: 1 });
const filled = (): SetupDraft => ({
  ...newSetup(day, 'request-1'), name: ' Riverside ', branches: ['Central', ' North ', ''],
  books: [{ key: 'a', name: 'A book', author: 'Someone', isbn: '', copies: '12', branch: 'North' }], clubs: [club('c1', 'Readers'), club('c2', 'Writers', 'North')],
});

test('a new setup leaves time to vote before the first meeting', () => {
  const { plan } = newSetup(day, 'r');
  assert.equal(plan.startMonth, '2027-02');
  assert.equal(plan.endMonth, '2028-01');
  assert.ok(plan.deadline > day && plan.deadline < `${plan.startMonth}-01`);
});

test('only the library step is required', () => {
  const draft = newSetup(day, 'r');
  assert.match(stepProblem(draft, 0, day), /name/);
  const named = { ...draft, name: 'Riverside', branches: ['Central'] };
  for (const step of [0, 1, 2, 3, 4]) assert.equal(stepProblem(named, step, day), '');
  const request = setupRequest(named);
  assert.deepEqual([request.titles, request.clubs, request.plan], [[], [], null]);
});

test('each step explains what is wrong with it', () => {
  const draft = filled();
  assert.match(stepProblem({ ...draft, branches: ['North', 'north '] }, 0, day), /same name/);
  assert.match(stepProblem({ ...draft, books: [{ ...draft.books[0], copies: '0' }] }, 1, day), /A book/);
  assert.match(stepProblem({ ...draft, clubs: [club('c1', ' ')] }, 2, day), /name/);
  assert.match(stepProblem({ ...draft, clubs: [club('c1', 'Readers'), club('c2', 'readers')] }, 2, day), /same name/);
  assert.match(stepProblem({ ...draft, plan: { ...draft.plan, endMonth: '2027-01' } }, 3, day), /last month/);
  assert.match(stepProblem({ ...draft, plan: { ...draft.plan, deadline: '2026-12-16' } }, 3, day), /deadline/);
  assert.equal(stepProblem({ ...draft, plan: { ...draft.plan, deadline: '', openVoting: false } }, 3, day), '');
});

test('the request holds every meeting, and is the same each time it is sent', () => {
  const draft = filled();
  const request = setupRequest(draft);
  assert.equal(request.name, 'Riverside');
  assert.deepEqual(request.branches, ['Central', 'North']);
  assert.equal(request.titles[0].copies, 12);
  assert.equal(request.plan?.slots.length, 24);
  assert.equal(new Set(request.plan?.slots.map((slot) => slot.id)).size, 24);
  assert.deepEqual(setupRequest(draft), request);
});

test('voting only opens with a book and a club, and a renamed branch falls back to the first', () => {
  const draft = filled();
  assert.equal(opensVoting(draft), true);
  assert.equal(opensVoting({ ...draft, books: [] }), false);
  assert.equal(setupRequest({ ...draft, books: [] }).plan?.deadline, null);
  assert.equal(opensVoting({ ...draft, clubs: [] }), false);
  assert.equal(chosenBranch({ ...draft, branches: ['Main'] }, draft.clubs[1]), 'Main');
});

test('club rules, branches and lending times reach the request', () => {
  const draft = filled();
  const skipped = { ...draft.clubs[0], skipMonths: 1 << 11, pickupOffsetDays: 2, address: ' 1 High St ' };
  const request = setupRequest({ ...draft, loanDays: '42', bufferDays: '0', clubs: [skipped, { ...draft.clubs[1], cadence: 2 }] });
  assert.deepEqual([request.loanDays, request.bufferDays, request.titles[0].branch], [42, 0, 'North']);
  assert.deepEqual([request.clubs[0].skipMonths, request.clubs[0].pickupOffsetDays, request.clubs[0].address, request.clubs[1].cadence], [1 << 11, 2, '1 High St', 2]);
  const months = (clubId: string) => request.plan!.slots.filter((slot) => slot.clubId === clubId).map((slot) => slot.month);
  assert.equal(months('c1').length, 11);
  assert.ok(!months('c1').includes('2027-12'));
  assert.ok(months('c2').length < 12 && months('c2').length > 7);
  assert.match(stepProblem({ ...draft, loanDays: '0' }, 0, day), /loan length/);
  assert.match(stepProblem({ ...draft, bufferDays: '' }, 0, day), /between loans/);
});

test('a setup saved before club rules could be chosen still opens', () => {
  const draft = filled();
  const { loanDays: _loan, bufferDays: _buffer, ...old } = draft;
  const saved = { ...old, books: draft.books.map(({ branch: _branch, ...book }) => book),
    clubs: draft.clubs.map(({ id, name, size, branch, meetingWeekday, meetingOccurrence }) => ({ id, name, size, branch, meetingWeekday, meetingOccurrence })) };
  const restored = readSetup(JSON.stringify(saved));
  assert.deepEqual(restored, { ...draft, books: [{ ...draft.books[0], branch: '' }] });
  assert.equal(setupRequest(restored!).titles[0].branch, 'Central');
});

test('only an untouched setup counts as blank', () => {
  const blank = newSetup(day, 'r');
  assert.equal(isBlankSetup(blank), true);
  assert.equal(isBlankSetup({ ...blank, name: 'R' }), false);
  assert.equal(isBlankSetup({ ...blank, step: 1 }), false);
});

test('a saved setup is restored, and a damaged one is ignored', () => {
  const draft = filled();
  assert.deepEqual(readSetup(JSON.stringify(draft)), draft);
  for (const value of [null, '{', '[]', JSON.stringify({ ...draft, step: 9 }), JSON.stringify({ ...draft, clubs: [{ id: 'c' }] }), JSON.stringify({ ...draft, clubs: [{ ...draft.clubs[0], cadence: 3 }] }),
    JSON.stringify({ ...draft, books: 'x' }), JSON.stringify({ ...draft, plan: null })]) {
    assert.equal(readSetup(value), null);
  }
});

test('starter books are complete and listed once', () => {
  assert.equal(new Set(starterTitles.map((book) => book.isbn)).size, starterTitles.length);
  for (const book of starterTitles) {
    const sum = [...book.isbn].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
    assert.ok(/^97[89]\d{10}$/.test(book.isbn) && sum % 10 === 0, book.name);
    assert.ok(book.name && book.author && book.coverUrl.startsWith('https://'), book.name);
  }
});
