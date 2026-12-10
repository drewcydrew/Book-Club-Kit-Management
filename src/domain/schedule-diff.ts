import { formatDay } from './assignment-issue';
import type { Assignment, Slot } from './model';

// One difference between two versions of a cycle's schedule, for one meeting. The server's
// scheduleChanges (checkpoint-util.js) produces the same shape for restore previews.
export type ScheduleChange =
  | { slotId: string; clubId: string; month: string; change: 'meetingAdded' | 'meetingRemoved'; meeting: string | null }
  | { slotId: string; clubId: string; month: string; change: 'meetingMoved'; from: string; to: string }
  | { slotId: string; clubId: string; month: string; change: 'assignmentAdded' | 'assignmentRemoved'; kitId: string; locked: boolean }
  | { slotId: string; clubId: string; month: string; change: 'kitChanged'; from: string; to: string }
  | { slotId: string; clubId: string; month: string; change: 'loanDatesChanged'; from: { ready: string; due: string }; to: { ready: string; due: string } }
  | { slotId: string; clubId: string; month: string; change: 'locked' | 'unlocked' };

type Version = { slots: readonly Slot[]; assignments: readonly Pick<Assignment, 'slotId' | 'kitId' | 'ready' | 'due' | 'locked'>[] };

export function scheduleDiff(before: Version, after: Version): ScheduleChange[] {
  const changes: ScheduleChange[] = [];
  const beforeSlots = new Map(before.slots.map((slot) => [slot.id, slot]));
  const afterSlots = new Map(after.slots.map((slot) => [slot.id, slot]));
  const beforeBySlot = new Map(before.assignments.map((a) => [a.slotId, a]));
  const afterBySlot = new Map(after.assignments.map((a) => [a.slotId, a]));
  for (const slotId of [...new Set([...beforeSlots.keys(), ...afterSlots.keys()])].sort()) {
    const from = beforeSlots.get(slotId);
    const to = afterSlots.get(slotId);
    const { clubId, month } = (to ?? from)!;
    const base = { slotId, clubId, month };
    if (!from) changes.push({ ...base, change: 'meetingAdded', meeting: to!.meeting });
    else if (!to) changes.push({ ...base, change: 'meetingRemoved', meeting: from.meeting });
    else if (from.meeting !== to.meeting || from.month !== to.month) {
      changes.push({ ...base, change: 'meetingMoved', from: from.meeting ?? from.month, to: to.meeting ?? to.month });
    }
    const was = beforeBySlot.get(slotId);
    const now = afterBySlot.get(slotId);
    if (was && !now) changes.push({ ...base, change: 'assignmentRemoved', kitId: was.kitId, locked: was.locked });
    else if (!was && now) changes.push({ ...base, change: 'assignmentAdded', kitId: now.kitId, locked: now.locked });
    else if (was && now) {
      if (was.kitId !== now.kitId) changes.push({ ...base, change: 'kitChanged', from: was.kitId, to: now.kitId });
      if (was.ready !== now.ready || was.due !== now.due) {
        changes.push({ ...base, change: 'loanDatesChanged', from: { ready: was.ready, due: was.due }, to: { ready: now.ready, due: now.due } });
      }
      if (was.locked !== now.locked) changes.push({ ...base, change: now.locked ? 'locked' : 'unlocked' });
    }
  }
  return changes;
}

// Meetings that exist in the new version and differ from the old one, for grid markers.
export function changedSlotIds(changes: readonly ScheduleChange[]): Set<string> {
  return new Set(changes.filter((change) => change.change !== 'meetingRemoved').map((change) => change.slotId));
}

const day = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDay(value) : value;

// A sentence for one change; kitName turns a kit id into a title and barcode.
export function describeChange(change: ScheduleChange, kitName: (kitId: string) => string): string {
  switch (change.change) {
    case 'meetingAdded': return `New meeting${change.meeting ? ` on ${day(change.meeting)}` : ` in ${change.month}`}`;
    case 'meetingRemoved': return `Meeting${change.meeting ? ` on ${day(change.meeting)}` : ` in ${change.month}`} removed`;
    case 'meetingMoved': return `Meeting moved from ${day(change.from)} to ${day(change.to)}`;
    case 'assignmentAdded': return `${kitName(change.kitId)} assigned`;
    case 'assignmentRemoved': return `${kitName(change.kitId)} unassigned${change.locked ? ' (was locked)' : ''}`;
    case 'kitChanged': return `${kitName(change.from)} replaced by ${kitName(change.to)}`;
    case 'loanDatesChanged': return `Loan dates changed from ${day(change.from.ready)}–${day(change.from.due)} to ${day(change.to.ready)}–${day(change.to.due)}`;
    case 'locked': return 'Assignment locked';
    case 'unlocked': return 'Assignment unlocked';
  }
}
