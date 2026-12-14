import assert from 'node:assert/strict';
import test from 'node:test';
import { scheduleConflicts } from '../src/domain/schedule-issues';
import { seed } from '../src/domain/seed';
import type { Assignment, Data } from '../src/domain/model';

function scenario(): { data: Data; first: Assignment; second: Assignment } {
  const data = seed();
  const cycle = data.cycles[0];
  const [a, b] = data.clubs;
  data.library.bufferDays = 14;
  a.history = []; b.history = [];
  cycle.slots = [{ id: 's1', clubId: a.id, month: '2031-01', meeting: '2031-01-20' }, { id: 's2', clubId: b.id, month: '2031-02', meeting: '2031-02-20' }];
  const kitId = data.kits[0].id;
  const first = { id: 'a1', cycleId: cycle.id, slotId: 's1', clubId: a.id, kitId, ready: '2031-01-05', meeting: '2031-01-20', due: '2031-01-28', locked: false };
  const second = { id: 'a2', cycleId: cycle.id, slotId: 's2', clubId: b.id, kitId, ready: '2031-02-07', meeting: '2031-02-20', due: '2031-02-27', locked: false };
  data.assignments = [first, second];
  return { data, first, second };
}

test('both sides of a loan clash are one conflict with both meetings', () => {
  const { data } = scenario();
  const conflicts = scheduleConflicts(data, data.cycles[0]);
  assert.equal(conflicts.length, 1);
  assert.deepEqual(conflicts[0].meetings.map((item) => item.slotId), ['s1', 's2']);
  assert.equal(conflicts[0].summary, `${data.clubs[0].name} → ${data.clubs[1].name} · 10 days, needs more than 14`);
  assert.match(conflicts[0].detail, /cleaning and checking/);
});

test('overlapping and same-day loans are worded differently', () => {
  const { data, second } = scenario();
  second.ready = '2031-01-25';
  assert.match(scheduleConflicts(data, data.cycles[0])[0].summary, /collected 3 days before it is back$/);
  second.ready = '2031-01-28';
  assert.match(scheduleConflicts(data, data.cycles[0])[0].summary, /same day, needs more than 14 days$/);
});

test('a clash with another cycle lists only the meeting in this one', () => {
  const { data, second } = scenario();
  const other = { ...data.cycles[0], id: 'other', slots: [data.cycles[0].slots[1]] };
  data.cycles[0].slots = [data.cycles[0].slots[0]];
  data.cycles = [data.cycles[0], other];
  second.cycleId = 'other';
  const conflicts = scheduleConflicts(data, data.cycles[0]);
  assert.equal(conflicts.length, 1);
  assert.deepEqual(conflicts[0].meetings.map((item) => item.slotId), ['s1']);
});

test('different problems on one meeting stay separate', () => {
  const { data } = scenario();
  data.clubs[0].history = [data.kits[0].titleId];
  const summaries = scheduleConflicts(data, data.cycles[0]).map((item) => item.summary);
  assert.equal(summaries.length, 2);
  assert.ok(summaries.includes(`${data.clubs[0].name} · already read`));
});

test('a schedule with no problems has no conflicts', () => {
  const { data, second } = scenario();
  second.ready = '2031-02-15';
  assert.deepEqual(scheduleConflicts(data, data.cycles[0]), []);
});
