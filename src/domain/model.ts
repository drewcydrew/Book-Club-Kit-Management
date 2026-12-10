export type Role = 'admin' | 'staff' | 'member';
export type CycleStatus = 'open' | 'collecting' | 'drafted' | 'published';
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

export interface Cycle {
  id: string;
  name: string;
  deadline: string;
  startsOn: string;
  endsOn: string;
  status: CycleStatus;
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

// Archived clubs and cycles are hidden everywhere else; staff can restore them or, once
// archived, delete them permanently.
export type ArchivedClub = { id: string; name: string; branch: string; archivedAt: string; archivedBy: string | null; revision: number };
export type ArchivedCycle = { id: string; name: string; status: Cycle['status']; archivedAt: string; archivedBy: string | null; revision: number };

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
}
