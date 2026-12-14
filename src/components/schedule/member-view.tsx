import { memberScheduleMeetings, memberVisibleCycle } from '../../domain/cycle-overview';
import { today } from '../../domain/dates';
import type { Cycle, Data } from '../../domain/model';
import { MemberSchedule, type MemberView } from '../member-schedule';
import { Note } from '../ui';

// What one member sees of a cycle. It reads the published schedule only, never the draft.
export function StaffMemberSchedule({ data, cycle, personId, view }: { data: Data; cycle: Cycle; personId: string | null; view: MemberView }) {
  const person = data.people.find((item) => item.id === personId);
  if (!person) return <Note>Choose a member to see their schedule as they see it.</Note>;
  if (!memberVisibleCycle(cycle)) return <Note>{`${cycle.name} isn't published yet, so ${person.name} can't see a schedule for it.`}</Note>;
  const clubIds = data.memberships.filter((membership) => membership.personId === person.id).map((membership) => membership.clubId);
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  return <MemberSchedule key={`${person.id}:${cycle.id}`} view={view} meetings={memberScheduleMeetings(data, clubIds).filter((meeting) => meeting.cycle.id === cycle.id)} today={today()}
    emptyMessage={`${person.name}'s clubs have no meetings in ${cycle.name}.`}
    titleFor={(assignment) => titles.get(kits.get(assignment.kitId)?.titleId ?? '')} titleIdFor={(assignment) => kits.get(assignment.kitId)?.titleId}
    clubNameFor={(clubId) => data.clubs.find((club) => club.id === clubId)?.name ?? 'Unavailable club'} />;
}
