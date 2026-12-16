import type { Data, Person } from '../domain/model';

// A link that opens the join page with a code already filled in. Without an origin it is only an address in the app.
export function joinUrl(origin: string, code: string): string {
  return `${origin}/join?code=${encodeURIComponent(code)}`;
}

export function readCode(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

// Links used to name a library and a member, and needed no secret. They no longer open anything.
export function isRetiredLink(pathname: string, params: Record<string, string | string[] | undefined>): boolean {
  return ['/preferences', '/schedule', '/club-schedule'].includes(pathname) &&
    (params.serviceId !== undefined || params.personId !== undefined || (pathname === '/club-schedule' && params.clubId !== undefined));
}
export const retiredLinkNotice = 'This link no longer works. Ask your library for your club’s new code or link.';

// A club's members by name. Only members can be signed in by a link.
export function clubMembers(data: Pick<Data, 'people' | 'memberships'>, clubId: string): { person: Person; leader: boolean }[] {
  const leaders = new Map(data.memberships.filter((membership) => membership.clubId === clubId).map((membership) => [membership.personId, membership.leader]));
  return data.people.filter((person) => person.role === 'member' && leaders.has(person.id))
    .map((person) => ({ person, leader: !!leaders.get(person.id) }))
    .sort((a, b) => a.person.name.localeCompare(b.person.name) || a.person.id.localeCompare(b.person.id));
}
