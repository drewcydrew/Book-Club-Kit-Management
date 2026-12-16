import assert from 'node:assert/strict';
import test from 'node:test';
import { clubBranch, newSetup, opensVoting, readSetup, setupRequest, stepProblem, type SetupClub, type SetupDraft } from '../src/domain/library-setup';
import { starterTitles } from '../src/domain/starter-titles';

const day = '2026-12-17';
const club = (id: string, name: string, branch = 'Central'): SetupClub => ({ id, name, size: '8', branch, meetingWeekday: 2, meetingOccurrence: 1 });
const filled = (): SetupDraft => ({
  ...newSetup(day, 'request-1'), name: ' Riverside ', branches: ['Central', ' North ', ''],
  books: [{ key: 'a', name: 'A book', author: 'Someone', isbn: '', copies: '12' }], clubs: [club('c1', 'Readers'), club('c2', 'Writers', 'North')],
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
  assert.equal(clubBranch({ ...draft, branches: ['Main'] }, draft.clubs[1]), 'Main');
});

test('a saved setup is restored, and a damaged one is ignored', () => {
  const draft = filled();
  assert.deepEqual(readSetup(JSON.stringify(draft)), draft);
  for (const value of [null, '{', '[]', JSON.stringify({ ...draft, step: 9 }), JSON.stringify({ ...draft, clubs: [{ id: 'c' }] }), JSON.stringify({ ...draft, plan: null })]) {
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
