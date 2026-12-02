import { type AssignmentIssue, describeIssue, meetingLabel } from './assignment-issue';
import type { Cycle, Data } from './model';

export function scheduleWarning(data: Data, cycle: Cycle, warning: { slotId: string; issue: AssignmentIssue }): string {
  return `${meetingLabel(data, cycle, warning.slotId)}: ${describeIssue(data, warning.issue)}`;
}
