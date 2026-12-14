import assert from 'node:assert/strict';
import test from 'node:test';
import { blockedByLoan } from '../src/domain/logic';
import type { Assignment, Club, Cycle } from '../src/domain/model';
import { nextMonths, planBadges, planDates, planStatusText, ruleSlots, sortPlans, votingPlan } from '../src/domain/plans';
import { seed } from '../src/domain/seed';

const plan = (id: string, startsOn: string, endsOn: string, flags: Partial<Cycle> = {}): Cycle => ({
  id, name: id, deadline: null, startsOn, endsOn, active: false, votingOpen: false, wasActive: false, slots: [], finalized: {}, revision: 1, ...flags,
});
const club = (id: string, changes: Partial<Club>): Club => ({ ...seed().clubs[0], id, skipMonths: 0, cadence: 1, ...changes });

test('plans list the active one, then the one open for voting, then the newest', () => {
  const plans = [plan('old', '2025-01-01', '2025-12-31'), plan('voting', '2027-01-01', '2027-12-31', { votingOpen: true }),
    plan('newest', '2028-01-01', '2028-12-31'), plan('active', '2026-01-01', '2026-12-31', { active: true })];
  assert.deepEqual(sortPlans(plans).map((item) => item.id), ['active', 'voting', 'newest', 'old']);
  assert.equal(plans[0].id, 'old', 'the original list keeps its order');
  assert.equal(votingPlan(plans)?.id, 'voting');
  assert.equal(votingPlan([plans[0]]), undefined);
});

test('badges say what members can see, and when voting closed', () => {
  const both = { active: true, votingOpen: true, deadline: '2026-11-20' };
  const open = planBadges(both, '2026-11-20');
  assert.equal(open[0].text, 'Active');
  assert.match(open[1].text, /^Voting until /);
  assert.equal(planBadges(both, '2026-11-21')[1].text, 'Voting deadline passed');
  assert.deepEqual(planBadges({ active: false, votingOpen: false, deadline: '2026-11-20' }, '2026-11-18'), []);
  assert.equal(planStatusText(both), 'Active, open for voting');
  assert.equal(planStatusText({ active: false, votingOpen: false }), 'Not active');
});

test('the next plan starts straight after this one and covers as many months', () => {
  assert.deepEqual(nextMonths(planDates('2026-01', '2026-12')), { startMonth: '2027-01', endMonth: '2027-12' });
  assert.deepEqual(nextMonths(planDates('2026-11', '2027-02')), { startMonth: '2027-03', endMonth: '2027-06' });
  assert.deepEqual(nextMonths(planDates('2026-12', '2026-12')), { startMonth: '2027-01', endMonth: '2027-01' });
  assert.equal(planDates('2028-01', '2028-02').endsOn, '2028-02-29');
});

test('new plans get meetings from each club rule, with skipped months left out', () => {
  const dates = planDates('2027-01', '2027-04');
  let count = 0;
  const slots = ruleSlots(dates, [club('monthly', {}), club('skips', { skipMonths: 1 << 1 }), club('six-weekly', { cadence: 2, meetingWeekday: 1, meetingOccurrence: 1 })], () => `s${++count}`);
  const months = (clubId: string) => slots.filter((slot) => slot.clubId === clubId).map((slot) => slot.month);
  assert.deepEqual(months('monthly'), ['2027-01', '2027-02', '2027-03', '2027-04']);
  assert.ok(!months('skips').some((month) => month === '2027-02'));
  assert.equal(months('skips').length, 3);
  assert.ok(months('six-weekly').length < 4);
  assert.equal(new Set(slots.map((slot) => slot.id)).size, slots.length);
  assert.ok(slots.every((slot) => slot.meeting === null));
});

test('a kit on loan blocks meetings that need it before it is back', () => {
  const loan = { clubId: 'c2', ready: '2026-12-01', due: '2027-01-10', assignmentId: 'loan' };
  const meeting = (changes: Partial<Assignment>): Assignment =>
    ({ id: 'a1', cycleId: 'p', slotId: 's', clubId: 'c1', kitId: 'k1', ready: '2027-01-20', meeting: '2027-02-01', due: '2027-02-08', locked: false, ...changes });
  const day = '2026-12-14';
  assert.equal(blockedByLoan(loan, meeting({}), 7, day), false);
  assert.equal(blockedByLoan(loan, meeting({ ready: '2027-01-17' }), 7, day), true, 'the turnaround buffer counts');
  assert.equal(blockedByLoan(loan, meeting({ ready: '2026-12-01', id: 'loan' }), 7, day), false, 'the loan itself is not a conflict');
  assert.equal(blockedByLoan(loan, meeting({ ready: '2026-12-05', clubId: 'c2' }), 7, day), false, 'the same loan in another plan is not a conflict');
  assert.equal(blockedByLoan(loan, meeting({ ready: '2026-10-01', due: '2026-11-01' }), 7, day), false, 'it ended before the loan');
  assert.equal(blockedByLoan(loan, meeting({}), 7, '2027-01-15'), true, 'an overdue kit is not back yet');
  assert.equal(blockedByLoan(null, meeting({}), 7, day), true, 'a kit that is out with no known return date is blocked');
});
