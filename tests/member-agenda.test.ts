import assert from 'node:assert/strict';
import test from 'node:test';
import { relativeDay } from '../src/domain/dates';
import { memberAgenda } from '../src/domain/member-agenda';
import type { Assignment, Data, KitStatus } from '../src/domain/model';

const loan = (id: string, ready: string, meeting: string, due: string, clubId = 'c1', cycleId = 'cy'): Assignment =>
  ({ id, cycleId, slotId: id, clubId, kitId: `k-${id}`, ready, meeting, due, locked: false });
const loans = [
  loan('jan', '2026-12-18', '2027-01-21', '2027-01-28'),
  loan('feb', '2027-01-17', '2027-02-18', '2027-02-25'),
  loan('mar', '2027-02-14', '2027-03-18', '2027-03-25'),
];
function agenda(today: string, statuses: Record<string, KitStatus> = {}, assignments = loans, slots: object[] = [], clubIds = ['c1']) {
  const data = {
    library: { bufferDays: 14 },
    cycles: [{ id: 'cy', status: 'published', slots }, { id: 'draft', status: 'drafted', slots: [] }],
    assignments, kits: assignments.map((item) => ({ id: item.kitId, titleId: `t-${item.id}`, status: statuses[item.id] ?? 'available' })),
  } as unknown as Data;
  return memberAgenda(data, clubIds, today).map((item) => ({
    club: item.clubId, next: item.next?.assignment?.id ?? item.next?.key, pickup: item.pickup,
    returns: item.returns.map(({ meeting, late }) => `${meeting.assignment.id}${late ? ' late' : ''}`),
    following: item.following && `${item.following.meeting.assignment.id} ${item.following.pickup}`,
  }));
}

test('the next meeting shows its pickup, and nothing further until that book can be collected', () => {
  assert.deepEqual(agenda('2026-12-10'), [{ club: 'c1', next: 'jan', pickup: 'upcoming', returns: [], following: undefined }]);
  assert.deepEqual(agenda('2026-12-18'), [{ club: 'c1', next: 'jan', pickup: 'ready', returns: [], following: 'feb upcoming' }]);
});

test('a pickup that falls before the next meeting is shown alongside it', () => {
  assert.deepEqual(agenda('2027-01-18', { jan: 'out' }), [{ club: 'c1', next: 'jan', pickup: 'collected', returns: [], following: 'feb ready' }]);
  assert.equal(agenda('2027-01-21', { jan: 'out' })[0].next, 'jan', 'a meeting today is still to come');
});

test('a discussed book is returned until the library has it back', () => {
  assert.deepEqual(agenda('2027-01-22', { jan: 'out' })[0].returns, ['jan']);
  assert.deepEqual(agenda('2027-01-28')[0].returns, ['jan'], 'the schedule is enough when circulation is not recorded');
  assert.deepEqual(agenda('2027-01-22', { jan: 'inspection' })[0].returns, []);
});

test('a late return is claimed only while no other club can have the kit', () => {
  assert.deepEqual(agenda('2027-02-11', { jan: 'out' })[0].returns, ['jan late']);
  assert.deepEqual(agenda('2027-02-12', { jan: 'out' })[0].returns, []);
  assert.deepEqual(agenda('2027-01-29')[0].returns, []);
});

test('meetings without a book or date, and unpublished cycles, are handled', () => {
  const slots = [{ id: 'apr', clubId: 'c1', month: '2027-04', meeting: null }, { id: 'apr2', clubId: 'c1', month: '2027-04', meeting: '2027-04-15' }];
  assert.deepEqual(agenda('2027-04-01', {}, loans, slots), [{ club: 'c1', next: 'slot:cy:apr2', pickup: undefined, returns: [], following: undefined }]);
  assert.equal(agenda('2027-04-20', {}, loans, slots)[0].next, 'slot:cy:apr');
  assert.equal(agenda('2026-12-10', {}, [loan('x', '2026-12-18', '2027-01-21', '2027-01-28', 'c1', 'draft')])[0].next, undefined);
});

test('the club with the most pressing date comes first', () => {
  const other = loan('other', '2026-12-12', '2027-01-25', '2027-02-01', 'c2');
  assert.deepEqual(agenda('2026-12-10', {}, [...loans, other], [], ['c1', 'c2', 'c3']).map((item) => item.club), ['c2', 'c1', 'c3']);
});

test('days are described relative to today across a month end', () => {
  assert.deepEqual(['2027-02-28', '2027-03-01', '2027-03-04', '2027-02-27', '2027-02-25'].map((day) => relativeDay(day, '2027-02-28')),
    ['today', 'tomorrow', 'in 4 days', 'yesterday', '3 days ago']);
});
