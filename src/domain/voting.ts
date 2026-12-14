import { formatDay } from './assignment-issue';
import type { Cycle } from './model';

export interface VotingStatus {
  open: boolean;
  label: string;
  detail: string;
}

// Choices can be changed only on the plan open for voting, up to and including its deadline.
export function votingStatus(plan: Pick<Cycle, 'votingOpen' | 'deadline'>, day: string): VotingStatus {
  if (!plan.votingOpen || !plan.deadline) {
    return { open: false, label: 'Voting is closed', detail: 'Members can’t change their choices on this plan unless voting is opened in Admin.' };
  }
  if (day > plan.deadline) {
    return { open: false, label: 'Voting is closed', detail: `The deadline was ${formatDay(plan.deadline)}.` };
  }
  const daysLeft = Math.round((Date.parse(`${plan.deadline}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  const remaining = daysLeft === 0 ? 'closes today' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`;
  return { open: true, label: 'Voting is open', detail: `Closes ${formatDay(plan.deadline)} · ${remaining}` };
}
