import assert from 'node:assert/strict';
import test from 'node:test';
import type { Data, Person } from '../src/domain/model';
import { clubMembers, memberLinkUrl, readStartupLink, startingMember } from '../src/state/member-link';

const person = (id: string, name = id, role: Person['role'] = 'member'): Person => ({ id, name, role, revision: 1 });

test('a shared link reads back as it was built', () => {
  const url = new URL(memberLinkUrl('https://app.example', 'schedule', { serviceId: 'a&b', personId: 'p 1', clubId: 'c/1' }));
  assert.equal(url.pathname, '/schedule');
  assert.equal(url.searchParams.get('clubId'), 'c/1');
  assert.deepEqual(readStartupLink(url.pathname, Object.fromEntries(url.searchParams)), { kind: 'member', link: { serviceId: 'a&b', personId: 'p 1' } });
  assert.equal(memberLinkUrl('', 'preferences', { serviceId: 's', personId: 'p' }), '/preferences?serviceId=s&personId=p');
});

test('ordinary addresses are not links, and incomplete or repeated details are refused', () => {
  assert.equal(readStartupLink('/schedule', {}), null);
  assert.equal(readStartupLink('/schedule', { cycle: '2027' }), null);
  assert.equal(readStartupLink('/catalog', { serviceId: 's', personId: 'p' }), null);
  assert.deepEqual(readStartupLink('/schedule', { personId: 'p' }), { kind: 'invalid' });
  assert.deepEqual(readStartupLink('/schedule', { serviceId: 's', personId: '' }), { kind: 'invalid' });
  assert.deepEqual(readStartupLink('/schedule', { serviceId: ['s', 't'], personId: 'p' }), { kind: 'invalid' });
  assert.deepEqual(readStartupLink('/preferences', { serviceId: 's' }), { kind: 'member', link: { serviceId: 's', personId: undefined } });
});

test('old club schedule links keep only their library', () => {
  assert.deepEqual(readStartupLink('/club-schedule', { serviceId: 's', clubId: 'c' }), { kind: 'club', serviceId: 's' });
  assert.deepEqual(readStartupLink('/club-schedule', { clubId: 'c' }), { kind: 'club', serviceId: undefined });
  assert.equal(readStartupLink('/club-schedule', {}), null);
});

test('a device starts as the linked member, then the chosen one, then the remembered one', () => {
  const people = [person('a'), person('b'), person('c'), person('staff', 'Staff', 'admin')];
  assert.equal(startingMember(people, 'a', 'b', 'c'), 'a');
  assert.equal(startingMember(people, undefined, 'b', 'c'), 'b');
  assert.equal(startingMember(people, 'gone', '', 'c'), 'c');
  assert.equal(startingMember(people, 'staff', '', 'gone'), '');
});

test('club members exclude staff and mark leaders', () => {
  const data = { people: [person('b', 'Bea'), person('a', 'Ada'), person('s', 'Sam', 'staff'), person('x', 'Xan')],
    memberships: [{ clubId: 'c', personId: 'b', leader: false }, { clubId: 'c', personId: 'a', leader: true }, { clubId: 'c', personId: 's', leader: false }, { clubId: 'd', personId: 'x', leader: false }] } as unknown as Data;
  assert.deepEqual(clubMembers(data, 'c').map((member) => [member.person.name, member.leader]), [['Ada', true], ['Bea', false]]);
  assert.deepEqual(clubMembers(data, 'none'), []);
});
