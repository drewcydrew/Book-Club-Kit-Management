import assert from 'node:assert/strict';
import test from 'node:test';
import type { Data, Person } from '../src/domain/model';
import { clubMembers, isRetiredLink, joinUrl, readCode } from '../src/state/member-link';

const person = (id: string, name = id, role: Person['role'] = 'member'): Person => ({ id, name, role, revision: 1 });

test('a join link carries its code, and reads back as it was built', () => {
  const url = new URL(joinUrl('https://app.example', 'ABCDE-12345'));
  assert.equal(url.pathname, '/join');
  assert.equal(readCode(url.searchParams.get('code') ?? undefined), 'ABCDE-12345');
  assert.equal(joinUrl('', 'ABCDE-12345'), '/join?code=ABCDE-12345');
  assert.equal(readCode(undefined), '');
  assert.equal(readCode(['a', 'b']), '');
});

test('links that named a library or member are recognised, and ordinary addresses are not', () => {
  assert.equal(isRetiredLink('/schedule', { serviceId: 's', personId: 'p' }), true);
  assert.equal(isRetiredLink('/preferences', { serviceId: 's' }), true);
  assert.equal(isRetiredLink('/club-schedule', { clubId: 'c' }), true);
  assert.equal(isRetiredLink('/schedule', { clubId: 'c' }), false);
  assert.equal(isRetiredLink('/schedule', {}), false);
  assert.equal(isRetiredLink('/catalog', { serviceId: 's', personId: 'p' }), false);
});

test('club members exclude staff and mark leaders', () => {
  const data = { people: [person('b', 'Bea'), person('a', 'Ada'), person('s', 'Sam', 'staff'), person('x', 'Xan')],
    memberships: [{ clubId: 'c', personId: 'b', leader: false }, { clubId: 'c', personId: 'a', leader: true }, { clubId: 'c', personId: 's', leader: false }, { clubId: 'd', personId: 'x', leader: false }] } as unknown as Data;
  assert.deepEqual(clubMembers(data, 'c').map((member) => [member.person.name, member.leader]), [['Ada', true], ['Bea', false]]);
  assert.deepEqual(clubMembers(data, 'none'), []);
});
