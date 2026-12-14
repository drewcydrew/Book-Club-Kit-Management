import { memberScheduleMeetings, type MemberScheduleMeeting } from './cycle-overview';
import { addDays } from './dates';
import type { Data, Kit } from './model';

export type AssignedMeeting = MemberScheduleMeeting & { assignment: NonNullable<MemberScheduleMeeting['assignment']> };
// `ready` means the kit can be collected now; `unknown` means its date has come but the kit is not recorded as ready or out.
export type PickupState = 'upcoming' | 'ready' | 'collected' | 'unknown';

export type ClubAgenda = {
  clubId: string;
  // The next meeting, with its book once one is assigned.
  next?: MemberScheduleMeeting;
  pickup?: PickupState;
  // Books whose meeting has passed and that still have to go back.
  returns: { meeting: AssignedMeeting; late: boolean }[];
  // The book after the next meeting's, once that one can be collected. Its pickup can fall before the next meeting.
  following?: { meeting: AssignedMeeting; pickup: PickupState };
};

const hasBook = (meeting: MemberScheduleMeeting): meeting is AssignedMeeting => !!meeting.assignment;
// A meeting without a date sorts after the dated ones in its month.
const order = (meeting: MemberScheduleMeeting) => meeting.date ?? `${meeting.month}-99`;

function pickupState(meeting: AssignedMeeting, kit: Kit | undefined, today: string): PickupState {
  if (meeting.assignment.ready > today) return 'upcoming';
  if (kit?.status === 'out') return 'collected';
  return kit?.status === 'available' || kit?.status === 'reserved' ? 'ready' : 'unknown';
}

// What a member has to attend, collect and return, for each of their clubs, the most pressing club first.
export function memberAgenda(data: Pick<Data, 'cycles' | 'assignments' | 'kits' | 'library'>, clubIds: string[], today: string): ClubAgenda[] {
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const all = memberScheduleMeetings(data, clubIds).sort((a, b) => order(a).localeCompare(order(b)) || a.key.localeCompare(b.key));
  const agendas = clubIds.map((clubId): ClubAgenda => {
    const meetings = all.filter((meeting) => meeting.clubId === clubId);
    const coming = meetings.filter((meeting) => order(meeting) >= today);
    const next = coming[0];
    const pickup = next && hasBook(next) ? pickupState(next, kits.get(next.assignment.kitId), today) : undefined;
    const returns = meetings.filter(hasBook).filter((meeting) => order(meeting) < today).flatMap((meeting) => {
      const { due, kitId } = meeting.assignment;
      const status = kits.get(kitId)?.status;
      if (status === 'inspection' || status === 'unavailable') return []; // Already back with the library.
      const late = due < today;
      // Kits are shared. Only until the buffer between loans ends is a kit that is out certain to be this club's loan.
      if (late && (status !== 'out' || today > addDays(due, data.library.bufferDays))) return [];
      return [{ meeting, late }];
    });
    const after = pickup === 'upcoming' ? undefined : coming.slice(1).find(hasBook);
    return { clubId, next, pickup, returns, following: after && { meeting: after, pickup: pickupState(after, kits.get(after.assignment.kitId), today) } };
  });
  const urgency = ({ next, pickup, returns, following }: ClubAgenda) => [
    ...returns.map(({ meeting }) => meeting.assignment.due),
    ...(next ? [order(next)] : []),
    ...(next?.assignment && pickup !== 'collected' ? [next.assignment.ready] : []),
    ...(following && following.pickup !== 'collected' ? [following.meeting.assignment.ready] : []),
  ].sort()[0] ?? '9999';
  return agendas.sort((a, b) => urgency(a).localeCompare(urgency(b)) || clubIds.indexOf(a.clubId) - clubIds.indexOf(b.clubId));
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const weekdayName = (day: string) => weekdays[new Date(`${day}T00:00:00Z`).getUTCDay()];
