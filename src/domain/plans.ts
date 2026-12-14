import { formatDay } from './assignment-issue';
import { cadenceMonths } from './cadence';
import { lastDayOfMonth, shiftMonth } from './cycle-overview';
import { id } from './logic';
import type { Club, Cycle, Slot } from './model';

// Plans are stored as cycles. At most one is active, which members see in Schedule, and at most
// one is open for voting, which they see in Preferences. One plan can be both.
type PlanFlags = Pick<Cycle, 'active' | 'votingOpen'>;
export type PlanBadge = { text: string; tone: 'success' | 'info' | 'warning' | 'neutral' };

export const votingPlan = (plans: readonly Cycle[]) => plans.find((plan) => plan.votingOpen);

// The active plan, then the one open for voting, then the newest.
export function sortPlans(plans: readonly Cycle[]): Cycle[] {
  const rank = (plan: PlanFlags) => plan.active ? 0 : plan.votingOpen ? 1 : 2;
  return [...plans].sort((a, b) => rank(a) - rank(b) || b.startsOn.localeCompare(a.startsOn) || b.endsOn.localeCompare(a.endsOn) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export function planBadges(plan: PlanFlags & Pick<Cycle, 'deadline'>, day: string): PlanBadge[] {
  const badges: PlanBadge[] = [];
  if (plan.active) badges.push({ text: 'Active', tone: 'success' });
  if (plan.votingOpen) badges.push(plan.deadline && day > plan.deadline
    ? { text: 'Voting deadline passed', tone: 'warning' }
    : { text: plan.deadline ? `Voting until ${formatDay(plan.deadline)}` : 'Voting open', tone: 'info' });
  return badges;
}

// For lists, files and anywhere else without room for badges.
export function planStatusText(plan: PlanFlags): string {
  return plan.active ? plan.votingOpen ? 'Active, open for voting' : 'Active' : plan.votingOpen ? 'Open for voting' : 'Not active';
}

export function monthSpan(plan: Pick<Cycle, 'startsOn' | 'endsOn'>): number {
  const index = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
  return index(plan.endsOn) - index(plan.startsOn) + 1;
}

export function planDates(startMonth: string, endMonth: string): Pick<Cycle, 'startsOn' | 'endsOn'> {
  return { startsOn: `${startMonth}-01`, endsOn: lastDayOfMonth(endMonth) };
}

// The months straight after a plan, for as many months as it covers.
export function nextMonths(plan: Pick<Cycle, 'startsOn' | 'endsOn'>): { startMonth: string; endMonth: string } {
  const startMonth = shiftMonth(plan.endsOn.slice(0, 7), 1);
  return { startMonth, endMonth: shiftMonth(startMonth, monthSpan(plan) - 1) };
}

// A meeting for every month each club meets in, from the club's own meeting rule. Dates are
// set later, when a schedule is generated.
export function ruleSlots(dates: Pick<Cycle, 'startsOn' | 'endsOn'>, clubs: readonly Club[], makeId: () => string = id): Slot[] {
  return clubs.flatMap((club) => cadenceMonths(dates, club).map((month) => ({ id: makeId(), clubId: club.id, month, meeting: null })));
}
