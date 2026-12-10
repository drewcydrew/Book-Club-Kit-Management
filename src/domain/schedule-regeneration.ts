import { cadenceMonths, slotMeetingDate } from './cadence';
import type { Assignment, Cycle, Data, Slot } from './model';

export type RegenerationOptions = {
  // true (the default) keeps locked assignments, with their meetings and dates, and only
  // regenerates the rest. false starts over: locked assignments are replaced too.
  keepLocked?: boolean;
};

// Rebuilds the meetings of every shown club from its cadence. Clubs in excludedClubIds keep
// their meetings and assignments exactly as they are. An existing meeting in the same club
// and month keeps its id, so the change reads as a new kit rather than a removed meeting.
export function prepareFullRegeneration(data: Data, cycle: Cycle, excludedClubIds: readonly string[], makeId: () => string, options: RegenerationOptions = {}) {
  const keepLocked = options.keepLocked ?? true;
  const excluded = new Set(excludedClubIds);
  const known = new Set(data.clubs.map((club) => club.id));
  if (cycle.slots.some((slot) => !excluded.has(slot.clubId) && !known.has(slot.clubId))) {
    throw new Error('Some meetings reference unavailable clubs. Refresh before generating.');
  }
  const lockedSlotIds = new Set(keepLocked ? data.assignments
    .filter((assignment) => assignment.cycleId === cycle.id && assignment.locked && !excluded.has(assignment.clubId))
    .map((assignment) => assignment.slotId) : []);
  const kept = cycle.slots.filter((slot) => !excluded.has(slot.clubId) && lockedSlotIds.has(slot.id));
  const covered = new Set(kept.map((slot) => `${slot.clubId}\0${slot.month}`));
  const reusable = new Map<string, Slot>();
  for (const slot of cycle.slots) {
    const key = `${slot.clubId}\0${slot.month}`;
    if (!excluded.has(slot.clubId) && !lockedSlotIds.has(slot.id) && !reusable.has(key)) reusable.set(key, slot);
  }
  const replacements: Slot[] = [];
  for (const club of data.clubs) {
    if (excluded.has(club.id)) continue;
    for (const month of cadenceMonths(cycle, club)) {
      const key = `${club.id}\0${month}`;
      if (covered.has(key)) continue;
      covered.add(key);
      replacements.push({ id: reusable.get(key)?.id ?? makeId(), clubId: club.id, month, meeting: null });
    }
  }
  const reset = { ...cycle, slots: [...cycle.slots.filter((slot) => excluded.has(slot.clubId)), ...kept, ...replacements] };
  return {
    cycle: reset,
    keptSlotIds: kept.map((slot) => slot.id),
    data: { ...data, cycles: data.cycles.map((item) => item.id === cycle.id ? reset : item),
      assignments: data.assignments.filter((assignment) => assignment.cycleId !== cycle.id || excluded.has(assignment.clubId) ||
        (assignment.locked && lockedSlotIds.has(assignment.slotId))) },
  };
}

// The live locked assignments that regeneration replaces, which the server must be told to
// unlock. Kept locks and hidden clubs' assignments are not replaced.
export function regenerationUnlockIds(baseAssignments: readonly Assignment[], cycleId: string, existing: readonly string[],
  kept: readonly Assignment[] = []): string[] {
  const keptIds = new Set(kept.map((assignment) => assignment.id));
  return [...new Set([...existing, ...baseAssignments
    .filter((assignment) => assignment.cycleId === cycleId && assignment.locked && !keptIds.has(assignment.id))
    .map((assignment) => assignment.id)])];
}

// Dates each shown club's meetings from its meeting rule. Hidden clubs' meetings and the
// meetings in keepSlotIds (those holding kept locked assignments) keep their dates.
export function dateRegeneratedSlots(data: Data, cycle: Cycle, excludedClubIds: readonly string[], keepSlotIds: readonly string[] = []) {
  const excluded = new Set(excludedClubIds);
  const keep = new Set(keepSlotIds);
  const problems: string[] = [];
  const slots = cycle.slots.map((slot) => {
    if (excluded.has(slot.clubId) || keep.has(slot.id)) return slot;
    const club = data.clubs.find((item) => item.id === slot.clubId);
    if (!club) throw new Error('Some meetings reference unavailable clubs. Refresh before generating.');
    let date: string;
    try {
      date = slotMeetingDate(cycle, club, slot.month);
    } catch {
      problems.push(`${club.name} in ${slot.month}: the club meeting rule is invalid. Check the club details.`);
      return slot;
    }
    if (date <= cycle.deadline) {
      problems.push(`${club.name} in ${slot.month}: the meeting date ${date} must be after the preference deadline. Adjust the meeting date or deadline.`);
      return slot;
    }
    return { ...slot, meeting: date };
  });
  return { cycle: { ...cycle, slots }, problems };
}
