import type { Data, Person } from '../domain/model';

// Links that staff share with members. Opening one on a new device signs in as the member it names.
export type MemberLink = { serviceId: string; personId?: string };
export type StartupLink =
  | { kind: 'member'; link: MemberLink }
  // The club schedule page these named is gone, and they name no member, so they can only choose the library.
  | { kind: 'club'; serviceId?: string }
  | { kind: 'invalid' };

type Params = Record<string, string | string[] | undefined>;
const text = (value: string | string[] | undefined) => typeof value === 'string' && value ? value : undefined;

export function memberLinkUrl(origin: string, page: 'preferences' | 'schedule', { serviceId, personId, clubId }: { serviceId: string; personId: string; clubId?: string }): string {
  return `${origin}/${page}?serviceId=${encodeURIComponent(serviceId)}&personId=${encodeURIComponent(personId)}${clubId ? `&clubId=${encodeURIComponent(clubId)}` : ''}`;
}

// Reads the address the app was opened with. Libraries can use the same member ids, so a member needs their library.
export function readStartupLink(pathname: string, params: Params): StartupLink | null {
  if (pathname === '/club-schedule') return params.serviceId === undefined && params.clubId === undefined ? null : { kind: 'club', serviceId: text(params.serviceId) };
  if (pathname !== '/preferences' && pathname !== '/schedule') return null;
  if (params.serviceId === undefined && params.personId === undefined) return null;
  const serviceId = text(params.serviceId);
  const personId = text(params.personId);
  if (!serviceId || (params.personId !== undefined && !personId)) return { kind: 'invalid' };
  return { kind: 'member', link: { serviceId, personId } };
}

export const linkNotices = {
  club: 'This link has been replaced. Choose your user, or ask your library for a new link.',
  library: 'The library in this link is not available. Ask your library for a new link.',
  member: 'The member in this link is not available. Choose your user, or ask your library for a new link.',
  invalid: 'This link is not complete. Ask your library for a new link.',
};

// Who a device starts as: the member in the link, then whoever is already chosen, then the member remembered from last time.
export function startingMember(people: readonly Person[], linked: string | undefined, chosen: string, remembered: string | undefined): string {
  const member = (id: string | undefined) => !!id && people.some((person) => person.id === id && person.role === 'member');
  return [linked, chosen, remembered].find(member) ?? '';
}

// A club's members by name. Only members can be signed in by a link.
export function clubMembers(data: Pick<Data, 'people' | 'memberships'>, clubId: string): { person: Person; leader: boolean }[] {
  const leaders = new Map(data.memberships.filter((membership) => membership.clubId === clubId).map((membership) => [membership.personId, membership.leader]));
  return data.people.filter((person) => person.role === 'member' && leaders.has(person.id))
    .map((person) => ({ person, leader: !!leaders.get(person.id) }))
    .sort((a, b) => a.person.name.localeCompare(b.person.name) || a.person.id.localeCompare(b.person.id));
}
