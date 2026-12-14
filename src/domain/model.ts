export type Role = 'admin' | 'staff' | 'member';
export type KitStatus = 'available' | 'reserved' | 'out' | 'inspection' | 'unavailable';
export type Mark = 'selected' | 'read' | 'wont';

export interface Person {
  id: string;
  name: string;
  role: Role;
  revision: number;
  firebaseManaged?: boolean;
}

export interface Membership {
  personId: string;
  clubId: string;
  leader: boolean;
}

export interface Title {
  id: string;
  name: string;
  author: string;
  isbn: string;
  pages: number;
  genres: string;
  labelIds: string[];
  notes: string;
  largePrint: boolean;
  audio: boolean;
  coverUrl?: string | null;
  publisher?: string | null;
  synopsis?: string | null;
  datePublished?: string | null;
  binding?: string | null;
  language?: string | null;
}

export interface Kit {
  id: string;
  titleId: string;
  barcode: string;
  branch: string;
  copies: number;
  extras: string;
  components: string[];
  status: KitStatus;
  labelIds: string[];
  // Who has a kit that is out, as recorded at pickup. Staff only.
  loan?: KitLoan | null;
}

// The club and dates are null when the kit was picked up without a matching assignment.
export interface KitLoan {
  clubId: string | null;
  ready: string | null;
  due: string | null;
  assignmentId: string | null;
}

export interface KitLabel {
  id: string;
  category: 'genre' | 'vibe';
  name: string;
  revision: number;
}

export type MeetingWeekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type MeetingOccurrence = 1 | 2 | 3 | 4 | -1;

export interface Club {
  id: string;
  name: string;
  branch: string;
  leaderId: string;
  size: number;
  cadence: 1 | 2;
  meetingWeekday: MeetingWeekday;
  meetingOccurrence: MeetingOccurrence;
  pickupOffsetDays: number;
  skipMonths: number;
  pickup: 'pickup' | 'delivery';
  address: string;
  history: string[];
  revision: number;
  membershipRevision: number;
}

export interface Ballot {
  cycleId: string;
  clubId: string;
  personId: string;
  marks: Record<string, Mark>;
  ranking: string[];
  revision: number;
}

export interface Slot {
  id: string;
  clubId: string;
  month: string;
  meeting: string | null;
}

// What people see as a plan. See plans.ts.
export interface Cycle {
  id: string;
  name: string;
  // The last day members can vote. Null until voting is first opened.
  deadline: string | null;
  startsOn: string;
  endsOn: string;
  active: boolean;
  votingOpen: boolean;
  // Has been active at some point, including now.
  wasActive: boolean;
  slots: Slot[];
  finalized: Record<string, string[]>;
  revision: number;
}

export interface Assignment {
  id: string;
  cycleId: string;
  slotId: string;
  clubId: string;
  kitId: string;
  ready: string;
  meeting: string;
  due: string;
  locked: boolean;
}

export interface Event {
  id: string;
  kitId: string;
  action: 'reserved' | 'picked up' | 'delivered' | 'returned' | 'inspected' | 'resolved';
  at: string;
  notes: string;
  returnedCopies?: number;
  missingComponents?: string[];
}

export interface Library {
  name: string;
  branches: string[];
  loanDays: number;
  bufferDays: number;
  revision: number;
}

// Archived clubs and plans are hidden everywhere else; staff can restore them or, once
// archived, delete them permanently.
export type ArchivedClub = { id: string; name: string; branch: string; archivedAt: string; archivedBy: string | null; revision: number };
export type ArchivedCycle = { id: string; name: string; wasActive: boolean; archivedAt: string; archivedBy: string | null; revision: number };

// Saved staff changes to a plan that are not part of it yet.
export type PlanDraft = { cycleId: string; updatedAt: string; meetings: number; assigned: number };

export interface Data {
  version: 1;
  library: Library;
  people: Person[];
  memberships: Membership[];
  titles: Title[];
  kits: Kit[];
  kitLabels: KitLabel[];
  clubs: Club[];
  cycles: Cycle[];
  ballots: Ballot[];
  assignments: Assignment[];
  events: Event[];
  selectedPersonId: string;
  archivedClubs?: ArchivedClub[];
  archivedCycles?: ArchivedCycle[];
  planDrafts?: PlanDraft[];
}
