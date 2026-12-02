import assert from 'node:assert/strict';
import test from 'node:test';
import { meetingDate, meetingRuleLabel, pickupDate, pickupOffsetLabel, preserveUnassignedMeetingDates, returnDate } from '../src/domain/meeting-rule';
import { draft, loanOverrun, meetingFor } from '../src/domain/logic';
import { slotChanges } from '../src/domain/cycle-overview';
import { moveSlotDate, manualDatesFor, reconcileSchedule } from '../src/domain/schedule-redate';
import { staffCalendarMonths } from '../src/domain/staff-calendar';
import { seed } from '../src/domain/seed';
import type { Assignment, Cycle, MeetingWeekday } from '../src/domain/model';

test('monthly rules calculate every weekday and the last occurrence in leap and ordinary years', () => {
  for (const weekday of [0, 1, 2, 3, 4, 5, 6] as MeetingWeekday[]) {
    assert.equal(meetingDate('2027-08', { meetingWeekday: weekday, meetingOccurrence: 1 }), `2027-08-0${weekday + 1}`);
  }
  assert.equal(meetingDate('2024-02', { meetingWeekday: 4, meetingOccurrence: 4 }), '2024-02-22');
  assert.equal(meetingDate('2024-02', { meetingWeekday: 4, meetingOccurrence: -1 }), '2024-02-29');
  assert.equal(meetingDate('2025-02', { meetingWeekday: 4, meetingOccurrence: -1 }), '2025-02-27');
  assert.equal(meetingDate('2026-12', { meetingWeekday: 1, meetingOccurrence: 2 }), '2026-12-14');
  assert.equal(meetingDate('2027-01', { meetingWeekday: 4, meetingOccurrence: 3 }), '2027-01-21');
  assert.equal(meetingDate('2027-01', { meetingWeekday: 3, meetingOccurrence: 3 }), '2027-01-20');
  assert.equal(meetingDate('2027-06', { meetingWeekday: 3, meetingOccurrence: -1 }), '2027-06-30');
  assert.equal(meetingRuleLabel({ meetingWeekday: 4, meetingOccurrence: -1 }), 'Last Thursday');
  assert.equal(meetingRuleLabel({ meetingWeekday: 4, meetingOccurrence: 3 }), '3rd Thursday');
  assert.equal(meetingDate('2027-06', { meetingWeekday: 1, meetingOccurrence: 3 }), '2027-06-21');
  assert.equal(meetingDate('2027-06', { meetingWeekday: 3, meetingOccurrence: 3 }), '2027-06-16');
  assert.throws(() => meetingDate('2027-13', { meetingWeekday: 4, meetingOccurrence: 1 }), /invalid/);
});

test('pickup is an offset from the previous meeting, and falls back to the month before without one', () => {
  const rule = { meetingWeekday: 4 as const, meetingOccurrence: 2 as const, pickupOffsetDays: -7 };
  assert.equal(pickupDate('2027-02-15', rule, '2027-01-14'), '2027-01-07');
  assert.equal(pickupDate('2027-06-15', { ...rule, pickupOffsetDays: 3 }, '2027-03-16'), '2027-03-19');
  assert.equal(pickupDate('2027-06-15', { ...rule, pickupOffsetDays: 0 }, '2027-03-16'), '2027-03-16');
  assert.equal(pickupDate('2027-02-15', rule), '2027-01-14');
  assert.equal(pickupDate('2027-01-21', rule), '2026-12-10');
  assert.equal(pickupDate('2027-01-21', { meetingWeekday: 2, meetingOccurrence: 3, pickupOffsetDays: 0 }), '2026-12-15');
  assert.throws(() => pickupDate('2027-13-01', rule), /invalid/);
  assert.throws(() => pickupDate('2027-02-15', { ...rule, pickupOffsetDays: 8 }, '2027-01-14'), /invalid/);
});

test('pickup offset labels describe the distance and direction from the previous meeting', () => {
  assert.equal(pickupOffsetLabel(-3), '3 days before previous meeting');
  assert.equal(pickupOffsetLabel(1), '1 day after previous meeting');
  assert.equal(pickupOffsetLabel(0), 'Same week as previous meeting');
});

test('return date is seven days after the meeting', () => {
  assert.equal(returnDate('2027-01-19'), '2027-01-26');
});

test('draft picks up before the meeting and reports a loan overrun as a warning, not a blocking problem', () => {
  const data = seed();
  data.clubs = [{ ...data.clubs[0], history: [], meetingWeekday: 1, meetingOccurrence: 1, pickupOffsetDays: 0 }];
  data.kits = data.kits.filter((kit) => kit.id === 'k1');
  data.ballots = [];
  data.assignments = [];
  data.library = { ...data.library, loanDays: 1 };
  const cycle = { ...data.cycles[0], deadline: '2026-11-01', startsOn: '2027-01-01', endsOn: '2027-01-31',
    finalized: { c1: ['t1'] }, slots: [{ id: 'jan', clubId: 'c1', month: '2027-01', meeting: null }] };
  data.cycles = [cycle];
  const result = draft(data, cycle, false, undefined, 'clubs');
  assert.equal(result.assignments.length, 1);
  const [assignment] = result.assignments;
  assert.equal(assignment.ready, '2026-12-07');
  assert.equal(assignment.due, returnDate(assignment.meeting));
  assert.ok(assignment.ready < assignment.meeting);
  assert.match(loanOverrun(data, assignment) ?? '', /longer than the 1 day loan period/);
  assert.ok(!result.problems.some((problem) => problem.includes('loan period')));
});

test('loan overrun allows the loan period plus the cleaning and checking gap before warning', () => {
  const data = seed();
  data.library = { ...data.library, loanDays: 28, bufferDays: 3 };
  assert.equal(loanOverrun(data, { ready: '2027-01-01', due: '2027-02-01' }), null);
  assert.match(loanOverrun(data, { ready: '2027-01-01', due: '2027-02-02' }) ?? '', /plus the 3 days cleaning and checking gap/);
});

test('explicit and staged dates take precedence over a changed club rule', () => {
  const data = seed();
  const club = { ...data.clubs[0], meetingWeekday: 4 as const, meetingOccurrence: 3 as const };
  const slot = { id: 's', clubId: club.id, month: '2027-01', meeting: null };
  assert.equal(meetingFor(slot, club), '2027-01-21');
  assert.equal(meetingFor(slot, club, '2027-01-11'), '2027-01-11');
  assert.equal(meetingFor({ ...slot, meeting: '2027-01-04' }, club, '2027-01-11'), '2027-01-04');
  assert.deepEqual(slotChanges([slot], [{ ...slot, meeting: '2027-01-11' }]).datedSlots, [{ id: 's', meeting: '2027-01-11' }]);
  const cycle = { ...data.cycles[0], slots: [slot] };
  const staged = { id: 'a', cycleId: cycle.id, slotId: slot.id, clubId: club.id, kitId: 'k1',
    ready: '2026-12-21', meeting: '2027-01-11', due: '2027-01-18', locked: false };
  const retained = preserveUnassignedMeetingDates(cycle, [staged], []);
  assert.equal(retained.slots[0].meeting, '2027-01-11');
  assert.deepEqual(slotChanges(cycle.slots, retained.slots).datedSlots, [{ id: 's', meeting: '2027-01-11' }]);
  assert.equal(preserveUnassignedMeetingDates(cycle, [staged], [staged]).slots[0].meeting, null);
});

test('slotChanges reports fixed meetings that move to another date or month', () => {
  const fixed = { id: 's', clubId: 'c', month: '2027-01', meeting: '2027-01-11' };
  assert.deepEqual(slotChanges([fixed], [{ ...fixed }]).datedSlots, []);
  assert.deepEqual(slotChanges([fixed], [{ ...fixed, meeting: '2027-01-18' }]).datedSlots, [{ id: 's', meeting: '2027-01-18' }]);
  assert.deepEqual(slotChanges([fixed], [{ ...fixed, month: '2027-02', meeting: '2027-02-08' }]).datedSlots, [{ id: 's', meeting: '2027-02-08' }]);
});

test('moving a dated meeting validates against its new date and supports a manual pickup', () => {
  const data = seed();
  data.clubs = data.clubs.map((club) => ({ ...club, history: [], meetingWeekday: 1, meetingOccurrence: 1 }));
  data.kits = data.kits.filter((kit) => kit.id === 'k1');
  data.ballots = [];
  data.assignments = [];
  const cycle = { ...data.cycles[0], deadline: '2026-12-01', startsOn: '2027-01-01', endsOn: '2027-02-28',
   finalized: { c1: ['t1'] }, slots: [{ id: 'jan', clubId: 'c1', month: '2027-01', meeting: '2027-01-11' }] };
  data.cycles = [cycle];
  const generated = draft(data, cycle, false);
  assert.equal(generated.assignments.length, 1);
  const moved = moveSlotDate({ base: data, cycle, assignments: generated.assignments }, 'jan', '2027-01-18');
  assert.ok(!('error' in moved));
  assert.ok(!moved.problems.some((problem) => problem.includes('no longer matches')));

  const manual = moveSlotDate({ base: data, cycle, assignments: generated.assignments }, 'jan', '2027-01-11', '2027-01-04');
  assert.ok(!('error' in manual));
  assert.equal(manual.assignments[0].ready, '2027-01-04');
  assert.ok('error' in moveSlotDate({ base: data, cycle, assignments: generated.assignments }, 'jan', '2027-01-11', '2027-01-12'));
  assert.ok('error' in moveSlotDate({ base: data, cycle, assignments: generated.assignments }, 'jan', '2027-01-11', '2026-11-30'));

  const reset = moveSlotDate({ base: data, cycle: manual.cycle, assignments: manual.assignments }, 'jan', '2027-01-18');
  assert.ok(!('error' in reset));
  assert.equal(reset.assignments[0].ready, moved.assignments[0].ready);
});

test('reconcile re-dates a meeting to the current rule and recalculates its loan without reassigning the kit', () => {
  const data = seed();
  data.clubs = [{ ...data.clubs[0], history: [], meetingWeekday: 4 as const, meetingOccurrence: 3 as const }];
  data.kits = data.kits.filter((kit) => kit.id === 'k1');
  data.ballots = [];
  data.assignments = [];
  const cycle = { ...data.cycles[0], deadline: '2026-12-01', startsOn: '2027-01-01', endsOn: '2027-02-28',
    finalized: { c1: ['t1'] }, slots: [{ id: 'jan', clubId: 'c1', month: '2027-01', meeting: '2027-01-11' }] };
  data.cycles = [cycle];
  const assignment: Assignment = { id: 'a', cycleId: cycle.id, slotId: 'jan', clubId: 'c1', kitId: 'k1',
    ready: '2026-12-21', meeting: '2027-01-11', due: '2027-01-18', locked: false };
  const result = reconcileSchedule({ base: data, cycle, assignments: [assignment] });
  assert.deepEqual(result.changes, [{ slotId: 'jan', from: '2027-01-11', to: '2027-01-21' }]);
  assert.deepEqual(result.skipped, []);
  assert.equal(result.cycle.slots[0].meeting, '2027-01-21');
  const [moved] = result.assignments;
  assert.equal(moved.kitId, 'k1');
  assert.equal(moved.meeting, '2027-01-21');
  assert.equal(moved.due, returnDate('2027-01-21'));
  assert.equal(moved.ready, pickupDate('2027-01-21', data.clubs[0]));
});

test('reconcile leaves locked assignments and meetings that would fall on or before the deadline unchanged', () => {
  const data = seed();
  data.clubs = [{ ...data.clubs[0], history: [], meetingWeekday: 4 as const, meetingOccurrence: 3 as const }];
  data.kits = data.kits.filter((kit) => kit.id === 'k1');
  data.ballots = [];
  data.assignments = [];
  const cycle = { ...data.cycles[0], deadline: '2027-01-25', startsOn: '2027-01-01', endsOn: '2027-02-28',
    finalized: { c1: ['t1'] }, slots: [{ id: 'jan', clubId: 'c1', month: '2027-01', meeting: '2027-01-11' }] };
  data.cycles = [cycle];
  const assignment: Assignment = { id: 'a', cycleId: cycle.id, slotId: 'jan', clubId: 'c1', kitId: 'k1',
    ready: '2026-12-21', meeting: '2027-01-11', due: '2027-01-18', locked: false };
  const deadlineBlocked = reconcileSchedule({ base: data, cycle, assignments: [assignment] });
  assert.deepEqual(deadlineBlocked.changes, []);
  assert.equal(deadlineBlocked.cycle.slots[0].meeting, '2027-01-11');
  assert.equal(deadlineBlocked.skipped.length, 1);

  const lockedCycle = { ...cycle, deadline: '2026-12-01' };
  data.cycles = [lockedCycle];
  const locked = { ...assignment, locked: true };
  const lockedResult = reconcileSchedule({ base: data, cycle: lockedCycle, assignments: [locked] });
  assert.deepEqual(lockedResult.changes, []);
  assert.equal(lockedResult.assignments[0], locked);
  assert.equal(lockedResult.skipped.length, 1);
});

test('manual pickup and return dates survive reconcile while the meeting stays put, and reset when reconcile moves it', () => {
  const data = seed();
  data.clubs = [{ ...data.clubs[0], history: [], meetingWeekday: 1 as const, meetingOccurrence: 1 as const }];
  data.kits = data.kits.filter((kit) => kit.id === 'k1');
  data.ballots = [];
  data.assignments = [];
  const slots = (meeting: string) => [{ id: 'jan', clubId: 'c1', month: '2027-01', meeting }];
  const cycle = { ...data.cycles[0], deadline: '2026-12-01', startsOn: '2027-01-01', endsOn: '2027-02-28', finalized: { c1: ['t1'] }, slots: slots('2027-01-04') };
  data.cycles = [cycle];
  const assignment: Assignment = { id: 'a', cycleId: cycle.id, slotId: 'jan', clubId: 'c1', kitId: 'k1',
    ready: pickupDate('2027-01-04', data.clubs[0]), meeting: '2027-01-04', due: returnDate('2027-01-04'), locked: false };

  const edited = moveSlotDate({ base: data, cycle, assignments: [assignment] }, 'jan', '2027-01-04', '2026-12-28', '2027-01-20');
  assert.ok(!('error' in edited));
  assert.deepEqual(manualDatesFor({ base: data, cycle: edited.cycle, assignments: edited.assignments }, 'jan'), { pickup: '2026-12-28', return: '2027-01-20' });
  assert.ok('error' in moveSlotDate({ base: data, cycle, assignments: [assignment] }, 'jan', '2027-01-04', '', '2027-01-03'));
  const stayed = reconcileSchedule({ base: data, cycle: edited.cycle, assignments: edited.assignments });
  assert.deepEqual(stayed.changes, []);
  assert.equal(stayed.assignments[0].ready, '2026-12-28');
  assert.equal(stayed.assignments[0].due, '2027-01-20');

  const offRule = { ...cycle, slots: slots('2027-01-11') };
  const offRuleAssignment: Assignment = { ...assignment, meeting: '2027-01-11', ready: '2026-12-28', due: '2027-01-20' };
  const moved = reconcileSchedule({ base: data, cycle: offRule, assignments: [offRuleAssignment] });
  assert.deepEqual(moved.changes, [{ slotId: 'jan', from: '2027-01-11', to: '2027-01-04' }]);
  assert.equal(moved.assignments[0].ready, pickupDate('2027-01-04', data.clubs[0]));
  assert.equal(moved.assignments[0].due, returnDate('2027-01-04'));
});

test('staff calendar marks meeting, pickup and return dates for shown clubs and lists undated meetings separately', () => {
  const base = seed().cycles[0];
  const cycle: Cycle = { ...base, startsOn: '2027-01-01', endsOn: '2027-01-31', slots: [
    { id: 'jan', clubId: 'c1', month: '2027-01', meeting: '2027-01-11' },
    { id: 'undated', clubId: 'c2', month: '2027-01', meeting: null },
    { id: 'hidden', clubId: 'c3', month: '2027-01', meeting: '2027-01-18' },
  ] };
  const assignment: Assignment = { id: 'a', cycleId: cycle.id, slotId: 'jan', clubId: 'c1', kitId: 'k1',
    ready: '2026-12-31', meeting: '2027-01-11', due: '2027-01-18', locked: false };
  const months = staffCalendarMonths(cycle, [assignment], ['c1', 'c2']);
  assert.deepEqual(months.map((month) => month.month), ['2026-12', '2027-01']);
  const [december, january] = months;
  assert.deepEqual(december.markers.get('2026-12-31')?.map((marker) => marker.kind), ['ready']);
  assert.deepEqual(january.markers.get('2027-01-11')?.map((marker) => marker.kind), ['meeting']);
  assert.deepEqual(january.markers.get('2027-01-18')?.map((marker) => marker.kind), ['due']);
  assert.ok(![...january.markers.values()].flat().some((marker) => marker.meeting.slotId === 'hidden'));
  assert.deepEqual(january.undated.map((meeting) => meeting.slotId), ['undated']);
});

test('staff calendar kind filter hides pickup and return markers but keeps meetings and undated entries', () => {
  const base = seed().cycles[0];
  const cycle: Cycle = { ...base, startsOn: '2027-01-01', endsOn: '2027-01-31', slots: [
    { id: 'jan', clubId: 'c1', month: '2027-01', meeting: '2027-01-11' },
    { id: 'undated', clubId: 'c2', month: '2027-01', meeting: null },
  ] };
  const assignment: Assignment = { id: 'a', cycleId: cycle.id, slotId: 'jan', clubId: 'c1', kitId: 'k1',
    ready: '2026-12-31', meeting: '2027-01-11', due: '2027-01-18', locked: false };
  const [december, january] = staffCalendarMonths(cycle, [assignment], ['c1', 'c2'], ['meeting']);
  assert.equal(december.markers.size, 0);
  assert.deepEqual([...january.markers.keys()], ['2027-01-11']);
  assert.deepEqual(january.undated.map((meeting) => meeting.slotId), ['undated']);
});

test('both generation modes respect rule dates, deadline, staged dates and actual loan overlap', () => {
  const data = seed();
  data.clubs = data.clubs.map((club) => ({ ...club, history: [], meetingWeekday: 1, meetingOccurrence: 1 }));
  data.kits = data.kits.filter((kit) => kit.id === 'k1');
  data.ballots = [];
  data.assignments = [];
  const cycle = { ...data.cycles[0], deadline: '2026-12-01', startsOn: '2027-01-01', endsOn: '2027-02-28',
    finalized: { c1: ['t1'], c2: ['t1'] }, slots: [
      { id: 'jan', clubId: 'c1', month: '2027-01', meeting: null },
      { id: 'feb', clubId: 'c2', month: '2027-02', meeting: null },
    ] };
  data.cycles = [cycle];
  for (const mode of ['clubs', 'utilisation'] as const) {
    data.clubs[1].meetingOccurrence = 1;
    const conflicting = draft(data, cycle, false, undefined, mode);
    assert.equal(conflicting.assignments.length, 1);
    data.clubs[1].meetingOccurrence = 4;
    const compatible = draft(data, cycle, false, undefined, mode);
    assert.deepEqual(compatible.assignments.map((a) => a.meeting).sort(), ['2027-01-04', '2027-02-22']);
    const first = compatible.assignments.find((a) => a.slotId === 'jan')!;
    const scoped = draft({ ...data, assignments: [first] }, cycle, false, { clubId: 'c2' }, mode);
    assert.equal(scoped.assignments.find((a) => a.slotId === 'feb')?.meeting, '2027-02-22');
    const staged = { ...first, meeting: '2027-01-11', ready: '2026-12-21', due: '2027-01-18' };
    const regenerated = draft({ ...data, assignments: [staged] }, cycle, false, undefined, mode);
    assert.equal(regenerated.assignments.find((a) => a.slotId === 'jan')?.meeting, '2027-01-11');
    const blockedCycle = { ...cycle, deadline: '2026-12-24' };
    const blocked = draft({ ...data, cycles: [blockedCycle] }, blockedCycle, false, undefined, mode);
    assert.ok(!blocked.assignments.some((a) => a.slotId === 'jan'));
    assert.ok(blocked.problems.some((problem) => problem.includes('the pickup date 2026-12-07 must be after the preference deadline')));
    data.clubs[1].meetingOccurrence = 4;
  }
});
