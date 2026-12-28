import { addDays, today, validDate } from './dates';
import { lastDayOfMonth, shiftMonth } from './cycle-overview';
import { id } from './logic';
import { cadenceLabel, skipMonthsLabel, validSkipMonths } from './cadence';
import { isPickupOffset, meetingOccurrences, meetingRuleLabel, meetingWeekdays, pickupOffsetLabel } from './meeting-rule';
import type { Club, MeetingOccurrence, MeetingWeekday, Slot } from './model';
import { planDates, ruleSlots } from './plans';
import type { LibrarySetup } from '../state/api';

// A library being set up. Numbers stay as typed until they are checked.
export type SetupBook = { key: string; name: string; author: string; isbn: string; copies: string; branch: string; pages?: number; genres?: string; coverUrl?: string };
export type SetupClub = {
  id: string; name: string; size: string; branch: string; meetingWeekday: MeetingWeekday; meetingOccurrence: MeetingOccurrence;
  // An address means kits are delivered there. Otherwise the club picks them up.
  cadence: Club['cadence']; pickupOffsetDays: number; skipMonths: number; address: string;
};
export type SetupPlan = { wanted: boolean; name: string; startMonth: string; endMonth: string; openVoting: boolean; deadline: string };
export type SetupDraft = {
  requestId: string;
  // Sent at least once, so the library may already exist.
  submitted: boolean;
  step: number;
  name: string;
  branches: string[];
  loanDays: string;
  bufferDays: string;
  books: SetupBook[];
  clubs: SetupClub[];
  plan: SetupPlan;
};

// Where an account's unfinished setup is kept on this device.
export const setupStorageKey = (uid: string) => `library-setup:${uid}`;

export const setupSteps = ['Your library', 'Books', 'Clubs', 'Dates and voting', 'Review'] as const;

// The same limits as server/src/routes/library-services.js.
export const setupLimits = { branches: 100, books: 100, clubs: 50, count: 10000, days: 365, text: 200, longText: 2000 };
export const clubDefaults = { cadence: 1, pickupOffsetDays: -7, skipMonths: 0, address: '' } satisfies Partial<SetupClub>;
const lendingDefaults = { loanDays: '28', bufferDays: '3' };

export function newSetup(day = today(), requestId = id()): SetupDraft {
  // Leaves time to vote before the first meeting.
  const startMonth = shiftMonth(day.slice(0, 7), 2);
  return {
    requestId, submitted: false, step: 0, name: '', branches: [''], ...lendingDefaults, books: [], clubs: [],
    plan: { wanted: true, name: `${startMonth.slice(0, 4)} book clubs`, startMonth, endMonth: shiftMonth(startMonth, 11), openVoting: true, deadline: addDays(day, 30) },
  };
}

// Nothing has been entered yet.
export const isBlankSetup = (draft: SetupDraft) => !draft.submitted && draft.step === 0 && !draft.name.trim() && !branchNames(draft).length && !draft.books.length && !draft.clubs.length;

// A draft saved on this device, or null if it can't be used.
export function readSetup(value: string | null): SetupDraft | null {
  const object = (item: unknown): item is Record<string, unknown> => typeof item === 'object' && item !== null && !Array.isArray(item);
  const texts = (item: Record<string, unknown>, ...keys: string[]) => keys.every((key) => typeof item[key] === 'string');
  let draft: unknown;
  try { draft = JSON.parse(value ?? 'null'); } catch { return null; }
  if (!object(draft)) return null;
  // Setups saved before these could be chosen don't have them.
  draft = { ...lendingDefaults, ...draft,
    books: Array.isArray(draft.books) ? draft.books.map((book) => object(book) ? { branch: '', ...book } : book) : null,
    clubs: Array.isArray(draft.clubs) ? draft.clubs.map((club) => object(club) ? { ...clubDefaults, ...club } : club) : null };
  if (!object(draft) || !texts(draft, 'requestId', 'name', 'loanDays', 'bufferDays') || typeof draft.submitted !== 'boolean' ||
    !Number.isInteger(draft.step) || !setupSteps[draft.step as number] ||
    !Array.isArray(draft.branches) || !draft.branches.length || !draft.branches.every((branch) => typeof branch === 'string') ||
    !Array.isArray(draft.books) || !draft.books.every((book) => object(book) && texts(book, 'key', 'name', 'author', 'isbn', 'copies', 'branch')) ||
    !Array.isArray(draft.clubs) || !draft.clubs.every((club) => object(club) && texts(club, 'id', 'name', 'size', 'branch', 'address') &&
      (club.cadence === 1 || club.cadence === 2) && isPickupOffset(club.pickupOffsetDays) && validSkipMonths(club.skipMonths) &&
      meetingWeekdays.some((day) => day.value === club.meetingWeekday) && meetingOccurrences.some((item) => item.value === club.meetingOccurrence)) ||
    !object(draft.plan) || !texts(draft.plan, 'name', 'startMonth', 'endMonth', 'deadline') ||
    typeof draft.plan.wanted !== 'boolean' || typeof draft.plan.openVoting !== 'boolean') return null;
  return draft as SetupDraft;
}

export const branchNames = (draft: SetupDraft) => draft.branches.map((branch) => branch.trim()).filter(Boolean);
// Branches can be renamed after a club or book chose one, so a missing branch falls back to the first.
export function chosenBranch(draft: SetupDraft, item: { branch: string }): string {
  const branches = branchNames(draft);
  return branches.includes(item.branch) ? item.branch : branches[0] ?? '';
}
export const hasPlan = (draft: SetupDraft) => draft.plan.wanted && draft.clubs.length > 0;
export const opensVoting = (draft: SetupDraft) => hasPlan(draft) && draft.books.length > 0 && draft.plan.openVoting;

export const wholeNumber = (value: string, min: number, max: number) => /^\d+$/.test(value.trim()) && Number(value) >= min && Number(value) <= max;
const isMonth = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

// What has to be put right before leaving a step, or an empty string.
export function stepProblem(draft: SetupDraft, step: number, day = today()): string {
  if (step === 0) {
    const branches = branchNames(draft);
    if (!draft.name.trim()) return 'Enter your library’s name.';
    if (!branches.length) return 'Enter at least one branch. If you only have one building, use its name.';
    if (new Set(branches.map((branch) => branch.toLowerCase())).size !== branches.length) return 'Two branches have the same name.';
    if (!wholeNumber(draft.loanDays, 1, setupLimits.days)) return `Enter a loan length from 1 to ${setupLimits.days} days.`;
    if (!wholeNumber(draft.bufferDays, 0, setupLimits.days)) return `Enter 0 to ${setupLimits.days} days between loans.`;
  }
  if (step === 1) {
    const book = draft.books.find((item) => !wholeNumber(item.copies, 1, setupLimits.count));
    if (book) return `Enter how many copies of ${book.name} you have.`;
  }
  if (step === 2) {
    if (draft.clubs.some((club) => !club.name.trim())) return 'Give each club a name, or remove it.';
    const names = draft.clubs.map((club) => club.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) return 'Two clubs have the same name.';
    const club = draft.clubs.find((item) => !wholeNumber(item.size, 1, setupLimits.count));
    if (club) return `Enter how many people are in ${club.name.trim()}.`;
  }
  if (step === 3 && hasPlan(draft)) {
    const { name, startMonth, endMonth, deadline } = draft.plan;
    if (!name.trim()) return 'Enter a name for these dates.';
    if (!isMonth(startMonth) || !isMonth(endMonth)) return 'Choose the first and last month.';
    if (endMonth < startMonth) return 'The last month must be the same as the first, or after it.';
    if (endMonth > shiftMonth(startMonth, 23)) return 'Choose two years or less.';
    if (opensVoting(draft)) {
      if (!validDate(deadline) || deadline < day) return 'Choose a voting deadline that is today or later.';
      if (deadline >= lastDayOfMonth(endMonth)) return 'Voting must end before the last month does.';
    }
  }
  return '';
}

// The meetings each club would have. Their IDs never change, so sending the same setup twice creates it once.
export function setupSlots(draft: SetupDraft): Slot[] {
  if (!hasPlan(draft)) return [];
  const clubs = draft.clubs.map((club) => ({ ...club, size: Number(club.size), leaderId: '', pickup: 'pickup', history: [], revision: 1, membershipRevision: 0 }) satisfies Club);
  return ruleSlots(planDates(draft.plan.startMonth, draft.plan.endMonth), clubs, () => '').map((slot) => ({ ...slot, id: `${slot.clubId}.${slot.month}` }));
}

export function setupRequest(draft: SetupDraft): LibrarySetup {
  const { plan } = draft;
  return {
    requestId: draft.requestId, name: draft.name.trim(), branches: branchNames(draft), loanDays: Number(draft.loanDays), bufferDays: Number(draft.bufferDays),
    titles: draft.books.map(({ key: _key, copies, ...book }) => ({ ...book, copies: Number(copies), branch: chosenBranch(draft, book) })),
    clubs: draft.clubs.map((club) => ({ id: club.id, name: club.name.trim(), size: Number(club.size), branch: chosenBranch(draft, club),
      meetingWeekday: club.meetingWeekday, meetingOccurrence: club.meetingOccurrence, cadence: club.cadence, pickupOffsetDays: club.pickupOffsetDays,
      skipMonths: club.skipMonths, address: club.address.trim() })),
    plan: hasPlan(draft) ? { name: plan.name.trim(), ...planDates(plan.startMonth, plan.endMonth), openVoting: opensVoting(draft),
      deadline: opensVoting(draft) ? plan.deadline : null, slots: setupSlots(draft) } : null,
  };
}

export const clubRules = (club: SetupClub) => [
  `pickup ${club.pickupOffsetDays ? pickupOffsetLabel(club.pickupOffsetDays) : 'on the day of the previous meeting'}`,
  ...(club.skipMonths ? [skipMonthsLabel(club.skipMonths)] : []),
  ...(club.address.trim() ? [`delivered to ${club.address.trim()}`] : []),
].join(' · ');
export const clubSummary = (draft: SetupDraft, club: SetupClub) => [chosenBranch(draft, club),
  club.cadence === 2 ? `${cadenceLabel(2)} from the ${meetingRuleLabel(club)}` : `${meetingRuleLabel(club)} of the month`, `${club.size} people`, clubRules(club)].join(' · ');
