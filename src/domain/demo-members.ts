import type { Data } from './model';
import { votingPlan } from './plans';
import type { PickerOption } from './search';

// Everyone in a club whose side of the demo can be seen: club by club, the leader first, saying who hasn't voted yet.
export function demoMembers(data: Pick<Data, 'people' | 'clubs' | 'memberships' | 'cycles' | 'ballots'>): PickerOption[] {
  const open = votingPlan(data.cycles);
  const people = new Map(data.people.filter((person) => person.role === 'member').map((person) => [person.id, person]));
  const voted = new Set(data.ballots.filter((ballot) => ballot.cycleId === open?.id && Object.keys(ballot.marks).length > 0).map((ballot) => `${ballot.clubId}:${ballot.personId}`));
  const details = new Map<string, string[]>();
  for (const club of [...data.clubs].sort((a, b) => a.name.localeCompare(b.name))) {
    const members = data.memberships.filter((item) => item.clubId === club.id && people.has(item.personId))
      .sort((a, b) => Number(b.leader) - Number(a.leader) || people.get(a.personId)!.name.localeCompare(people.get(b.personId)!.name));
    for (const { personId, leader } of members) {
      const detail = [club.name, leader && 'leader', open && !voted.has(`${club.id}:${personId}`) && 'hasn’t voted yet'].filter(Boolean).join(', ');
      details.set(personId, [...details.get(personId) ?? [], detail]);
    }
  }
  return [...details].map(([id, clubs]) => ({ id, label: people.get(id)!.name, detail: clubs.join('. '), group: 'all' }));
}
