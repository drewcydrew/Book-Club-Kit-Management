import { today } from './dates';
import type { Data } from './model';

// What archiving the club removes from active schedules, worked out from the loaded data so
// staff see it before confirming. The server takes a checkpoint of each affected cycle first.
export function clubArchiveSummary(data: Data, clubId: string) {
  const cycles = data.cycles.map((cycle) => ({
    cycle,
    meetings: cycle.slots.filter((slot) => slot.clubId === clubId).length,
    assignments: data.assignments.filter((a) => a.cycleId === cycle.id && a.clubId === clubId),
  })).filter((item) => item.meetings > 0);
  const now = today();
  const kitsOut = [...new Set(cycles.flatMap((item) => item.assignments)
    .filter((a) => a.ready <= now && data.kits.find((kit) => kit.id === a.kitId)?.status === 'out')
    .map((a) => data.kits.find((kit) => kit.id === a.kitId)?.barcode ?? a.kitId))];
  return { cycles, kitsOut, upcoming: cycles.flatMap((item) => item.assignments).filter((a) => a.meeting >= now).length };
}
