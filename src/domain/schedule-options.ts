import { validDate } from './dates';
import { clashGap, describeGap, describeIssue, type LoanClashIssue } from './assignment-issue';
import { assignmentIssues, longLoanIssue, previousMeetingFor, rankings, windowFor } from './logic';
import type { Assignment, Cycle, Data, Kit, Slot, Title } from './model';

export type ScheduleTitleGroup = {
  titleId: string;
  title: Title | undefined;
  rank: number | null;
  alreadyAssigned: boolean;
  kits: Kit[];
};

// gap: days between the worst return-to-pickup clash and the next pickup. Negative means an overlap.
export type KitPreview = { state: 'clear' | 'warning' | 'unknown'; messages: string[]; gap?: number };
export type ScheduleTier = 'available' | 'difficult' | 'impossible';

export function kitTier(preview: KitPreview): ScheduleTier {
  return preview.state === 'clear' ? 'available' : preview.state === 'warning' ? 'difficult' : 'impossible';
}

const tierRank: Record<ScheduleTier, number> = { available: 0, difficult: 1, impossible: 2 };

// A title is only as hard to choose as its easiest kit. No kits means it cannot be chosen.
export function titleTier(previews: KitPreview[]): ScheduleTier {
  return previews.map(kitTier).sort((a, b) => tierRank[a] - tierRank[b])[0] ?? 'impossible';
}

// The easiest kit sets the title's score, so a title is scored by its largest gap. Null when no kit has a timing clash.
export function difficultyScore(previews: KitPreview[]): number | null {
  const gaps = previews.flatMap((preview) => preview.gap === undefined ? [] : [preview.gap]);
  return gaps.length ? Math.max(...gaps) : null;
}

// Explains a difficult title: its gap when it has a timing clash, otherwise the best kit's own readable problem.
export function difficultReason(previews: KitPreview[], score: number | null): string {
  if (score !== null) return describeGap(score);
  const best = previews.filter((preview) => preview.messages.length > 0)
    .sort((a, b) => a.messages.length - b.messages.length)[0];
  return best?.messages[0] ?? 'You can still choose one.';
}

// Orders from least to most problematic: largest gap first, overlaps (negative) last, unmeasured titles at the end.
export function bySeverity(a: number | null, b: number | null): number {
  if (a === null || b === null) return (a === null ? 1 : 0) - (b === null ? 1 : 0);
  return b - a;
}

// Available first, then difficult, then not possible. Within a tier, ranked titles come before unranked, then least severe first.
export function compareScheduleTitles(a: { tier: ScheduleTier; rank: number | null; score: number | null }, b: { tier: ScheduleTier; rank: number | null; score: number | null }): number {
  return tierRank[a.tier] - tierRank[b.tier] || Number(a.rank === null) - Number(b.rank === null) || bySeverity(a.score, b.score);
}

// Null for available titles; otherwise the reason a title is difficult or cannot be chosen.
export function titleReason(group: ScheduleTitleGroup, tier: ScheduleTier, previews: KitPreview[], score: number | null): string | null {
  return tier === 'available' ? null
    : tier === 'difficult' ? `Every kit has a conflict. ${difficultReason(previews, score)}`
    : !group.title ? 'This title is missing from the library.'
    : group.kits.length ? 'Its kits cannot be checked right now.' : 'No physical kits available.';
}

export function scheduleTitleGroups(data: Data, cycle: Cycle, slot: Slot, assignments: Assignment[]): ScheduleTitleGroup[] {
  const priority = cycle.finalized[slot.clubId] ?? rankings(data, cycle, slot.clubId, true);
  const ranks = new Map(priority.map((titleId, index) => [titleId, index + 1]));
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const assignedTitles = new Set(assignments.filter((a) => a.cycleId === cycle.id && a.clubId === slot.clubId && a.slotId !== slot.id)
    .map((a) => kits.get(a.kitId)?.titleId).filter((titleId): titleId is string => !!titleId));
  const grouped = new Map<string, Kit[]>();
  for (const kit of data.kits) {
    const group = grouped.get(kit.titleId) ?? [];
    group.push(kit);
    grouped.set(kit.titleId, group);
  }
  for (const titleId of priority) if (!grouped.has(titleId)) grouped.set(titleId, []);
  const section = (group: ScheduleTitleGroup) => group.rank === null ? 2 : group.alreadyAssigned ? 1 : 0;
  return [...grouped].map(([titleId, group]): ScheduleTitleGroup => ({
    titleId, title: titles.get(titleId), rank: ranks.get(titleId) ?? null, alreadyAssigned: assignedTitles.has(titleId),
    kits: group.sort((a, b) => a.barcode.localeCompare(b.barcode) || a.branch.localeCompare(b.branch) || a.id.localeCompare(b.id)),
  })).sort((a, b) => section(a) - section(b) || (a.rank ?? 0) - (b.rank ?? 0)
    || (a.title?.name ?? '').localeCompare(b.title?.name ?? '') || a.titleId.localeCompare(b.titleId));
}

export function filterScheduleTitleGroups(groups: ScheduleTitleGroup[], query: string): ScheduleTitleGroup[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return groups.filter((group) => {
    const text = [group.title?.name, group.title?.author, group.title?.isbn, group.titleId,
      ...group.kits.flatMap((kit) => [kit.barcode, kit.branch])].join(' ').toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export function previewScheduleKit(data: Data, cycle: Cycle, slot: Slot, meeting: string, selected: Assignment | undefined,
  kit: Kit, assignments: Assignment[], stale: boolean, kitsById: ReadonlyMap<string, Kit>, titlesById: ReadonlyMap<string, Title>): KitPreview {
  if (stale) return { state: 'unknown', messages: ['Shared data changed; refresh and restart before relying on this preview.'] };
  if (!validDate(meeting) || !validDate(cycle.deadline) || !meeting.startsWith(`${slot.month}-`) || meeting <= cycle.deadline || (slot.meeting && meeting !== slot.meeting)) {
    return { state: 'unknown', messages: ['Enter a valid meeting date for this slot before checking conflicts.'] };
  }
  if (!Number.isFinite(data.library.loanDays) || !Number.isFinite(data.library.bufferDays)) {
    return { state: 'unknown', messages: ['Loan settings are unavailable.'] };
  }
  if (!cycle.slots.some((value) => value.id === slot.id && value.clubId === slot.clubId) ||
      !data.clubs.some((club) => club.id === slot.clubId) || !kitsById.has(kit.id) || !titlesById.has(kit.titleId)) {
    return { state: 'unknown', messages: ['A meeting, club, kit or title is unavailable.'] };
  }
  const others = assignments.filter((a) => a.cycleId !== cycle.id || a.slotId !== slot.id);
  if ((selected && selected.meeting === meeting && (!validDate(selected.ready) || !validDate(selected.due) ||
      selected.ready > meeting || selected.due < meeting)) ||
      others.some((a) => {
        const otherKit = kitsById.get(a.kitId);
        const otherCycle = a.cycleId === cycle.id ? cycle : data.cycles.find((item) => item.id === a.cycleId);
        const otherSlot = otherCycle?.slots.find((item) => item.id === a.slotId && item.clubId === a.clubId);
        return (a.kitId === kit.id && (!validDate(a.ready) || !validDate(a.meeting) || !validDate(a.due) ||
          a.ready > a.meeting || a.meeting > a.due || !otherSlot ||
          (otherSlot.meeting ? otherSlot.meeting !== a.meeting : !a.meeting.startsWith(`${otherSlot.month}-`)) ||
          !data.clubs.some((club) => club.id === a.clubId))) ||
          (a.cycleId === cycle.id && a.clubId === slot.clubId && (!otherKit || !titlesById.has(otherKit.titleId)));
      })) {
    return { state: 'unknown', messages: ['A related assignment has invalid dates or unavailable references.'] };
  }
  let previewId = selected?.id ?? `preview:${cycle.id}:${slot.id}`;
  if (selected && others.some((a) => a.id === previewId)) return { state: 'unknown', messages: ['Assignment identifiers conflict. Refresh the schedule.'] };
  while (others.some((a) => a.id === previewId)) previewId += ':';
  const club = data.clubs.find((item) => item.id === slot.clubId);
  if (!club) return { state: 'unknown', messages: ['A meeting, club, kit or title is unavailable.'] };
  const previousMeeting = previousMeetingFor(cycle, slot, club, (slotId) => others.find((a) => a.slotId === slotId && a.cycleId === cycle.id)?.meeting);
  const fresh = windowFor(data, club, meeting, previousMeeting);
  const candidate: Assignment = { id: previewId, cycleId: cycle.id, slotId: slot.id, clubId: slot.clubId,
    kitId: kit.id, ...fresh, locked: false };
  if (selected && selected.meeting === meeting) { candidate.ready = selected.ready; candidate.due = selected.due; }
  const scoped: Data = { ...data, cycles: [...data.cycles.filter((item) => item.id !== cycle.id), cycle] };
  const issues = assignmentIssues(scoped, candidate, [...others, candidate], kitsById);
  const overrun = longLoanIssue(scoped, candidate);
  if (overrun) issues.push(overrun);
  const messages = [...new Set(issues.map((issue) => describeIssue(scoped, issue)))];
  if (!(selected && selected.meeting === meeting) && fresh.ready <= cycle.deadline) {
    messages.unshift(`The pickup date ${fresh.ready} must be after the preference deadline.`);
  }
  const gaps = issues.filter((issue): issue is LoanClashIssue => issue.kind === 'loanClash').map(clashGap);
  return { state: messages.length ? 'warning' : 'clear', messages, gap: gaps.length ? Math.min(...gaps) : undefined };
}
