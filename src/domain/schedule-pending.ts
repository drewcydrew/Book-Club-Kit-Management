import type { Assignment, Club, Cycle, Kit } from './model';

export function scheduleSelectionPending(
  assignment: Assignment | undefined,
  initialMeeting: string,
  kitId: string,
  meeting: string,
  swapId: string,
) {
  const kitChanged = kitId !== (assignment?.kitId ?? '');
  const dateChanged = meeting !== (assignment?.meeting ?? initialMeeting);
  return { selection: kitChanged || dateChanged, swap: !!swapId };
}

export function generationConfirmation(
  shownCount: number,
  excludedClubIds: readonly string[],
  assignments: readonly Assignment[],
  baseAssignments: readonly Assignment[],
  dirty: boolean,
  hasPending: boolean,
  cycle: Cycle,
  clubs: readonly Club[],
  kits: readonly Kit[],
  keepLocked = true,
): string | null {
  const excluded = new Set(excludedClubIds);
  const baseline = baseAssignments.filter((assignment) => assignment.cycleId === cycle.id && !excluded.has(assignment.clubId));
  const shown = assignments.filter((assignment) => !excluded.has(assignment.clubId));
  const hidden = assignments.filter((assignment) => excluded.has(assignment.clubId));
  // The draft's own lock state decides what is kept; a live lock the draft cleared is replaced.
  const kept = keepLocked ? shown.filter((assignment) => assignment.locked) : [];
  const keptIds = new Set(kept.map((assignment) => assignment.id));
  const keptSlots = new Set(kept.map((assignment) => assignment.slotId));
  const replaced = [...shown, ...baseline].filter((assignment) => !keptIds.has(assignment.id));
  const resetSlots = cycle.slots.filter((slot) => !excluded.has(slot.clubId) && !keptSlots.has(slot.id));
  const unlocked = new Map(replaced.filter((assignment) => assignment.locked).map((assignment) => [assignment.id, assignment]));
  const describe = (assignment: Assignment) => {
    const club = clubs.find((item) => item.id === assignment.clubId)?.name ?? assignment.clubId;
    const kit = kits.find((item) => item.id === assignment.kitId);
    return `${club} ${assignment.meeting} (${kit?.barcode ?? assignment.kitId})`;
  };
  const inUse = new Map(replaced.flatMap((assignment) => {
    const kit = kits.find((item) => item.id === assignment.kitId);
    return kit && (kit.status === 'out' || kit.status === 'reserved')
      ? [[`${assignment.clubId}:${kit.id}`, `${describe(assignment)}: ${kit.status === 'out' ? 'picked up' : 'reserved'}`] as const] : [];
  }));
  if (!excluded.size && !resetSlots.length && !replaced.length && !kept.length && !dirty && !hasPending) return null;
  const scopeText = `Generate for ${shownCount} shown ${shownCount === 1 ? 'club' : 'clubs'}; ${excluded.size} hidden ${excluded.size === 1 ? 'club is' : 'clubs are'} excluded.`;
  const removal = ` ${resetSlots.length} shown-club meeting slot${resetSlots.length === 1 ? '' : 's'} and their dates and assignments will be regenerated using current club rules.` +
    (excluded.size ? ` Hidden clubs keep their meetings and ${hidden.length} assignment${hidden.length === 1 ? '' : 's'} unchanged.` : '');
  const keptText = kept.length ? `\nLocked assignments are kept with their meeting dates: ${kept.map(describe).join('; ')}.` : '';
  const locks = unlocked.size ? `\nLocked assignments will be unlocked and replaced: ${[...unlocked.values()].map(describe).join('; ')}.` : '';
  const circulation = inUse.size ? `\nAffected kits in circulation: ${[...inUse.values()].join('; ')}. Replacing assignments may affect active loans; validation may block saving.` : '';
  return `${scopeText}${removal}${keptText}${locks}${circulation}\nUnapplied selections will be discarded. Changes go into the draft; the published schedule is unchanged until you publish.`;
}
