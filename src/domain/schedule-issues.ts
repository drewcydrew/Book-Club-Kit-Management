import { clashGap, describeIssue, formatDay, type AssignmentIssue } from './assignment-issue';
import { assignmentIssues } from './logic';
import type { Cycle, Data } from './model';

// One problem for staff to fix. A clash between two loans is one problem, even though both meetings have it.
export type ScheduleConflict = {
  key: string;
  titleId: string | null;
  title: string;
  // The affected meetings in this cycle, earliest pickup first.
  meetings: { slotId: string; clubId: string; month: string; ready: string }[];
  // A few words for a list, and the full sentence.
  summary: string;
  detail: string;
};

const nameOf = (items: readonly { id: string; name: string }[], id: string, fallback: string) => items.find((item) => item.id === id)?.name ?? fallback;
const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

function conflictKey(issue: AssignmentIssue, slotId: string): string {
  switch (issue.kind) {
    case 'loanClash':
      return ['clash', issue.kitId, ...[`${issue.clubId}@${issue.ready}`, `${issue.otherClubId}@${issue.otherReady}`].sort()].join('|');
    case 'titleRepeated':
      return ['repeated', issue.clubId, issue.titleId].join('|');
    default:
      return [issue.kind, slotId].join('|');
  }
}

export function summarizeIssue(data: Data, issue: AssignmentIssue, clubId: string): string {
  const club = (id: string) => nameOf(data.clubs, id, 'Another club');
  const own = club(clubId);
  switch (issue.kind) {
    case 'loanClash': {
      const thisFirst = issue.due <= issue.otherDue;
      const route = `${club(thisFirst ? issue.clubId : issue.otherClubId)} → ${club(thisFirst ? issue.otherClubId : issue.clubId)}`;
      const gap = clashGap(issue);
      if (gap < 0) return `${route} · collected ${days(-gap)} before it is back`;
      const needs = data.library.bufferDays > 0 ? `, needs more than ${data.library.bufferDays}${gap === 0 ? ' days' : ''}` : '';
      return `${route} · ${gap === 0 ? 'same day' : days(gap)}${needs}`;
    }
    case 'mismatch': return `${own} · no longer matches its meeting`;
    case 'invalidDates': return `${own} · dates are not valid`;
    case 'kitUnavailable': return `${own} · kit is in inspection or unavailable`;
    case 'kitOnLoan': return `${own} · kit is still out on loan`;
    case 'loanDatesUnknown': return `${own} · loan dates are not valid`;
    case 'alreadyRead': return `${own} · already read`;
    case 'titleRepeated': return `${own} · scheduled more than once`;
    case 'meetingTaken': return `${own} · two books for one meeting`;
    case 'longLoan': return `${own} · loan is ${days(issue.days)}`;
    case 'pastMeeting': return `${own} · meeting was on ${formatDay(issue.meeting)}`;
    case 'inCirculation': return `${own} · kit already collected`;
  }
}

// Every problem in a cycle's schedule, sorted by title and then by date.
export function scheduleConflicts(data: Data, cycle: Cycle): ScheduleConflict[] {
  const months = new Map(cycle.slots.map((slot) => [slot.id, slot.month]));
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const conflicts = new Map<string, ScheduleConflict>();
  for (const assignment of data.assignments) {
    if (assignment.cycleId !== cycle.id) continue;
    const meeting = { slotId: assignment.slotId, clubId: assignment.clubId, month: months.get(assignment.slotId) ?? assignment.meeting.slice(0, 7), ready: assignment.ready };
    for (const issue of assignmentIssues(data, assignment, data.assignments, kits)) {
      const key = conflictKey(issue, assignment.slotId);
      const existing = conflicts.get(key);
      if (existing) {
        if (!existing.meetings.some((item) => item.slotId === meeting.slotId)) existing.meetings.push(meeting);
        continue;
      }
      const titleId = kits.get(assignment.kitId)?.titleId ?? null;
      conflicts.set(key, { key, titleId, title: nameOf(data.titles, titleId ?? '', 'Unavailable title'), meetings: [meeting],
        summary: summarizeIssue(data, issue, assignment.clubId), detail: describeIssue(data, issue) });
    }
  }
  for (const conflict of conflicts.values()) conflict.meetings.sort((a, b) => a.ready.localeCompare(b.ready) || a.slotId.localeCompare(b.slotId));
  return [...conflicts.values()].sort((a, b) => a.title.localeCompare(b.title) || a.meetings[0].ready.localeCompare(b.meetings[0].ready) || a.key.localeCompare(b.key));
}
