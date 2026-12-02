import { assignmentProblems, loanOverrun, previousMeetingFor, windowFor } from './logic';
import { validDate } from './dates';
import { slotMeetingDate } from './cadence';
import { formatDay, meetingLabel } from './assignment-issue';
import type { Assignment, Cycle, Data, Slot } from './model';

type Workspace = { base: Data; cycle: Cycle; assignments: Assignment[] };

// The rule's pickup and return for a dated slot, using the same previous-meeting lookup as moveSlotDate.
function ruleWindowFor(workspace: Workspace, slot: Slot, club: Data['clubs'][number]) {
  const previousMeeting = previousMeetingFor(workspace.cycle, slot, club, (slotId) => workspace.assignments.find((item) => item.slotId === slotId)?.meeting);
  return windowFor(workspace.base, club, slot.meeting ?? '', previousMeeting);
}

// Pickup and return dates that were set by hand, as editable text. Empty means the value follows the rule.
export function manualDatesFor(workspace: Workspace, slotId: string): { pickup: string; return: string } {
  const slot = workspace.cycle.slots.find((item) => item.id === slotId);
  const club = workspace.base.clubs.find((item) => item.id === slot?.clubId);
  const assignment = workspace.assignments.find((item) => item.slotId === slotId);
  if (!slot?.meeting || !club || !assignment) return { pickup: '', return: '' };
  const rule = ruleWindowFor(workspace, slot, club);
  return { pickup: assignment.ready !== rule.ready ? assignment.ready : '', return: assignment.due !== rule.due ? assignment.due : '' };
}

// Re-dates one fixed meeting and recalculates its pickup and return. Blank pickup or return dates use the automatic rule.
// Returns the problems the new dates would create.
export function moveSlotDate(workspace: Workspace, slotId: string, date: string, pickupDate?: string, returnOn?: string):
  { error: string } | { cycle: Cycle; assignments: Assignment[]; problems: string[] } {
  const { base, cycle, assignments } = workspace;
  const slot = cycle.slots.find((item) => item.id === slotId);
  const club = base.clubs.find((item) => item.id === slot?.clubId);
  if (!slot || !club) return { error: 'This meeting is no longer available. Refresh the schedule.' };
  if (!validDate(date)) return { error: 'Enter a valid meeting date (YYYY-MM-DD).' };
  const month = date.slice(0, 7);
  if (month < cycle.startsOn.slice(0, 7) || month > cycle.endsOn.slice(0, 7)) return { error: 'The meeting must fall within the cycle range.' };
  if (date <= cycle.deadline) return { error: 'The meeting must be after the voting deadline.' };
  if (cycle.slots.some((item) => item.id !== slot.id && item.clubId === slot.clubId && item.month === month)) {
    return { error: 'This club already has a meeting in that month.' };
  }
  const moved: Slot = { ...slot, month, meeting: date };
  const nextCycle: Cycle = { ...cycle, slots: cycle.slots.map((item) => item.id === slot.id ? moved : item) };
  const current = assignments.find((item) => item.slotId === slot.id);
  if (!current) return { cycle: nextCycle, assignments, problems: [] };
  if (current.locked) return { error: 'Unlock this assignment before moving its meeting.' };
  const previousMeeting = previousMeetingFor(nextCycle, moved, club, (slotId) => assignments.find((item) => item.slotId === slotId)?.meeting);
  const pickup = windowFor(base, club, date, previousMeeting);
  const manualPickup = pickupDate?.trim() ? pickupDate.trim() : null;
  if (manualPickup !== null) {
    if (!validDate(manualPickup)) return { error: 'Enter a valid pickup date (YYYY-MM-DD).' };
    if (manualPickup > date) return { error: 'The pickup date must be on or before the meeting.' };
  }
  const manualReturn = returnOn?.trim() ? returnOn.trim() : null;
  if (manualReturn !== null) {
    if (!validDate(manualReturn)) return { error: 'Enter a valid return date (YYYY-MM-DD).' };
    if (manualReturn < date) return { error: 'The return date must be on or after the meeting.' };
  }
  const ready = manualPickup ?? pickup.ready;
  if (ready <= cycle.deadline) return { error: `The pickup date ${formatDay(ready)} must be after the preference deadline.` };
  const next: Assignment = { ...current, ...pickup, ready, due: manualReturn ?? pickup.due };
  const nextAssignments = assignments.map((item) => item.id === next.id ? next : item);
  const others = [...base.assignments.filter((item) => item.cycleId !== cycle.id), ...nextAssignments];
  // Validate against the moved cycle so the slot's new meeting date is the one checked.
  const movedBase = { ...base, cycles: base.cycles.map((item) => item.id === cycle.id ? nextCycle : item) };
  const overrun = loanOverrun(movedBase, next);
  const problems = [...assignmentProblems(movedBase, next, others), ...(overrun ? [overrun] : [])];
  return { cycle: nextCycle, assignments: nextAssignments, problems };
}

export type ReconcileResult = {
  cycle: Cycle;
  assignments: Assignment[];
  changes: { slotId: string; from: string; to: string }[];
  skipped: string[];
  warnings: string[];
};

// Re-dates every dated meeting to its club's current rule and recalculates pickup and return from it. Kits and titles
// are never reassigned. Locked assignments and meetings that cannot be moved are left unchanged and reported as skipped.
// Clashes and timing problems are returned as warnings, so the schedule can still be saved.
export function reconcileSchedule(workspace: { base: Data; cycle: Cycle; assignments: Assignment[] }): ReconcileResult {
  const { base, cycle, assignments } = workspace;
  const changes: ReconcileResult['changes'] = [];
  const skipped: string[] = [];
  const slots = cycle.slots.map((slot): Slot => {
    const club = base.clubs.find((item) => item.id === slot.clubId);
    if (!slot.meeting || !club) return slot;
    const label = meetingLabel(base, cycle, slot.id);
    if (assignments.find((item) => item.slotId === slot.id)?.locked) {
      skipped.push(`${label}: the assignment is locked, so the meeting was left on ${formatDay(slot.meeting)}.`);
      return slot;
    }
    if (slot.month < cycle.startsOn.slice(0, 7) || slot.month > cycle.endsOn.slice(0, 7)) {
      skipped.push(`${label}: the month is outside the cycle range.`);
      return slot;
    }
    let target: string;
    try {
      target = slotMeetingDate(cycle, club, slot.month);
    } catch {
      skipped.push(`${label}: no meeting date is available in this month.`);
      return slot;
    }
    if (target === slot.meeting) return slot;
    if (target <= cycle.deadline) {
      skipped.push(`${label}: ${formatDay(target)} is not after the voting deadline (${formatDay(cycle.deadline)}), so the meeting was left on ${formatDay(slot.meeting)}.`);
      return slot;
    }
    changes.push({ slotId: slot.id, from: slot.meeting, to: target });
    return { ...slot, meeting: target };
  });
  const nextCycle: Cycle = { ...cycle, slots };
  const movedBase = { ...base, cycles: base.cycles.map((item) => item.id === cycle.id ? nextCycle : item) };
  const nextAssignments = assignments.map((current) => {
    const slot = slots.find((item) => item.id === current.slotId);
    const club = base.clubs.find((item) => item.id === current.clubId);
    if (current.locked || !slot?.meeting || !club) return current;
    const previousMeeting = previousMeetingFor(nextCycle, slot, club, () => undefined);
    const rule = windowFor(base, club, slot.meeting, previousMeeting);
    // Manual dates are kept while the meeting stays put. A moved meeting takes the rule again.
    const stayed = cycle.slots.find((item) => item.id === slot.id)?.meeting === slot.meeting;
    const manual = stayed ? manualDatesFor(workspace, slot.id) : { pickup: '', return: '' };
    return { ...current, ...rule, ready: manual.pickup || rule.ready, due: manual.return || rule.due };
  });
  const others = [...base.assignments.filter((item) => item.cycleId !== cycle.id), ...nextAssignments];
  const warnings: string[] = [];
  nextAssignments.forEach((next, index) => {
    const before = assignments[index];
    if (next.ready === before.ready && next.meeting === before.meeting && next.due === before.due) return;
    const club = base.clubs.find((item) => item.id === next.clubId);
    const label = `${club?.name ?? 'A club'} (${formatDay(next.meeting)})`;
    const overrun = loanOverrun(movedBase, next);
    const problems = [...assignmentProblems(movedBase, next, others), ...(overrun ? [overrun] : [])];
    if (next.ready <= cycle.deadline) problems.push(`The pickup date ${formatDay(next.ready)} is not after the preference deadline.`);
    warnings.push(...problems.map((problem) => `${label}: ${problem}`));
  });
  return { cycle: nextCycle, assignments: nextAssignments, changes, skipped, warnings };
}
