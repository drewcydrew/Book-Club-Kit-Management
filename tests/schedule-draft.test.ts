import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDraft, draftPayloadFor } from '../src/domain/schedule-draft';
import type { Assignment, Cycle } from '../src/domain/model';

const cycle: Cycle = {
  id: 'cy', name: 'Cycle', deadline: '2027-01-05', startsOn: '2027-01-01', endsOn: '2027-06-30', active: true, votingOpen: false, wasActive: true, revision: 4, finalized: {},
  slots: [
    { id: 's1', clubId: 'c1', month: '2027-02', meeting: '2027-02-10' },
    { id: 's2', clubId: 'c1', month: '2027-03', meeting: '2027-03-10' },
    { id: 's3', clubId: 'c2', month: '2027-02', meeting: null },
  ],
};
const assignment = (id: string, slotId: string, meeting: string, extra: Partial<Assignment> = {}): Assignment => ({
  id, cycleId: 'cy', slotId, clubId: 'c1', kitId: 'k1', ready: '2027-01-20', meeting, due: '2027-02-20', locked: false, ...extra,
});
const live = [assignment('a1', 's1', '2027-02-10'), assignment('a2', 's2', '2027-03-10', { locked: true })];
const clubs = new Set(['c1', 'c2']);

test('a draft round-trips through its payload', () => {
  const edited: Cycle = { ...cycle, slots: [
    { id: 's1', clubId: 'c1', month: '2027-02', meeting: '2027-02-17' },
    { id: 's3', clubId: 'c2', month: '2027-02', meeting: null },
    { id: 'new', clubId: 'c2', month: '2027-04', meeting: '2027-04-14' },
  ] };
  const assignments = [assignment('a1', 's1', '2027-02-17', { kitId: 'k2' }), assignment('a3', 'new', '2027-04-14', { clubId: 'c2' })];
  const payload = draftPayloadFor(cycle, edited, assignments, ['a2']);
  assert.deepEqual(payload.removedSlotIds, ['s2']);
  assert.deepEqual(payload.newSlots, [{ id: 'new', clubId: 'c2', month: '2027-04' }]);
  assert.deepEqual(payload.datedSlots, [{ id: 's1', meeting: '2027-02-17' }, { id: 'new', meeting: '2027-04-14' }]);
  const applied = applyDraft(cycle, live, payload, clubs);
  assert.deepEqual(applied.dropped, []);
  assert.deepEqual(applied.cycle.slots, edited.slots);
  assert.deepEqual(applied.assignments, [...assignments].sort((a, b) => a.id.localeCompare(b.id)));
  assert.deepEqual(applied.unlockIds, ['a2']);
});

test('a draft applied to a live schedule that moved on drops what no longer fits', () => {
  const payload = draftPayloadFor(cycle, { ...cycle, slots: [...cycle.slots, { id: 'new', clubId: 'c2', month: '2027-04', meeting: null }] },
    [assignment('a1', 's1', '2027-02-10', { kitId: 'k9' }), assignment('a2', 's2', '2027-03-10', { kitId: 'k9', locked: true }), assignment('a3', 's3', '2027-02-12', { clubId: 'c2' })], []);
  // Since then, s1 was re-dated, c2 was deleted, and a2 stays locked (the draft never unlocked it).
  const moved: Cycle = { ...cycle, revision: 5, slots: [{ ...cycle.slots[0], meeting: '2027-02-24' }, cycle.slots[1]] };
  const applied = applyDraft(moved, live, payload, new Set(['c1']));
  assert.deepEqual(applied.assignments.map((item) => item.id), ['a2']);
  assert.equal(applied.assignments[0].kitId, 'k1', 'the locked live assignment wins over the draft');
  assert.deepEqual(applied.cycle.slots.map((slot) => slot.id), ['s1', 's2']);
  assert.equal(applied.dropped.length, 4, applied.dropped.join('\n'));
  assert.deepEqual(applied.unlockIds, []);
});

test('a locked assignment the draft removed comes back with its meeting when the draft never unlocked it', () => {
  const payload = draftPayloadFor(cycle, { ...cycle, slots: cycle.slots.filter((slot) => slot.id !== 's2') }, [live[0]], []);
  const applied = applyDraft(cycle, live, payload, clubs);
  assert.ok(applied.cycle.slots.some((slot) => slot.id === 's2'));
  assert.deepEqual(applied.assignments.map((item) => item.id).sort(), ['a1', 'a2']);
  assert.equal(applied.dropped.length, 1);
});
