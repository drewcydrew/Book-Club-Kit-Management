import { slotChanges } from './cycle-overview';
import type { Assignment, Cycle } from './model';

// A working draft, as stored on the server: the full assignment list for the cycle plus
// meeting changes relative to the live schedule it was started from.
export type DraftPayload = {
  assignments: Assignment[];
  newSlots: { id: string; clubId: string; month: string }[];
  removedSlotIds: string[];
  datedSlots: { id: string; meeting: string | null }[];
  unlockIds: string[];
};

// Describes an edited cycle as a draft relative to the live cycle and assignments.
export function draftPayloadFor(liveCycle: Cycle, edited: Cycle, assignments: Assignment[], unlockIds: string[]): DraftPayload {
  return { assignments: [...assignments].sort((a, b) => a.id.localeCompare(b.id)), ...slotChanges(liveCycle.slots, edited.slots), unlockIds: [...unlockIds].sort() };
}

export type AppliedDraft = { cycle: Cycle; assignments: Assignment[]; unlockIds: string[]; dropped: string[] };

// Rebuilds the edited cycle by applying a draft to a live cycle. The live cycle may have
// moved on since the draft was saved, so anything that no longer fits is left out and
// described in dropped rather than failing.
export function applyDraft(liveCycle: Cycle, liveAssignments: Assignment[], payload: DraftPayload, clubIds: ReadonlySet<string>): AppliedDraft {
  const dropped: string[] = [];
  const removed = new Set(payload.removedSlotIds);
  const slots = liveCycle.slots.filter((slot) => !removed.has(slot.id)).map((slot) => ({ ...slot }));
  for (const added of payload.newSlots) {
    if (!clubIds.has(added.clubId)) { dropped.push(`A meeting added in ${added.month} for a club that is archived or no longer exists.`); continue; }
    if (slots.some((slot) => slot.id === added.id)) continue;
    if (slots.some((slot) => slot.clubId === added.clubId && slot.month === added.month)) {
      dropped.push(`A meeting added in ${added.month}, because the club now already meets that month.`); continue;
    }
    slots.push({ id: added.id, clubId: added.clubId, month: added.month, meeting: null });
  }
  for (const dated of payload.datedSlots) {
    const slot = slots.find((item) => item.id === dated.id);
    if (!slot) { dropped.push(dated.meeting ? `A meeting date change to ${dated.meeting}, because that meeting was removed.` : 'A cleared meeting date, because that meeting was removed.'); continue; }
    slot.meeting = dated.meeting;
    if (dated.meeting) slot.month = dated.meeting.slice(0, 7);
  }
  // A live assignment that is locked, and that the draft didn't explicitly unlock, wins over
  // the draft: someone locked it after the draft was saved.
  const liveLocked = liveAssignments.filter((assignment) => assignment.cycleId === liveCycle.id && assignment.locked);
  const unlockIds = payload.unlockIds.filter((assignmentId) => liveLocked.some((live) => live.id === assignmentId)).sort();
  const keys = ['slotId', 'clubId', 'kitId', 'ready', 'meeting', 'due', 'locked'] as const;
  let draftAssignments = payload.assignments;
  for (const live of liveLocked) {
    if (unlockIds.includes(live.id)) continue;
    const draft = draftAssignments.find((assignment) => assignment.id === live.id);
    if (draft && keys.every((key) => draft[key] === live[key])) continue;
    const liveSlot = liveCycle.slots.find((slot) => slot.id === live.slotId);
    if (!liveSlot) continue;
    const index = slots.findIndex((slot) => slot.id === liveSlot.id);
    if (index === -1) slots.push({ ...liveSlot });
    else slots[index] = { ...liveSlot };
    draftAssignments = [...draftAssignments.filter((assignment) => assignment.id !== live.id && assignment.slotId !== live.slotId), live];
    dropped.push(`Changes to the locked assignment on ${live.meeting}, which was locked in the live schedule after this draft was saved.`);
  }
  const slotById = new Map(slots.map((slot) => [slot.id, slot]));
  const assignments = draftAssignments.filter((assignment) => {
    const slot = slotById.get(assignment.slotId);
    const fits = !!slot && slot.clubId === assignment.clubId && assignment.cycleId === liveCycle.id && (slot.meeting === null || slot.meeting === assignment.meeting);
    if (!fits) dropped.push(`An assignment for a meeting that changed in the live schedule (${assignment.meeting}).`);
    return fits;
  });
  return { cycle: { ...liveCycle, slots }, assignments, unlockIds, dropped };
}
