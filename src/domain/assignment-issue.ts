import { daysBetween } from './dates';
import type { Cycle, Data } from './model';

// Structured schedule problems. The server and the client both produce these; describeIssue turns one into a sentence
// a librarian can act on, using names rather than internal IDs.
export type AssignmentIssue =
  | { kind: 'mismatch' }
  | { kind: 'invalidDates' }
  | { kind: 'kitUnavailable'; kitId: string }
  | { kind: 'kitOnLoan'; kitId: string }
  | { kind: 'loanDatesUnknown'; kitId: string }
  | { kind: 'alreadyRead'; clubId: string; titleId: string }
  | { kind: 'titleRepeated'; clubId: string; titleId: string }
  | { kind: 'meetingTaken' }
  | { kind: 'loanClash'; kitId: string; clubId: string; ready: string; due: string;
      otherClubId: string; otherCycleId: string; otherReady: string; otherDue: string }
  | { kind: 'longLoan'; days: number; loanDays: number; bufferDays: number }
  // Changes to the live schedule that members or circulation may already rely on.
  | { kind: 'pastMeeting'; meeting: string; removed: boolean }
  | { kind: 'inCirculation'; kitId: string; removed: boolean };

export type LoanClashIssue = Extract<AssignmentIssue, { kind: 'loanClash' }>;

const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return `${date} ${shortMonths[month - 1]} ${year}`;
}

export function formatMonth(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return `${monthNames[number - 1]} ${year}`;
}

export function meetingLabel(data: Data, cycle: Cycle, slotId: string): string {
  const slot = cycle.slots.find((item) => item.id === slotId);
  if (!slot) return 'A meeting';
  const club = data.clubs.find((item) => item.id === slot.clubId);
  return `${club?.name ?? 'A club'} (${formatMonth(slot.month)})`;
}

const clubName = (data: Data, clubId: string) => data.clubs.find((item) => item.id === clubId)?.name ?? 'Another club';
const titleName = (data: Data, titleId: string) => data.titles.find((item) => item.id === titleId)?.name ?? 'this book';
const kitTitle = (data: Data, kitId: string) => titleName(data, data.kits.find((item) => item.id === kitId)?.titleId ?? '');
const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

// Days from one club returning a book to the other club collecting it. Negative means the pickup is before the return.
export function clashGap(issue: LoanClashIssue): number {
  const thisReturnsFirst = issue.due <= issue.otherDue;
  return thisReturnsFirst ? daysBetween(issue.due, issue.otherReady) : daysBetween(issue.otherDue, issue.ready);
}

export function describeGap(gap: number): string {
  if (gap < 0) return `Its best kit still overlaps: a club collects it ${days(-gap)} before it is back.`;
  if (gap === 0) return 'Its best kit is returned on the day the next club collects it.';
  return `Its best kit is returned ${days(gap)} before the next club collects it.`;
}

export function describeIssue(data: Data, issue: AssignmentIssue): string {
  switch (issue.kind) {
    case 'mismatch':
      return 'This meeting no longer matches its club, book or dates. Clear the assignment and choose the book again.';
    case 'invalidDates':
      return 'The pickup, meeting or return date is not valid.';
    case 'kitUnavailable':
      return `"${kitTitle(data, issue.kitId)}" is in inspection or unavailable, so it cannot be lent.`;
    case 'kitOnLoan':
      return `"${kitTitle(data, issue.kitId)}" is still out on loan and will not be back in time for this pickup.`;
    case 'loanDatesUnknown':
      return `The loan dates for "${kitTitle(data, issue.kitId)}" are invalid, so this cannot be checked.`;
    case 'alreadyRead':
      return `${clubName(data, issue.clubId)} has already read "${titleName(data, issue.titleId)}".`;
    case 'titleRepeated':
      return `${clubName(data, issue.clubId)} already has "${titleName(data, issue.titleId)}" in this schedule.`;
    case 'meetingTaken':
      return 'Another book is already assigned to this meeting.';
    case 'loanClash': {
      const thisClub = clubName(data, issue.clubId);
      const otherClub = clubName(data, issue.otherClubId);
      const thisReturnsFirst = issue.due <= issue.otherDue;
      const returnClub = thisReturnsFirst ? thisClub : otherClub;
      const nextClub = thisReturnsFirst ? otherClub : thisClub;
      const returnDay = thisReturnsFirst ? issue.due : issue.otherDue;
      const nextPickup = thisReturnsFirst ? issue.otherReady : issue.ready;
      const gap = clashGap(issue);
      const title = kitTitle(data, issue.kitId);
      if (gap < 0) {
        return `${returnClub} is due to return "${title}" on ${formatDay(returnDay)}, but ${nextClub} is due to collect it on ${formatDay(nextPickup)}, before it is back.`;
      }
      const timing = gap === 0 ? 'the same day' : `only ${days(gap)} before`;
      const buffer = data.library.bufferDays > 0 ? ` The library needs more than ${days(data.library.bufferDays)} between loans for cleaning and checking.` : '';
      return `${returnClub} returns "${title}" on ${formatDay(returnDay)}, ${timing} ${nextClub} collects it on ${formatDay(nextPickup)}.${buffer}`;
    }
    case 'longLoan': {
      const gap = issue.bufferDays > 0 ? ` plus the ${days(issue.bufferDays)} cleaning and checking gap` : '';
      return `The loan from pickup to return is ${issue.days} days, longer than the ${days(issue.loanDays)} loan period${gap}.`;
    }
    case 'pastMeeting':
      return `This meeting already took place on ${formatDay(issue.meeting)}. ${issue.removed ? 'Removing' : 'Changing'} it rewrites the club's record of what it read.`;
    case 'inCirculation':
      return `"${kitTitle(data, issue.kitId)}" has already been collected for this meeting. ${issue.removed ? 'Removing' : 'Changing'} the assignment won't recall the kit; arrange its return with the club.`;
  }
}
