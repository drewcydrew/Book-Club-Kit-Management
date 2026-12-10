import assert from 'node:assert/strict';
import test from 'node:test';
import { draft, prepareDraftExclusions, restoreExclusions } from '../src/domain/logic';
import { dateRegeneratedSlots, prepareFullRegeneration, regenerationUnlockIds } from '../src/domain/schedule-regeneration';
import { slotChanges } from '../src/domain/cycle-overview';
import { seed } from '../src/domain/seed';

test('starting over regenerates shown clubs, reuses slot ids and leaves hidden clubs untouched', () => {
  const data = seed();
  data.clubs = [
    { ...data.clubs[0], cadence: 1, meetingWeekday: 4, meetingOccurrence: 3, skipMonths: 4, history: [] },
    data.clubs[1],
    { ...data.clubs[0], id: 'c3' },
  ];
  data.ballots = [];
  const hidden = { id: 'hidden', clubId: 'c2', month: '2027-01', meeting: null };
  const cycle = { ...data.cycles[0], startsOn: '2027-01-01', endsOn: '2027-04-30', deadline: '2027-01-21',
    finalized: { c1: ['t1'] }, slots: [
      { id: 'old-jan', clubId: 'c1', month: '2027-01', meeting: '2027-01-25' },
      { id: 'old-feb', clubId: 'c1', month: '2027-02', meeting: '2027-02-01' }, hidden,
    ] };
  const old = { id: 'old-a', cycleId: cycle.id, slotId: 'old-feb', clubId: 'c1', kitId: 'k1',
    ready: '2027-01-11', meeting: '2027-02-01', due: '2027-02-08', locked: true };
  const hiddenAssignment = { ...old, id: 'hidden-a', slotId: hidden.id, clubId: 'c2' };
  data.assignments = [old, hiddenAssignment];
  data.cycles = [cycle];
  for (const mode of ['clubs', 'utilisation'] as const) {
    let counter = 0;
    const prepared = prepareFullRegeneration(data, cycle, ['c2', 'c3'], () => `${mode}-${++counter}`, { keepLocked: false });
    const reset = prepared.cycle;
    assert.deepEqual(prepared.data.assignments, [hiddenAssignment]);
    assert.deepEqual(prepared.keptSlotIds, []);
    assert.deepEqual(regenerationUnlockIds(data.assignments.filter((a) => a.clubId !== 'c2'), cycle.id, ['earlier-unlock', 'old-a']), ['earlier-unlock', 'old-a']);
    assert.equal(reset.slots.find((slot) => slot.id === hidden.id), hidden);
    assert.deepEqual(reset.slots.filter((slot) => slot.clubId === 'c1').map((slot) => [slot.id, slot.month]),
      [['old-jan', '2027-01'], ['old-feb', '2027-02'], [`${mode}-1`, '2027-04']]);
    assert.ok(!reset.slots.some((slot) => slot.clubId === 'c3'));
    const input = prepareDraftExclusions(prepared.data, reset, ['c2', 'c3']);
    const result = draft(input.data, input.cycle, false, undefined, mode);
    assert.deepEqual(restoreExclusions(result.assignments, input.hidden, cycle.id).find((a) => a.id === hiddenAssignment.id), hiddenAssignment);
    const dated = dateRegeneratedSlots(data, reset, ['c2', 'c3']);
    const byMonth = new Map(dated.cycle.slots.filter((slot) => slot.clubId === 'c1').map((slot) => [slot.month, slot]));
    assert.equal(byMonth.get('2027-01')?.meeting, null);
    assert.equal(byMonth.get('2027-02')?.meeting, '2027-02-18');
    assert.equal(byMonth.get('2027-04')?.meeting, '2027-04-15');
    assert.ok(result.problems.some((problem) => problem.includes('2027-01-21') && problem.includes('deadline')));
    assert.ok(!result.assignments.some((item) => item.slotId === byMonth.get('2027-01')?.id));
    assert.equal(dated.cycle.slots.find((slot) => slot.id === hidden.id), hidden);
    const changes = slotChanges(cycle.slots, dated.cycle.slots);
    assert.deepEqual(changes.removedSlotIds, []);
    assert.deepEqual(changes.newSlots.map((slot) => slot.month), ['2027-04']);
    // The January date can no longer be used, so it is cleared on the server rather than kept.
    assert.deepEqual(changes.datedSlots, [{ id: 'old-jan', meeting: null }, { id: 'old-feb', meeting: '2027-02-18' },
      { id: `${mode}-1`, meeting: '2027-04-15' }]);
    const again = prepareFullRegeneration(data, dated.cycle, ['c2', 'c3'], () => `again-${++counter}`, { keepLocked: false }).cycle;
    assert.deepEqual(again.slots.map((slot) => slot.id), dated.cycle.slots.map((slot) => slot.id));
  }
});

test('regeneration keeps locked assignments with their meetings and dates by default', () => {
  const data = seed();
  data.clubs = [{ ...data.clubs[0], cadence: 1, meetingWeekday: 4, meetingOccurrence: 3, skipMonths: 4, history: [] }];
  data.ballots = [];
  const cycle = { ...data.cycles[0], startsOn: '2027-01-01', endsOn: '2027-04-30', deadline: '2026-12-01',
    finalized: { c1: ['t1'] }, slots: [
      { id: 'jan', clubId: 'c1', month: '2027-01', meeting: '2027-01-25' },
      { id: 'feb', clubId: 'c1', month: '2027-02', meeting: '2027-02-01' },
    ] };
  const locked = { id: 'locked-a', cycleId: cycle.id, slotId: 'feb', clubId: 'c1', kitId: 'k1',
    ready: '2027-01-11', meeting: '2027-02-01', due: '2027-02-08', locked: true };
  const unlocked = { ...locked, id: 'free-a', slotId: 'jan', kitId: 'k2', ready: '2027-01-04', meeting: '2027-01-25', due: '2027-02-01', locked: false };
  data.assignments = [locked, unlocked];
  data.cycles = [cycle];
  let counter = 0;
  const prepared = prepareFullRegeneration(data, cycle, [], () => `new-${++counter}`);
  assert.deepEqual(prepared.keptSlotIds, ['feb']);
  assert.deepEqual(prepared.data.assignments, [locked]);
  const dated = dateRegeneratedSlots(data, prepared.cycle, [], prepared.keptSlotIds);
  const feb = dated.cycle.slots.find((slot) => slot.id === 'feb');
  assert.equal(feb?.meeting, '2027-02-01');
  assert.equal(dated.cycle.slots.find((slot) => slot.id === 'jan')?.meeting, '2027-01-21');
  assert.equal(dated.cycle.slots.filter((slot) => slot.month === '2027-02').length, 1);
  const result = draft(prepared.data, dated.cycle, true);
  assert.deepEqual(result.assignments.find((a) => a.id === locked.id), locked);
  assert.deepEqual(regenerationUnlockIds(data.assignments, cycle.id, [], [locked]), []);
  assert.deepEqual(regenerationUnlockIds(data.assignments, cycle.id, []), ['locked-a']);
});

test('full generation creates and dates slots for shown clubs even when none existed', () => {
  const data = seed();
  data.clubs = [
    { ...data.clubs[0], history: [] },
    { ...data.clubs[1], cadence: 1, skipMonths: 9, history: [] },
    { ...data.clubs[0], id: 'hidden', name: 'Hidden club' },
  ];
  data.ballots = [];
  data.assignments = [];
  const cycle = { ...data.cycles[0], deadline: '2026-12-01', startsOn: '2027-01-01', endsOn: '2027-04-30',
    finalized: { c1: ['t1'], c2: ['t3'] }, slots: [] };
  data.cycles = [cycle];
  for (const mode of ['clubs', 'utilisation'] as const) {
    let counter = 0;
    const prepared = prepareFullRegeneration(data, cycle, ['hidden'], () => `${mode}-${++counter}`);
    assert.deepEqual(prepared.cycle.slots.filter((slot) => slot.clubId === 'c1').map((slot) => slot.month),
      ['2027-01', '2027-02', '2027-03', '2027-04']);
    assert.deepEqual(prepared.cycle.slots.filter((slot) => slot.clubId === 'c2').map((slot) => slot.month),
      ['2027-02', '2027-03']);
    assert.ok(prepared.cycle.slots.every((slot) => slot.clubId !== 'hidden'));
    const result = draft(prepared.data, prepared.cycle, true, undefined, mode);
    assert.ok(result.assignments.some((assignment) => assignment.clubId === 'c1'));
    assert.ok(result.assignments.some((assignment) => assignment.clubId === 'c2'));
    const dated = dateRegeneratedSlots(data, prepared.cycle, ['hidden']);
    assert.deepEqual(dated.problems, []);
    assert.ok(dated.cycle.slots.every((slot) => slot.meeting?.startsWith(slot.month)));
    const changes = slotChanges(cycle.slots, dated.cycle.slots);
    assert.equal(changes.newSlots.length, 6);
    assert.equal(changes.datedSlots.length, 6);
    assert.deepEqual(changes.removedSlotIds, []);
  }
});

test('full generation includes a slotless shown club alongside existing clubs', () => {
  const data = seed();
  const cycle = { ...data.cycles[0], startsOn: '2027-01-01', endsOn: '2027-02-28',
    slots: [{ id: 'old', clubId: 'c1', month: '2027-01', meeting: null }] };
  let counter = 0;
  const result = prepareFullRegeneration(data, cycle, [], () => `new-${++counter}`).cycle;
  assert.deepEqual(result.slots.filter((slot) => slot.clubId === 'c2').map((slot) => slot.month), ['2027-01', '2027-02']);
  assert.ok(result.slots.some((slot) => slot.id === 'old' && slot.month === '2027-01'));
  assert.throws(() => prepareFullRegeneration(data, { ...cycle, slots: [{ ...cycle.slots[0], clubId: 'missing' }] }, [], () => 'new'),
    /unavailable clubs/);
});

test('invalid meeting rules leave replacement slots undated and explain the problem', () => {
  const data = seed();
  const cycle = { ...data.cycles[0], startsOn: '2027-01-01', endsOn: '2027-01-31', deadline: '2026-12-01',
    slots: [{ id: 'old', clubId: 'c1', month: '2027-01', meeting: '2027-01-04' }] };
  data.clubs[0].meetingOccurrence = 5 as typeof data.clubs[0]['meetingOccurrence'];
  const reset = prepareFullRegeneration(data, cycle, [], () => 'new').cycle;
  const dated = dateRegeneratedSlots(data, reset, []);
  assert.equal(dated.cycle.slots[0].meeting, null);
  assert.match(dated.problems[0], /meeting rule is invalid.*club details/);
});

test('full regeneration keeps other-cycle assignments as kit availability constraints', () => {
  const data = seed();
  data.clubs[0] = { ...data.clubs[0], history: [], meetingWeekday: 4, meetingOccurrence: 3 };
  data.kits = data.kits.filter((kit) => kit.id === 'k1');
  data.ballots = [];
  const cycle = { ...data.cycles[0], startsOn: '2027-01-01', endsOn: '2027-01-31', deadline: '2026-12-01',
    finalized: { c1: ['t1'] }, slots: [{ id: 'old', clubId: 'c1', month: '2027-01', meeting: '2027-01-04' }] };
  const otherSlot = { id: 'other-slot', clubId: 'c2', month: '2027-01', meeting: '2027-01-21' };
  const otherCycle = { ...cycle, id: 'other', slots: [otherSlot] };
  const other = { id: 'other-a', cycleId: 'other', slotId: otherSlot.id, clubId: 'c2', kitId: 'k1',
    ready: '2026-12-31', meeting: '2027-01-21', due: '2027-01-28', locked: true };
  data.cycles = [cycle, otherCycle];
  data.assignments = [other];
  const prepared = prepareFullRegeneration(data, cycle, [], () => 'new');
  const reset = prepared.cycle;
  const input = prepared.data;
  assert.deepEqual(input.assignments, [other]);
  for (const mode of ['clubs', 'utilisation'] as const) {
    assert.ok(!draft(input, reset, false, undefined, mode).assignments.some((item) => item.cycleId === cycle.id));
    assert.ok(draft({ ...input, assignments: [] }, reset, false, undefined, mode).assignments.some((item) => item.cycleId === cycle.id));
  }
});

test('full regeneration staggers six-week clubs for both scheduling modes', () => {
  const data = seed();
  data.clubs[0] = { ...data.clubs[0], cadence: 2, meetingOccurrence: 1, history: [] };
  data.clubs[1] = { ...data.clubs[1], cadence: 2, meetingOccurrence: 2, history: [] };
  data.ballots = [];
  const cycle = { ...data.cycles[0], startsOn: '2027-01-01', endsOn: '2027-04-30', deadline: '2026-12-01',
    finalized: { c1: ['t1', 't2', 't3'], c2: ['t1', 't2', 't3'] }, slots: [
      { id: 'old-c1', clubId: 'c1', month: '2027-01', meeting: null },
      { id: 'old-c2', clubId: 'c2', month: '2027-01', meeting: null },
    ] };
  data.cycles = [cycle];
  data.assignments = [];
  for (const mode of ['clubs', 'utilisation'] as const) {
    let sequence = 0;
    const prepared = prepareFullRegeneration(data, cycle, [], () => `${mode}-${++sequence}`);
    assert.deepEqual(prepared.cycle.slots.filter((slot) => slot.clubId === 'c1').map((slot) => slot.month), ['2027-01', '2027-02', '2027-03']);
    assert.deepEqual(prepared.cycle.slots.filter((slot) => slot.clubId === 'c2').map((slot) => slot.month), ['2027-01', '2027-02', '2027-04']);
    const generated = draft(prepared.data, prepared.cycle, false, undefined, mode);
    for (const assignment of generated.assignments.filter((item) => item.cycleId === cycle.id)) {
      assert.ok(prepared.cycle.slots.some((slot) => slot.id === assignment.slotId && slot.clubId === assignment.clubId));
    }
    assert.ok(generated.assignments.some((item) => item.clubId === 'c1'));
    assert.ok(generated.assignments.some((item) => item.clubId === 'c2'));
  }
});
