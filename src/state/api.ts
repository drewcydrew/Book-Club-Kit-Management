import type { ArchivedClub, ArchivedCycle, Assignment, Ballot, Club, Cycle, Event, Kit, KitLabel, KitLoan, Library, Mark, Membership, Person, PlanDraft, Slot, Title } from '../domain/model';
import type { AssignmentIssue } from '../domain/assignment-issue';
import type { DraftPayload } from '../domain/schedule-draft';
import type { ScheduleChange } from '../domain/schedule-diff';

export type SharedTitle = Title & { revision: number };
export type SharedKit = Kit & { revision: number };
export type SharedClub = Omit<Club, 'leaderId' | 'history' | 'membershipRevision'>;
export type ClubKit = { clubId: string; kitId: string };
export type ClubHistory = { clubId: string; titles: string[] };
export type MembershipRevision = { clubId: string; revision: number };
export type SharedData = {
  people: Person[];
  memberships: Membership[];
  membershipRevisions: MembershipRevision[];
  cycles: Cycle[];
  ballots: Ballot[];
  assignments: Assignment[];
  library: Library;
  events: Event[];
  history: ClubHistory[];
  titles: SharedTitle[];
  kits: SharedKit[];
  kitLabels: KitLabel[];
  clubs: SharedClub[];
  links: ClubKit[];
  // Staff views only: Clubs lists archived clubs, Admin lists archived plans and saved drafts.
  archivedClubs?: ArchivedClub[];
  archivedCycles?: ArchivedCycle[];
  planDrafts?: PlanDraft[];
};

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

let tokenProvider: (() => Promise<string | null>) | null = null;
let onUnauthorized: ((token: string) => void) | null = null;
// What a device sends when no account is signed in: a member's session from a club code, or a guest's demo.
let deviceSession: { kind: 'Member' | 'Guest'; token: string; onEnded: (message: string) => void } | null = null;
let libraryServiceId = '';
export function setApiDeviceSession(session: typeof deviceSession): void { deviceSession = session; }
export function setApiLibraryService(id: string): void { libraryServiceId = id; }
export function setApiAuthentication(provider: (() => Promise<string | null>) | null, unauthorized: ((token: string) => void) | null): void {
  tokenProvider = provider;
  onUnauthorized = unauthorized;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function isString(value: unknown): value is string { return typeof value === 'string'; }
function isNumber(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value); }
function isStringArray(value: unknown): value is string[] { return Array.isArray(value) && value.every(isString); }
function isNullableString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || isString(value);
}
function isTitle(value: unknown): value is SharedTitle {
  return isObject(value) && isString(value.id) && isString(value.name) && isString(value.author) &&
    isString(value.isbn) && isNumber(value.pages) && isString(value.genres) && isStringArray(value.labelIds) && isString(value.notes) &&
    typeof value.largePrint === 'boolean' && typeof value.audio === 'boolean' && isNumber(value.revision) &&
    isNullableString(value.publisher) && isNullableString(value.synopsis) && isNullableString(value.datePublished) &&
    isNullableString(value.binding) && isNullableString(value.language);
}
function isKit(value: unknown): value is SharedKit {
  return isObject(value) && isString(value.id) && isString(value.titleId) && isString(value.barcode) &&
    isString(value.branch) && isNumber(value.copies) && isString(value.extras) && isStringArray(value.components) && isStringArray(value.labelIds) &&
    ['available', 'reserved', 'out', 'inspection', 'unavailable'].includes(String(value.status)) && isNumber(value.revision) &&
    (value.loan === undefined || value.loan === null || isLoan(value.loan));
}
function isLoan(value: unknown): value is KitLoan {
  return isObject(value) && [value.clubId, value.ready, value.due, value.assignmentId].every((item) => item === null || isString(item));
}
function isKitLabel(value: unknown): value is KitLabel {
  return isObject(value) && isString(value.id) && (value.category === 'genre' || value.category === 'vibe') &&
    isString(value.name) && isNumber(value.revision);
}
function isClub(value: unknown): value is SharedClub {
  return isObject(value) && isString(value.id) && isString(value.name) && isString(value.branch) &&
    isNumber(value.size) && (value.cadence === 1 || value.cadence === 2) &&
    isNumber(value.meetingWeekday) && Number.isInteger(value.meetingWeekday) && value.meetingWeekday >= 0 && value.meetingWeekday <= 6 &&
    (value.meetingOccurrence === -1 || value.meetingOccurrence === 1 || value.meetingOccurrence === 2 || value.meetingOccurrence === 3 || value.meetingOccurrence === 4) &&
    isNumber(value.pickupOffsetDays) && Number.isInteger(value.pickupOffsetDays) && value.pickupOffsetDays >= -7 && value.pickupOffsetDays <= 7 &&
    isNumber(value.skipMonths) && Number.isInteger(value.skipMonths) && value.skipMonths >= 0 && value.skipMonths <= 4095 &&
    (value.pickup === 'pickup' || value.pickup === 'delivery') && isString(value.address) && isNumber(value.revision);
}
function isLink(value: unknown): value is ClubKit {
  return isObject(value) && isString(value.clubId) && isString(value.kitId);
}
function isPerson(value: unknown): value is Person {
  return isObject(value) && isString(value.id) && isString(value.name) &&
    (value.role === 'admin' || value.role === 'staff' || value.role === 'member') && isNumber(value.revision) &&
    (value.firebaseManaged === undefined || typeof value.firebaseManaged === 'boolean');
}
function isMembership(value: unknown): value is Membership {
  return isObject(value) && isString(value.personId) && isString(value.clubId) && typeof value.leader === 'boolean';
}
function isMembershipRevision(value: unknown): value is MembershipRevision {
  return isObject(value) && isString(value.clubId) && isNumber(value.revision);
}
function isMark(value: unknown): value is Mark { return value === 'selected' || value === 'read' || value === 'wont'; }
function isMarks(value: unknown): value is Record<string, Mark> {
  return isObject(value) && Object.values(value).every(isMark);
}
function isSlot(value: unknown): boolean {
  return isObject(value) && isString(value.id) && isString(value.clubId) && isString(value.month) &&
    (value.meeting === null || isString(value.meeting));
}
function isStringMap(value: unknown): value is Record<string, string[]> {
  return isObject(value) && Object.values(value).every(isStringArray);
}
function isCycle(value: unknown): value is Cycle {
  return isObject(value) && isString(value.id) && isString(value.name) && (value.deadline === null || isString(value.deadline)) &&
    isString(value.startsOn) && isString(value.endsOn) &&
    typeof value.active === 'boolean' && typeof value.votingOpen === 'boolean' && typeof value.wasActive === 'boolean' && isNumber(value.revision) &&
    Array.isArray(value.slots) && value.slots.every(isSlot) && isStringMap(value.finalized);
}
function isBallot(value: unknown): value is Ballot {
  return isObject(value) && isString(value.cycleId) && isString(value.clubId) && isString(value.personId) &&
    isMarks(value.marks) && isStringArray(value.ranking) && isNumber(value.revision);
}
function isAssignment(value: unknown): value is Assignment {
  return isObject(value) && isString(value.id) && isString(value.cycleId) && isString(value.slotId) &&
    isString(value.clubId) && isString(value.kitId) && isString(value.ready) && isString(value.meeting) &&
    isString(value.due) && typeof value.locked === 'boolean';
}
function isLibrary(value: unknown): value is Library {
  return isObject(value) && isString(value.name) && isStringArray(value.branches) &&
    isNumber(value.loanDays) && isNumber(value.bufferDays) && isNumber(value.revision);
}
function isEvent(value: unknown): value is Event {
  return isObject(value) && isString(value.id) && isString(value.kitId) &&
    ['reserved', 'picked up', 'delivered', 'returned', 'inspected', 'resolved'].includes(String(value.action)) &&
    isString(value.at) && isString(value.notes) &&
    (value.returnedCopies === undefined || isNumber(value.returnedCopies)) &&
    (value.missingComponents === undefined || isStringArray(value.missingComponents));
}
function isHistory(value: unknown): value is ClubHistory {
  return isObject(value) && isString(value.clubId) && isStringArray(value.titles);
}

async function request(path: string, method = 'GET', body?: unknown, revision?: number, signal?: AbortSignal): Promise<unknown> {
  const serviceId = libraryServiceId;
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (!configured) throw new Error('EXPO_PUBLIC_API_URL is not configured.');
  let base: URL;
  try { base = new URL(configured); } catch { throw new Error('EXPO_PUBLIC_API_URL must be an absolute URL.'); }
  if (!['http:', 'https:'].includes(base.protocol)) throw new Error('EXPO_PUBLIC_API_URL must use HTTP or HTTPS.');
  const sentAs = deviceSession;
  const token = tokenProvider ? await tokenProvider() : null;
  const credential = token ? `Bearer ${token}` : sentAs ? `${sentAs.kind} ${sentAs.token}` : null;
  if (credential && base.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
    throw new Error('Signing in requires an HTTPS API URL.');
  }
  let response: Response;
  try {
    response = await fetch(`${configured.replace(/\/+$/, '')}${path}`, {
      method,
      signal,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(revision === undefined ? {} : { 'If-Match': String(revision) }), ...(credential ? { Authorization: credential } : {}), ...(serviceId ? { 'X-Library-Service-Id': serviceId } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch { throw new Error('Unable to reach the shared-data server. Check your connection and API URL.'); }
  if (response.status === 204) return null;
  let value: unknown;
  try { value = await response.json(); } catch { throw new Error(`Server returned an invalid response (HTTP ${response.status}).`); }
  if (!response.ok) {
    if (response.status === 401 && token) onUnauthorized?.(token);
    const message = isObject(value) && typeof value.error === 'string' ? value.error : `Request failed (HTTP ${response.status}).`;
    if (response.status === 401 && !token && sentAs && deviceSession === sentAs) sentAs.onEnded(message);
    throw new ApiError(message, response.status);
  }
  return value;
}

// demo: a practice library only this account or guest can open, with made-up clubs and people.
export type LibraryService = { id: string; name: string; demo?: boolean };
export type LibrarySetup = {
  requestId: string;
  name: string;
  branches: string[];
  loanDays: number;
  bufferDays: number;
  titles: { name: string; author: string; isbn: string; copies: number; branch: string; pages?: number; genres?: string; coverUrl?: string }[];
  clubs: { id: string; name: string; branch: string; size: number; meetingWeekday: number; meetingOccurrence: number;
    cadence: number; pickupOffsetDays: number; skipMonths: number; address: string }[];
  plan: { name: string; startsOn: string; endsOn: string; openVoting: boolean; deadline: string | null; slots: Slot[] } | null;
};
// A library just set up, with each club's code to share.
export type CreatedLibrary = LibraryService & { clubs: { id: string; name: string; code: string }[] };
export type ServiceDeletionPreview = {
  service: LibraryService;
  counts: Record<string, number>;
  token: string;
};
function isLibraryService(value: unknown): value is LibraryService {
  return isObject(value) && isString(value.id) && isString(value.name) && (value.demo === undefined || typeof value.demo === 'boolean');
}
function isCountMap(value: unknown): value is Record<string, number> {
  return isObject(value) && Object.values(value).every((count) => typeof count === 'number' && Number.isSafeInteger(count) && count >= 0);
}
export async function loadLibraryServices(): Promise<LibraryService[]> {
  const value = await request('/api/library-services');
  if (!Array.isArray(value) || !value.every(isLibraryService)) throw new Error('Server returned invalid library services.');
  return value;
}
// Opens a demo library for someone without an account. The token is their only way back to it.
export async function startGuestDemo(): Promise<string> {
  const value = await request('/api/demo-sessions', 'POST', {});
  if (!isObject(value) || !isString(value.token)) throw new Error('Server returned an invalid demo.');
  return value.token;
}
export async function endGuestDemo(): Promise<void> { await request('/api/demo-session', 'DELETE'); }
// The account's demo library, made if needed.
export async function openDemoLibrary(): Promise<LibraryService> {
  return requireDemo(await request('/api/demo-library', 'POST', {}));
}
// Replaces the demo with a fresh one, dated from today.
export async function restartDemoLibrary(): Promise<LibraryService> {
  return requireDemo(await request('/api/demo-library/restart', 'POST', {}));
}
function requireDemo(value: unknown): LibraryService {
  if (!isObject(value) || !isLibraryService(value.library)) throw new Error('Server returned an invalid library.');
  return value.library;
}
function requireCreated(value: unknown): CreatedLibrary {
  if (!isLibraryService(value) || !('clubs' in value) || !Array.isArray(value.clubs) ||
      !value.clubs.every((club) => isObject(club) && isString(club.id) && isString(club.name) && isString(club.code))) {
    throw new Error('Server returned an invalid library.');
  }
  return value as CreatedLibrary;
}

// Safe to repeat with the same requestId: the library is only created once.
export async function createLibrary(setup: LibrarySetup): Promise<CreatedLibrary> {
  return requireCreated(await request('/api/library-services/setup', 'POST', setup));
}

// The library an earlier setup request created, or null if it didn't create one.
export async function findCreatedLibrary(requestId: string): Promise<CreatedLibrary | null> {
  try { return requireCreated(await request(`/api/library-services/setup/${encodeURIComponent(requestId)}`)); }
  catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export type CodePreview = { kind: 'staff'; library: string } |
  { kind: 'club'; library: string; serviceId: string; club: string; members: { id: string; name: string }[] };
export type JoinedMember = { token: string; service: LibraryService; person: Person; votingOpen: boolean };

export async function previewCode(code: string): Promise<CodePreview> {
  const value = await request('/api/access-codes/preview', 'POST', { code });
  if (isObject(value) && isString(value.library)) {
    if (value.kind === 'staff') return { kind: 'staff', library: value.library };
    if (value.kind === 'club' && isString(value.club) && isString(value.serviceId) && Array.isArray(value.members) &&
        value.members.every((member) => isObject(member) && isString(member.id) && isString(member.name))) return value as CodePreview;
  }
  throw new Error('Server returned an invalid code.');
}
// Joins a club as someone already in it, or as a new member.
export async function joinClub(code: string, who: { personId: string } | { name: string }): Promise<JoinedMember> {
  const value = await request('/api/member-sessions', 'POST', { code, ...who });
  if (!isObject(value) || !isString(value.token) || !isLibraryService(value.service) || !isPerson(value.person) || typeof value.votingOpen !== 'boolean') {
    throw new Error('Server returned an invalid membership. Try again.');
  }
  return { token: value.token, service: value.service, person: value.person, votingOpen: value.votingOpen };
}
export async function joinAnotherClub(code: string): Promise<{ id: string; name: string }> {
  const value = await request('/api/member-session/clubs', 'POST', { code });
  if (!isLibraryService(value)) throw new Error('Server returned an invalid club; refresh to continue.');
  return value;
}
export async function endMemberSession(): Promise<void> { await request('/api/member-session', 'DELETE'); }
// Deletes the member this device is signed in as, with their votes.
export async function deleteMemberDetails(): Promise<void> { await request('/api/member-session/person', 'DELETE'); }

// What deleting the account would do to each of its libraries: only those nobody else can open are deleted.
export type AccountLibrary = { id: string; name: string; demo: boolean; outcome: 'delete' | 'leave' };
export async function loadAccountDeletion(): Promise<AccountLibrary[]> {
  const value = await request('/api/account/deletion');
  if (!isObject(value) || !Array.isArray(value.libraries) || !value.libraries.every((item): item is AccountLibrary =>
    isObject(item) && isString(item.id) && isString(item.name) && typeof item.demo === 'boolean' && (item.outcome === 'delete' || item.outcome === 'leave'))) {
    throw new Error('Server returned an invalid account deletion preview.');
  }
  return value.libraries;
}
// Deletes everything but the sign-in itself. Needs a sign-in from the last few minutes.
export async function deleteAccountData(deleteLibraries: string[]): Promise<void> {
  await request('/api/account', 'DELETE', { acknowledge: true, deleteLibraries });
}
// Links the signed-in account to a library.
export async function redeemStaffCode(code: string): Promise<LibraryService> {
  const value = await request('/api/access-codes/redeem', 'POST', { code });
  if (!isLibraryService(value)) throw new Error('Server returned an invalid library.');
  return value;
}

// A club's code, created on first use. Resetting it signs out everyone who joined with the old one.
export async function loadClubCode(clubId: string, reset = false): Promise<string> {
  const value = await request(`/api/clubs/${encodeURIComponent(clubId)}/access-code`, 'POST', { reset });
  if (!isObject(value) || !isString(value.code)) throw new Error('Server returned an invalid club code.');
  return value.code;
}
export async function createStaffInvite(): Promise<{ code: string; expiresAt: string }> {
  const value = await request('/api/staff-invites', 'POST', {});
  if (!isObject(value) || !isString(value.code) || !isString(value.expiresAt)) throw new Error('Server returned an invalid invite.');
  return { code: value.code, expiresAt: value.expiresAt };
}
export type LibraryAccount = { uid: string; email: string | null; createdAt: string; you: boolean };
export async function loadLibraryAccess(): Promise<LibraryAccount[]> {
  const value = await request('/api/library-access');
  if (!Array.isArray(value) || !value.every((item) => isObject(item) && isString(item.uid) && (item.email === null || isString(item.email)) &&
      isString(item.createdAt) && typeof item.you === 'boolean')) throw new Error('Server returned invalid accounts.');
  return value;
}
export async function removeLibraryAccess(uid: string): Promise<void> {
  await request(`/api/library-access/${encodeURIComponent(uid)}`, 'DELETE');
}

export async function previewLibraryServiceDeletion(serviceId: string): Promise<ServiceDeletionPreview> {
  const value = await request(`/api/library-services/${encodeURIComponent(serviceId)}/deletion-preview`, 'POST', {});
  if (!isObject(value) || !isLibraryService(value.service) || value.service.id !== serviceId ||
      !isCountMap(value.counts) ||
      typeof value.token !== 'string' || !/^[a-f0-9]{64}$/.test(value.token)) {
    throw new Error('Server returned an invalid service deletion preview.');
  }
  return { service: value.service, counts: value.counts, token: value.token };
}

export async function deleteLibraryService(preview: ServiceDeletionPreview): Promise<void> {
  await request(`/api/library-services/${encodeURIComponent(preview.service.id)}`, 'DELETE',
    { name: preview.service.name, token: preview.token, acknowledge: true });
}

export async function loadSession(): Promise<Person> {
  const value = await request('/api/session');
  if (!isPerson(value) || value.role !== 'admin') throw new Error('Server returned an invalid session.');
  return value;
}

function parseShared(shared: unknown, path: string): SharedData {
  if (!isObject(shared) || !Array.isArray(shared.people) || !shared.people.every(isPerson) ||
      !Array.isArray(shared.memberships) || !shared.memberships.every(isMembership) ||
      !Array.isArray(shared.membershipRevisions) || !shared.membershipRevisions.every(isMembershipRevision) ||
      !Array.isArray(shared.cycles) || !shared.cycles.every(isCycle) ||
      !Array.isArray(shared.ballots) || !shared.ballots.every(isBallot) ||
      !Array.isArray(shared.assignments) || !shared.assignments.every(isAssignment) ||
      !isLibrary(shared.library) || !Array.isArray(shared.events) || !shared.events.every(isEvent) ||
      !Array.isArray(shared.history) || !shared.history.every(isHistory) ||
      !Array.isArray(shared.titles) || !shared.titles.every(isTitle) ||
      !Array.isArray(shared.kits) || !shared.kits.every(isKit) ||
      !Array.isArray(shared.kitLabels) || !shared.kitLabels.every(isKitLabel) ||
      !Array.isArray(shared.clubs) || !shared.clubs.every(isClub) ||
      !Array.isArray(shared.links) || !shared.links.every(isLink) ||
      (shared.archivedClubs !== undefined && (!Array.isArray(shared.archivedClubs) || !shared.archivedClubs.every(isArchivedClub))) ||
      (shared.archivedCycles !== undefined && (!Array.isArray(shared.archivedCycles) || !shared.archivedCycles.every(isArchivedCycle))) ||
      (shared.planDrafts !== undefined && (!Array.isArray(shared.planDrafts) || !shared.planDrafts.every(isPlanDraft)))) {
    throw new Error(`Server returned invalid data for ${path}.`);
  }
  return {
    people: shared.people, memberships: shared.memberships, membershipRevisions: shared.membershipRevisions,
    cycles: shared.cycles, ballots: shared.ballots, assignments: shared.assignments, library: shared.library,
    events: shared.events, history: shared.history, titles: shared.titles, kits: shared.kits, kitLabels: shared.kitLabels,
    clubs: shared.clubs, links: shared.links,
    ...(shared.archivedClubs ? { archivedClubs: shared.archivedClubs } : {}),
    ...(shared.archivedCycles ? { archivedCycles: shared.archivedCycles } : {}),
    ...(shared.planDrafts ? { planDrafts: shared.planDrafts } : {}),
  };
}

function isArchived(value: unknown): value is Record<string, unknown> {
  return isObject(value) && isString(value.id) && isString(value.name) && isString(value.archivedAt) &&
    isNullableString(value.archivedBy) && isNumber(value.revision);
}
function isArchivedClub(value: unknown): value is ArchivedClub {
  return isArchived(value) && isString(value.branch);
}
function isArchivedCycle(value: unknown): value is ArchivedCycle {
  return isArchived(value) && typeof value.wasActive === 'boolean';
}
function isPlanDraft(value: unknown): value is PlanDraft {
  return isObject(value) && isString(value.cycleId) && isString(value.updatedAt) && isNumber(value.meetings) && isNumber(value.assigned);
}

export async function loadShared(): Promise<SharedData> {
  return parseShared(await request('/api/shared'), '/api/shared');
}

export async function loadUsers(signal?: AbortSignal): Promise<Person[]> {
  const users = await request('/api/users', 'GET', undefined, undefined, signal);
  if (!Array.isArray(users) || !users.every(isPerson)) throw new Error('Server returned invalid data for /api/users.');
  return users;
}

export type ViewScope = 'home' | 'preferences' | 'schedule' | 'catalog' | 'clubs' | 'circulation' | 'admin';

export async function loadView(personId: string, scope: ViewScope, signal?: AbortSignal): Promise<SharedData> {
  const path = `/api/users/${encodeURIComponent(personId)}/views/${scope}`;
  const data = parseShared(await request(path, 'GET', undefined, undefined, signal), path);
  if (data.people.length !== 1 || data.people[0].id !== personId) throw new Error(`Server returned invalid user for ${path}.`);
  return data;
}

export async function loadLeaderReview(personId: string, clubId: string, cycleId: string, signal?: AbortSignal): Promise<Ballot[]> {
  const path = `/api/users/${encodeURIComponent(personId)}/clubs/${encodeURIComponent(clubId)}/cycles/${encodeURIComponent(cycleId)}/review`;
  const value = await request(path, 'GET', undefined, undefined, signal);
  if (!Array.isArray(value) || !value.every(isBallot) || value.some((ballot) => ballot.clubId !== clubId || ballot.cycleId !== cycleId)) {
    throw new Error('Server returned invalid leader review data.');
  }
  return value;
}

export async function saveRecord(kind: 'titles' | 'kits' | 'clubs', record: SharedTitle | SharedClub |
  Omit<SharedTitle, 'revision'> | Omit<SharedKit, 'status' | 'revision' | 'labelIds'> & { revision?: number } | Omit<SharedClub, 'revision'>): Promise<SharedTitle | SharedKit | SharedClub> {
  const exists = 'revision' in record;
  const value = await request(`/api/${kind}${exists ? `/${encodeURIComponent(record.id)}` : ''}`, exists ? 'PUT' : 'POST', record);
  const guard = kind === 'titles' ? isTitle : kind === 'kits' ? isKit : isClub;
  if (!guard(value)) throw new Error('Server saved the record but returned an invalid response; refresh before retrying.');
  return value;
}

export type DiscussionNotes = { notes: string; revision: number };
function isDiscussionNotes(value: unknown): value is DiscussionNotes {
  return isObject(value) && isString(value.notes) && isNumber(value.revision) && value.revision >= 1;
}

export async function loadDiscussionNotes(titleId: string, signal?: AbortSignal): Promise<DiscussionNotes> {
  const value = await request(`/api/titles/${encodeURIComponent(titleId)}/discussion-notes`, 'GET', undefined, undefined, signal);
  if (!isDiscussionNotes(value)) throw new Error('Server returned invalid discussion notes.');
  return value;
}

export async function saveDiscussionNotes(titleId: string, notes: string, revision: number): Promise<DiscussionNotes> {
  const value = await request(`/api/titles/${encodeURIComponent(titleId)}/discussion-notes`, 'PUT', { notes, revision });
  if (!isDiscussionNotes(value)) throw new Error('Server saved the notes but returned an invalid response; reload before retrying.');
  return value;
}

export async function deleteRecord(kind: 'titles' | 'kits', id: string, revision: number): Promise<void> {
  await request(`/api/${kind}/${encodeURIComponent(id)}`, 'DELETE', undefined, revision);
}

export async function saveKitLabel(value: Pick<KitLabel, 'category' | 'name'> | KitLabel): Promise<KitLabel> {
  const editing = 'id' in value;
  const result = await request(`/api/kit-labels${editing ? `/${encodeURIComponent(value.id)}` : ''}`, editing ? 'PUT' : 'POST', value);
  if (!isKitLabel(result)) throw new Error('Server returned an invalid label; refresh before retrying.');
  return result;
}

export type KitLabelDeletionPreview = { label: KitLabel; titleCount: number; kitCount: number; token: string };

export async function previewKitLabelDeletion(label: KitLabel): Promise<KitLabelDeletionPreview> {
  const value = await request(`/api/kit-labels/${encodeURIComponent(label.id)}/deletion-preview`, 'POST', { revision: label.revision });
  if (!isObject(value) || !isKitLabel(value.label) || value.label.id !== label.id || value.label.revision !== label.revision ||
      !isCount(value.titleCount) || !isCount(value.kitCount) || !isString(value.token) || !/^[a-f0-9]{64}$/.test(value.token)) {
    throw new Error('Server returned an invalid label deletion preview. Refresh before retrying.');
  }
  return { label: value.label, titleCount: value.titleCount, kitCount: value.kitCount, token: value.token };
}

export async function deleteKitLabel(preview: KitLabelDeletionPreview): Promise<void> {
  await request(`/api/kit-labels/${encodeURIComponent(preview.label.id)}`, 'DELETE',
    { token: preview.token, acknowledge: true }, preview.label.revision);
}

export type ClubDeletionPreview = {
  token: string;
  club: { id: string; name: string; revision: number };
  counts: { memberships: number; kitLinks: number; history: number; ballots: number; ballotMarks: number;
    finalizedGroups: number; finalizedRankings: number; slots: number; assignments: number; lockedAssignments: number };
  cycles: { id: string; name: string; active: boolean; slots: number; assignments: number; remainingSlots: number }[];
  affectedKits: { id: string; barcode: string; status: 'out' | 'reserved' }[];
};

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === 'number' && value >= 0;
}

function isClubDeletionPreview(value: unknown): value is ClubDeletionPreview {
  if (!isObject(value) || typeof value.token !== 'string' || !/^[a-f0-9]{64}$/.test(value.token) ||
      !isObject(value.club) || !isString(value.club.id) || !isString(value.club.name) || !isCount(value.club.revision) ||
      value.club.revision < 1 || !isObject(value.counts)) return false;
  const counts = value.counts;
  return ['memberships', 'kitLinks', 'history', 'ballots', 'ballotMarks', 'finalizedGroups', 'finalizedRankings', 'slots', 'assignments', 'lockedAssignments']
    .every((key) => isCount(counts[key])) &&
    Array.isArray(value.cycles) && value.cycles.every((cycle) => isObject(cycle) && isString(cycle.id) && isString(cycle.name) &&
      typeof cycle.active === 'boolean' && isCount(cycle.slots) && isCount(cycle.assignments) && isCount(cycle.remainingSlots)) &&
    Array.isArray(value.affectedKits) && value.affectedKits.every((kit) => isObject(kit) && isString(kit.id) && isString(kit.barcode) &&
      (kit.status === 'out' || kit.status === 'reserved'));
}

export async function previewClubDeletion(id: string, revision: number): Promise<ClubDeletionPreview> {
  const value = await request(`/api/clubs/${encodeURIComponent(id)}/deletion-preview`, 'POST', { revision });
  if (!isClubDeletionPreview(value) || value.club.id !== id || value.club.revision !== revision) {
    throw new Error('Server returned an invalid club deletion preview. Refresh before retrying.');
  }
  return value;
}

export async function deleteClub(id: string, revision: number, token: string): Promise<void> {
  await request(`/api/clubs/${encodeURIComponent(id)}`, 'DELETE', { token, acknowledge: true }, revision);
}

export type ClubRuleUpdate = Pick<SharedClub, 'id' | 'revision' | 'cadence' | 'meetingWeekday' | 'meetingOccurrence' | 'pickupOffsetDays' | 'skipMonths'>;

export async function importClubDefinitions(rows: ClubRuleUpdate[]): Promise<SharedClub[]> {
  const value = await request('/api/clubs/import', 'POST', { rows });
  if (!Array.isArray(value) || value.length !== rows.length || !value.every(isClub) ||
      value.some((club, index) => club.id !== rows[index].id || club.revision !== rows[index].revision + 1)) {
    throw new Error('Server applied the import but returned an invalid response; refresh before retrying.');
  }
  return value;
}

export async function setClubKit(clubId: string, kitId: string, linked: boolean): Promise<void> {
  await request(`/api/clubs/${encodeURIComponent(clubId)}/kits/${encodeURIComponent(kitId)}`, linked ? 'PUT' : 'DELETE');
}

function requireRevision(value: unknown): number {
  if (isObject(value) && isNumber(value.revision)) return value.revision;
  throw new Error('Server returned an invalid revision; refresh before retrying.');
}

export async function saveUser(person: Pick<Person, 'id' | 'name' | 'role'> & Partial<Pick<Person, 'revision'>>): Promise<Person> {
  const exists = person.revision !== undefined;
  const value = await request(`/api/users${exists ? `/${encodeURIComponent(person.id)}` : ''}`, exists ? 'PUT' : 'POST', exists
    ? { name: person.name, role: person.role, revision: person.revision }
    : person);
  if (!isPerson(value)) throw new Error('Server returned an invalid user; refresh before retrying.');
  return value;
}

export async function deleteUser(id: string, revision: number): Promise<void> {
  await request(`/api/users/${encodeURIComponent(id)}`, 'DELETE', undefined, revision);
}

// Deletes a member with their votes. Returns the clubs whose codes were replaced, so they can't rejoin.
export async function blockUser(id: string, revision: number): Promise<string[]> {
  const value = await request(`/api/users/${encodeURIComponent(id)}/block`, 'POST', { revision });
  if (!isObject(value) || !isStringArray(value.clubIds)) throw new Error('The member was blocked, but the server returned an invalid response; refresh to see the change.');
  return value.clubIds;
}

export async function saveMemberships(clubId: string, members: Membership[], revision: number): Promise<number> {
  return requireRevision(await request(`/api/clubs/${encodeURIComponent(clubId)}/memberships`, 'PUT', {
    revision, members: members.map(({ personId, leader }) => ({ personId, leader })),
  }));
}

export async function enrolInClub(personId: string, clubId: string, revision: number): Promise<number> {
  return requireRevision(await request(`/api/users/${encodeURIComponent(personId)}/clubs/${encodeURIComponent(clubId)}`, 'PUT', { revision }));
}

export async function leaveClub(personId: string, clubId: string, revision: number): Promise<number> {
  return requireRevision(await request(`/api/users/${encodeURIComponent(personId)}/clubs/${encodeURIComponent(clubId)}`, 'DELETE', undefined, revision));
}

export async function fetchIsbnCover(isbn: string): Promise<string | null> {
  const body = (await request(`/api/covers?isbn=${encodeURIComponent(isbn)}`, 'GET')) as { imageUrl?: unknown } | null;
  return typeof body?.imageUrl === 'string' ? body.imageUrl : null;
}

export type IsbnLookup = {
  title: string | null;
  author: string | null;
  pages: number | null;
  genres: string | null;
  coverUrl: string | null;
  publisher: string | null;
  synopsis: string | null;
  datePublished: string | null;
  binding: string | null;
  language: string | null;
};

function isIsbnLookup(value: unknown): value is IsbnLookup {
  const nullable = (check: (item: unknown) => boolean) => (item: unknown) => item === null || check(item);
  return isObject(value) && nullable(isString)(value.title) && nullable(isString)(value.author) &&
    nullable(isNumber)(value.pages) && nullable(isString)(value.genres) && nullable(isString)(value.coverUrl) &&
    nullable(isString)(value.publisher) && nullable(isString)(value.synopsis) && nullable(isString)(value.datePublished) &&
    nullable(isString)(value.binding) && nullable(isString)(value.language);
}

export async function lookupIsbn(isbn: string): Promise<IsbnLookup> {
  const value = await request(`/api/isbn-lookup?isbn=${encodeURIComponent(isbn)}`, 'GET');
  if (!isIsbnLookup(value)) throw new Error('Server returned an invalid ISBN lookup.');
  return value;
}

export type TitleSearchResult = {
  isbn: string;
  title: string | null;
  author: string | null;
  datePublished: string | null;
};

function isTitleSearchResult(value: unknown): value is TitleSearchResult {
  const nullable = (check: (item: unknown) => boolean) => (item: unknown) => item === null || check(item);
  return isObject(value) && isString(value.isbn) && nullable(isString)(value.title) &&
    nullable(isString)(value.author) && nullable(isString)(value.datePublished);
}

export async function searchIsbns(title: string): Promise<TitleSearchResult[]> {
  const value = await request(`/api/isbn-search?title=${encodeURIComponent(title)}`, 'GET');
  if (!isObject(value) || !Array.isArray(value.results) || !value.results.every(isTitleSearchResult)) {
    throw new Error('Server returned an invalid ISBN search.');
  }
  return value.results;
}

function requirePlan(value: unknown): Cycle {
  if (!isCycle(value)) throw new Error('Server returned an invalid plan; refresh before retrying.');
  return value;
}

// Plans are stored as cycles, so their addresses keep that name.
const planPath = (id: string) => `/api/cycles/${encodeURIComponent(id)}`;

export type NewPlan = Pick<Cycle, 'id' | 'name' | 'startsOn' | 'endsOn'> & { slots: Slot[] };

// A new plan is inactive and closed to voting.
export async function createPlan({ id, name, startsOn, endsOn, slots }: NewPlan): Promise<Cycle> {
  return requirePlan(await request('/api/cycles', 'POST', { id, name, startsOn, endsOn, slots }));
}

// Changes a plan's name and months. Its meetings are left alone.
export async function savePlan({ id, name, startsOn, endsOn, revision }: Pick<Cycle, 'id' | 'name' | 'startsOn' | 'endsOn' | 'revision'>): Promise<Cycle> {
  return requirePlan(await request(planPath(id), 'PUT', { name, startsOn, endsOn, revision }));
}

// Opening voting needs a deadline. replace confirms closing it on the plan that has it now.
export async function openVoting(id: string, revision: number, deadline: string, replace: boolean): Promise<Cycle> {
  return requirePlan(await request(`${planPath(id)}/voting`, 'POST', { revision, open: true, deadline, replace }));
}

export async function closeVoting(id: string, revision: number): Promise<Cycle> {
  return requirePlan(await request(`${planPath(id)}/voting`, 'POST', { revision, open: false }));
}

// "same" copies the meetings and kits. "new" takes new months and meetings, and leaves kits unassigned.
export type DuplicatePlan = { mode: 'same'; name: string } | { mode: 'new'; name: string; startsOn: string; endsOn: string; slots: { clubId: string; month: string }[] };

export async function duplicatePlan(id: string, revision: number, copy: DuplicatePlan): Promise<Cycle> {
  return requirePlan(await request(`${planPath(id)}/duplicate`, 'POST', { revision, ...copy }));
}

// What activating a plan would do now. Dates can be a month when a meeting has no date yet.
export type ActivationPreview = {
  planId: string; planRevision: number; meetings: number; unassigned: number; firstMeeting: string | null; upcomingMeetings: number;
  replaces: { id: string; name: string; nextMeeting: string | null; remaining: { clubId: string; meetings: number }[] } | null;
  // neededOn is when the plan first needs a kit that won't be back in time.
  kitsOut: { kitId: string; barcode: string; clubId: string | null; due: string | null; neededOn: string | null }[];
  warnings: ScheduleValidation['warnings']; hasDraft: boolean; token: string;
};

function isActivationPreview(value: unknown): value is ActivationPreview {
  return isObject(value) && isString(value.planId) && isNumber(value.planRevision) && isString(value.token) && isNumber(value.meetings) &&
    isNumber(value.unassigned) && isNumber(value.upcomingMeetings) && isNullableString(value.firstMeeting) && Array.isArray(value.kitsOut) &&
    Array.isArray(value.warnings) && (value.replaces === null || (isObject(value.replaces) && isString(value.replaces.name) && Array.isArray(value.replaces.remaining)));
}

export async function previewActivation(id: string, revision: number): Promise<ActivationPreview> {
  const value = await request(`${planPath(id)}/activate/preview`, 'POST', { revision });
  if (!isActivationPreview(value)) throw new Error('Server returned an invalid activation preview. Refresh before retrying.');
  return value;
}

// Makes the plan active straight away, in place of any other.
export async function activatePlan(preview: ActivationPreview): Promise<Cycle> {
  return requirePlan(await request(`${planPath(preview.planId)}/activate`, 'POST', { revision: preview.planRevision, token: preview.token, acknowledge: true }));
}

export async function discardCycleSchedule(id: string, revision: number): Promise<Cycle> {
  return requirePlan(await request(`${planPath(id)}/discard-schedule`, 'POST', { revision, acknowledge: true }));
}

export async function deleteCycle(id: string, revision: number): Promise<void> {
  await request(`/api/cycles/${encodeURIComponent(id)}`, 'DELETE', undefined, revision);
}

export async function saveBallot(ballot: Ballot): Promise<Ballot> {
  const value = await request(`/api/cycles/${encodeURIComponent(ballot.cycleId)}/clubs/${encodeURIComponent(ballot.clubId)}/ballots/${encodeURIComponent(ballot.personId)}`,
    'PUT', { marks: ballot.marks, ranking: ballot.ranking, revision: ballot.revision });
  if (!isBallot(value)) throw new Error('Server returned an invalid ballot; refresh before retrying.');
  return value;
}

export async function finalizeRanking(cycleId: string, clubId: string, ranking: string[], revision: number, personId?: string): Promise<number> {
  return requireRevision(await request(`/api/cycles/${encodeURIComponent(cycleId)}/clubs/${encodeURIComponent(clubId)}/ranking`, 'PUT', { ranking, revision, ...(personId ? { personId } : {}) }));
}

export async function saveSchedule(cycleId: string, assignments: Assignment[], revision: number, publish: boolean): Promise<number> {
  return requireRevision(await request(`/api/cycles/${encodeURIComponent(cycleId)}/schedule`, 'PUT', { assignments, revision, publish }));
}

export type ScheduleValidation = { token: string; warnings: { slotId: string; issue: AssignmentIssue }[] };
export type WorkingDraft = { cycleId: string; baseRevision: number; revision: number; payload: DraftPayload; updatedBy: string | null; updatedAt: string };

function isSlotChange(value: unknown): boolean {
  return isObject(value) && isString(value.id);
}
function isWorkingDraft(value: unknown): value is WorkingDraft {
  if (!isObject(value) || !isString(value.cycleId) || !isNumber(value.baseRevision) || !isNumber(value.revision) || !isString(value.updatedAt)) return false;
  const payload = value.payload;
  return isObject(payload) && Array.isArray(payload.assignments) && payload.assignments.every(isAssignment) &&
    Array.isArray(payload.newSlots) && payload.newSlots.every(isSlotChange) && isStringArray(payload.removedSlotIds) &&
    Array.isArray(payload.datedSlots) && payload.datedSlots.every(isSlotChange) && isStringArray(payload.unlockIds);
}
function requireDraft(value: unknown): WorkingDraft {
  if (!isWorkingDraft(value)) throw new Error('Server returned an invalid schedule draft; refresh before retrying.');
  return value;
}
const draftPath = (cycleId: string) => `/api/cycles/${encodeURIComponent(cycleId)}/draft`;

// The plan's working draft, or null when there is none.
export async function loadDraft(cycleId: string, signal?: AbortSignal): Promise<WorkingDraft | null> {
  const value = await request(draftPath(cycleId), 'GET', undefined, undefined, signal);
  return value === null ? null : requireDraft(value);
}

// Creates the draft (revision 0) or replaces it. The live schedule is not changed.
export async function saveDraft(cycleId: string, revision: number, baseRevision: number, payload: DraftPayload): Promise<WorkingDraft> {
  return requireDraft(await request(draftPath(cycleId), 'PUT', { revision, baseRevision, ...payload }));
}

export async function discardDraft(cycleId: string, revision: number): Promise<void> {
  await request(draftPath(cycleId), 'DELETE', undefined, revision);
}

// Checks the draft exactly as publishing would, against the live schedule.
export async function validateDraft(cycleId: string, revision: number): Promise<ScheduleValidation> {
  const value = await request(`${draftPath(cycleId)}/validate`, 'POST', { revision });
  if (!isObject(value) || !isString(value.token) || !Array.isArray(value.warnings) ||
      !value.warnings.every((warning: unknown) => isObject(warning) && isString(warning.slotId) && isObject(warning.issue) && isString(warning.issue.kind))) {
    throw new Error('Server returned invalid schedule validation; refresh before retrying.');
  }
  return { token: value.token, warnings: value.warnings };
}

// Replaces the live schedule with the draft (after a server-side checkpoint) and removes the draft.
export async function publishDraft(cycleId: string, revision: number, token: string): Promise<number> {
  return requireRevision(await request(`${draftPath(cycleId)}/publish`, 'POST', { revision, validationToken: token, acknowledge: true }));
}

// Archiving: the server checkpoints affected schedules first, and refuses while a kit is out
// on the club's current loan, or the plan is in use.
export type ClubArchiveResult = { club: { id: string; revision: number }; removed: { cycles: number; slots: number; assignments: number } };
export type ArchivedMeetings = { checkpointId: string; cycleId: string; cycleName: string; meetings: number; assignments: number };

export async function archiveClub(id: string, revision: number): Promise<ClubArchiveResult> {
  const value = await request(`/api/clubs/${encodeURIComponent(id)}/archive`, 'POST', { revision });
  if (!isObject(value) || !isObject(value.club) || !isObject(value.removed)) throw new Error('Server returned an invalid response; refresh before retrying.');
  return value as ClubArchiveResult;
}

// Returns the checkpoints holding the club's meetings from when it was archived, per plan.
export async function restoreClub(id: string, revision: number): Promise<ArchivedMeetings[]> {
  const value = await request(`/api/clubs/${encodeURIComponent(id)}/restore`, 'POST', { revision });
  if (!isObject(value) || !Array.isArray(value.checkpoints) || !value.checkpoints.every((item) =>
    isObject(item) && isString(item.checkpointId) && isString(item.cycleId) && isString(item.cycleName) && isNumber(item.meetings) && isNumber(item.assignments))) {
    throw new Error('Server restored the club but returned an invalid response; refresh to continue.');
  }
  return value.checkpoints as ArchivedMeetings[];
}

export async function archiveCycle(id: string, revision: number): Promise<void> {
  await request(`/api/cycles/${encodeURIComponent(id)}/archive`, 'POST', { revision });
}

// Returns the names of clubs, archived meanwhile, whose meetings were taken out of the plan.
export async function restoreCycle(id: string, revision: number): Promise<string[]> {
  const value = await request(`/api/cycles/${encodeURIComponent(id)}/restore`, 'POST', { revision });
  return isObject(value) && isStringArray(value.removedClubs) ? value.removedClubs : [];
}

export type CheckpointSummary = { id: string; cycleId: string; cycleName: string; kind: string; reason: string; label: string | null;
  clubId: string | null; createdBy: string | null; createdByName: string | null; createdAt: string; summary: { slots: number; assignments: number; locked: number } };

export async function listCheckpoints(cycleId: string): Promise<CheckpointSummary[]> {
  const value = await request(`/api/checkpoints?cycleId=${encodeURIComponent(cycleId)}`);
  if (!Array.isArray(value) || !value.every((item) => isObject(item) && isString(item.id) && isString(item.reason) && isString(item.createdAt))) {
    throw new Error('Server returned invalid checkpoints.');
  }
  return value as CheckpointSummary[];
}

// Saves the plan's published (live) schedule as a named checkpoint. Draft changes are not included.
export async function createCheckpoint(cycleId: string, label: string): Promise<CheckpointSummary> {
  const value = await request(`/api/cycles/${encodeURIComponent(cycleId)}/checkpoints`, 'POST', { label });
  if (!isObject(value) || !isString(value.id) || !isString(value.createdAt)) throw new Error('Server returned an invalid checkpoint.');
  return value as CheckpointSummary;
}

export type RestoreDropped = { kind: 'meeting' | 'assignment'; id: string; clubId: string; reason: 'clubMissing' | 'clubArchived' | 'outsideCycle' | 'idInUse' | 'meetingNotRestored' | 'kitMissing' };
export type RestorePreview = {
  checkpointId: string; clubId: string | null; cycleId: string; cycleRevision: number;
  restored: { slots: number; assignments: number }; replacesDraft: boolean; draftUpdatedAt: string | null;
  dropped: RestoreDropped[]; warnings: ScheduleValidation['warnings']; changes: ScheduleChange[]; token: string;
};

// Previews loading a checkpoint (or, with clubId, one club's part of it) into the plan's draft.
export async function previewRestore(checkpointId: string, clubId?: string): Promise<RestorePreview> {
  const value = await request(`/api/checkpoints/${encodeURIComponent(checkpointId)}/restore/preview`, 'POST', clubId ? { clubId } : {});
  if (!isObject(value) || !isString(value.token) || !isString(value.cycleId) || !Array.isArray(value.dropped) || !Array.isArray(value.warnings) || !Array.isArray(value.changes)) {
    throw new Error('Server returned an invalid restore preview. Refresh before retrying.');
  }
  return value as RestorePreview;
}

export async function restoreCheckpoint(checkpointId: string, token: string, clubId?: string): Promise<{ cycleId: string; draftRevision: number }> {
  const value = await request(`/api/checkpoints/${encodeURIComponent(checkpointId)}/restore`, 'POST', { token, acknowledge: true, ...(clubId ? { clubId } : {}) });
  if (!isObject(value) || !isString(value.cycleId) || !isNumber(value.draftRevision)) throw new Error('Server returned an invalid response; refresh before retrying.');
  return { cycleId: value.cycleId, draftRevision: value.draftRevision };
}

export async function saveSettings(library: Library): Promise<number> {
  return requireRevision(await request('/api/settings', 'PUT', library));
}

export async function saveHistory(clubId: string, titles: string[], revision: number): Promise<number> {
  return requireRevision(await request(`/api/clubs/${encodeURIComponent(clubId)}/history`, 'PUT', { titles, revision }));
}

export async function saveEvent(kitId: string, event: Event, revision: number, complete: boolean): Promise<void> {
  const value = await request(`/api/kits/${encodeURIComponent(kitId)}/events`, 'POST', {
    id: event.id, action: event.action, at: event.at, notes: event.notes,
    ...(event.returnedCopies === undefined ? {} : { returnedCopies: event.returnedCopies }),
    ...(event.missingComponents === undefined ? {} : { missingComponents: event.missingComponents }),
    revision, complete,
  });
  if (!isObject(value) || !isNumber(value.revision) ||
      !['available', 'reserved', 'out', 'inspection', 'unavailable'].includes(String(value.status))) {
    throw new Error('Server returned an invalid circulation result; refresh before retrying.');
  }
}
