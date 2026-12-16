const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const test = require('node:test');
const { Pool } = require('pg');
const { normaliseCode } = require('../src/access');
const { grantLibraryAccess, parseArguments } = require('../src/grant-library-access');
const { rateLimit } = require('../src/rate-limit');

test('codes ignore case, spacing and look-alike letters', () => {
  assert.equal(normaliseCode(' abcde-fgh10 '), 'ABCDEFGH10');
  assert.equal(normaliseCode('ABCDE FGHIO'), 'ABCDEFGH10');
  for (const value of ['', 'ABCDE', 'ABCDE-FGHJU', 'ABCDE-FGHJKM', null, 1, 'A'.repeat(500)]) assert.equal(normaliseCode(value), null);
});

test('the rate limit counts per key', () => {
  const limit = rateLimit({ max: 2, windowMs: 60000, message: 'Slow down.' });
  limit.add('a'); limit.check('a'); limit.add('a');
  assert.throws(() => limit.check('a'), { status: 429 });
  limit.check('b');
});

test('the grant script needs one clear choice of libraries and accounts', () => {
  assert.deepEqual(parseArguments(['--service', 'hume', '--all-firebase-users', '--exclude', 'A@x.test']).exclude, ['a@x.test']);
  for (const args of [[], ['--service', 'hume'], ['--all-services', '--service', 'hume', '--email', 'a'], ['--all-services', '--email', 'a', '--all-firebase-users'],
    ['--service', 'hume', '--email', 'a', '--exclude', 'b'], ['--service'], ['--service', '--apply'], ['--what']]) assert.throws(() => parseArguments(args), /npm run/);
});

const url = process.env.TEST_DATABASE_URL;
const enabled = Boolean(url && process.env.TEST_DATABASE_CONFIRM === 'isolated');

test('libraries are private to linked accounts and to members with a club code', { skip: !enabled, timeout: 60000 }, async (t) => {
  const schema = `access_${randomBytes(8).toString('hex')}`;
  const admin = new Pool({ connectionString: url });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  process.env.DATABASE_URL = url;
  process.env.PGOPTIONS = `-c search_path=${schema}`;
  const db = require('../src/db');
  const pool = db.getPool();
  let server;
  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await pool.end();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  });
  await require('../src/migrate').migrate(pool);
  await require('../src/seed').seed(pool);
  // Any token is a valid account here: the token is the uid.
  server = require('../src/app').createApp(async (token) => ({ uid: token, email: `${token}@example.test`, name: `Name ${token}` })).listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function call(path, { as, member, service, method = 'GET', body, revision } = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method, headers: {
        ...(as ? { Authorization: `Bearer ${as}` } : member ? { Authorization: `Member ${member}` } : {}),
        ...(service ? { 'X-Library-Service-Id': service } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(revision === undefined ? {} : { 'If-Match': String(revision) }),
      }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, json: response.status === 204 ? null : await response.json() };
  }
  async function ok(path, options, status = 200) {
    const result = await call(path, options);
    assert.equal(result.status, status, `${path}: ${JSON.stringify(result.json)}`);
    return result.json;
  }
  async function refused(path, options, status) {
    const result = await call(path, options);
    assert.equal(result.status, status, `${options?.method ?? 'GET'} ${path}: ${JSON.stringify(result.json)}`);
    return result.json.error;
  }
  const setRole = (personId, role) => db.withLibraryService('hume', () => pool.query('UPDATE people SET role=$2 WHERE id=$1', [personId, role]));

  // Local tests run the API as the tables' owner, so a missing grant to the deployed role needs its own check.
  if ((await pool.query("SELECT 1 FROM pg_roles WHERE rolname='bookclub_api'")).rowCount) {
    for (const table of ['library_access', 'access_codes', 'member_sessions']) for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
      assert.equal((await pool.query("SELECT has_table_privilege('bookclub_api',to_regclass($1),$2) AS granted", [table, privilege])).rows[0].granted, true, `${privilege} ${table}`);
    }
  }

  // The script links existing accounts, and writes nothing until told to.
  const accounts = [{ uid: 'owner', email: 'Owner@example.test' }, { uid: 'colleague', email: 'colleague@example.test' }, { uid: 'stranger', email: 'stranger@example.test' }];
  const everyone = ['--service', 'hume', '--all-firebase-users', '--exclude', 'stranger@example.test'];
  assert.equal((await grantLibraryAccess(pool, accounts, parseArguments(everyone))).added, 2);
  assert.deepEqual(await ok('/library-services', { as: 'owner' }), []);
  assert.equal((await grantLibraryAccess(pool, accounts, parseArguments([...everyone, '--apply']))).added, 2);
  assert.equal((await grantLibraryAccess(pool, accounts, parseArguments([...everyone, '--apply']))).added, 0);
  await assert.rejects(grantLibraryAccess(pool, accounts, parseArguments(['--service', 'hume', '--email', 'nobody@example.test'])), /nobody/);

  await t.test('an account without access can do nothing in a library', async () => {
    assert.deepEqual((await ok('/library-services', { as: 'owner' })).map((item) => item.id), ['hume']);
    assert.deepEqual(await ok('/library-services', { as: 'stranger' }), []);
    for (const [method, path] of [['GET', '/session'], ['GET', '/shared'], ['GET', '/users'], ['GET', '/titles'], ['GET', '/clubs'], ['GET', '/cycles'],
      ['GET', '/users/p3/views/preferences'], ['GET', '/club-schedules'], ['PUT', '/settings'], ['POST', '/titles'], ['POST', '/clubs/c1/access-code'],
      ['POST', '/staff-invites'], ['GET', '/library-access'], ['DELETE', '/library-access/owner']]) {
      await refused(path, { as: 'stranger', service: 'hume', method }, 404);
    }
    await refused('/library-services/hume/deletion-preview', { as: 'stranger', method: 'POST', body: {} }, 404);
    await refused('/library-services/hume', { as: 'stranger', method: 'DELETE', body: { name: 'Hume', token: 'a'.repeat(64), acknowledge: true } }, 404);
    // The same answer as for a library that doesn't exist.
    assert.equal(await refused('/session', { as: 'stranger', service: 'hume' }, 404), await refused('/session', { as: 'stranger', service: 'nowhere' }, 404));
    const person = await ok('/session', { as: 'owner', service: 'hume' });
    assert.deepEqual([person.name, person.role], ['Name owner', 'admin']);
  });

  await t.test('nothing works without signing in, including what old links named', async () => {
    for (const [method, path] of [['GET', '/library-services'], ['GET', '/users'], ['GET', '/users/p3/views/preferences'], ['GET', '/users/p3/views/schedule'],
      ['GET', '/club-schedules/c1'], ['PUT', '/cycles/cycle1/clubs/c1/ballots/p3'], ['PUT', '/cycles/cycle1/clubs/c1/ranking'], ['DELETE', '/users/p3/clubs/c1'], ['GET', '/covers']]) {
      await refused(path, { service: 'hume', method }, 401);
    }
  });

  const own = await ok('/library-services', { as: 'stranger', method: 'POST', body: { name: 'Own library', branch: 'Main' } }, 201);
  const club = await ok('/clubs', { as: 'stranger', service: own.id, method: 'POST', body: { name: 'Elsewhere club', branch: 'Main', size: 5, cadence: 1,
    meetingWeekday: 1, meetingOccurrence: 1, pickupOffsetDays: -7, skipMonths: 0, pickup: 'pickup', address: '' } }, 201);
  const codeOf = async (clubId, as, service, reset = false) => (await ok(`/clubs/${clubId}/access-code`, { as, service, method: 'POST', body: { reset } })).code;

  await t.test('someone who creates a library sees only that library', async () => {
    assert.deepEqual((await ok('/library-services', { as: 'stranger' })).map((item) => item.id), [own.id]);
    assert.deepEqual((await ok('/library-services', { as: 'owner' })).map((item) => item.id), ['hume']);
    assert.deepEqual(await ok('/titles', { as: 'stranger', service: own.id }), []);
    await refused(`/library-services/${own.id}/deletion-preview`, { as: 'owner', method: 'POST', body: {} }, 404);
    // A club in another library can't be given a code through one you can open.
    await refused('/clubs/c1/access-code', { as: 'stranger', service: own.id, method: 'POST', body: {} }, 404);
  });

  let code = await codeOf('c1', 'owner', 'hume');
  await t.test('a club code signs a device in as one member of one library', async () => {
    assert.equal(await codeOf('c1', 'colleague', 'hume'), code);
    const preview = await ok('/access-codes/preview', { method: 'POST', body: { code: code.toLowerCase().replace('-', ' ') } });
    assert.deepEqual([preview.kind, preview.library], ['club', 'Hume']);
    const ids = preview.members.map((member) => member.id);
    assert.ok(ids.includes('p3') && ids.includes('p4') && !ids.includes('p1'));
    await refused('/access-codes/preview', { method: 'POST', body: { code: '00000-00000' } }, 404);
    await refused('/member-sessions', { method: 'POST', body: { code: '00000-00000', name: 'Guess' } }, 404);
    await refused('/member-sessions', { method: 'POST', body: { code } }, 400);
    await refused('/member-sessions', { method: 'POST', body: { code, personId: 'p1' } }, 404);

    const existing = await ok('/member-sessions', { method: 'POST', body: { code, personId: 'p4' } }, 201);
    assert.deepEqual([existing.service.id, existing.person.id, existing.person.role], ['hume', 'p4', 'member']);
    const p4 = { member: existing.token };
    assert.equal((await ok('/member-session', p4)).person.id, 'p4');
    // The library comes from the session, whatever the request says.
    const view = await ok('/users/p4/views/preferences', { ...p4, service: own.id });
    assert.deepEqual(view.clubs.map((item) => item.id), ['c1']);
    const people = await ok('/users', p4);
    assert.ok(people.some((person) => person.id === 'p4') && people.every((person) => person.role === 'member'));
    for (const [method, path] of [['GET', '/users/p3/views/preferences'], ['GET', '/users/p4/views/admin'], ['GET', '/shared'], ['GET', '/titles'], ['GET', '/library-services'],
      ['PUT', '/cycles/cycle1/clubs/c1/ballots/p3'], ['PUT', '/users/p4/clubs/c2'], ['POST', '/clubs/c1/access-code'], ['GET', '/library-access'], ['POST', '/access-codes/redeem']]) {
      await refused(path, { ...p4, method }, 403);
    }
    await ok('/cycles/cycle1/clubs/c1/ballots/p4', { ...p4, method: 'PUT', body: { marks: { t2: 'selected' }, ranking: ['t2'],
      revision: view.ballots.find((ballot) => ballot.clubId === 'c1')?.revision ?? 0 } });
    // Only a leader can finalize, and only as themselves.
    const { revision } = await ok('/cycles/cycle1', { as: 'owner', service: 'hume' });
    await refused('/cycles/cycle1/clubs/c1/ranking', { ...p4, method: 'PUT', body: { ranking: ['t1'], revision, personId: 'p3' } }, 404);
    const leader = await ok('/member-sessions', { method: 'POST', body: { code, personId: 'p3' } }, 201);
    await ok('/cycles/cycle1/clubs/c1/ranking', { member: leader.token, method: 'PUT', body: { ranking: ['t1'], revision } });
    await ok('/users/p3/clubs/c1/cycles/cycle1/review', { member: leader.token });
  });

  await t.test('new members join by name, and other clubs by their own code', async () => {
    const joined = await ok('/member-sessions', { method: 'POST', body: { code, name: '  New Person ' } }, 201);
    assert.equal(joined.person.name, 'New Person');
    assert.match(await refused('/member-sessions', { method: 'POST', body: { code, name: 'new person' } }, 409), /already in this club/);
    const second = await codeOf('c2', 'owner', 'hume');
    assert.equal((await ok('/member-session/clubs', { member: joined.token, method: 'POST', body: { code: second } })).id, 'c2');
    const view = await ok(`/users/${joined.person.id}/views/home`, { member: joined.token });
    assert.deepEqual(view.clubs.map((item) => item.id), ['c1', 'c2']);
    const { revision } = view.membershipRevisions.find((item) => item.clubId === 'c2');
    await ok(`/users/${joined.person.id}/clubs/c2`, { member: joined.token, method: 'DELETE', revision });
    const elsewhere = await codeOf(club.id, 'stranger', own.id);
    assert.match(await refused('/member-session/clubs', { member: joined.token, method: 'POST', body: { code: elsewhere } }, 409), /different library/);
    await ok('/member-session', { member: joined.token, method: 'DELETE' }, 204);
    await refused('/member-session', { member: joined.token }, 401);
  });

  await t.test('resetting a code ends the sessions it started, and archiving a club stops it', async () => {
    const { token } = await ok('/member-sessions', { method: 'POST', body: { code, personId: 'p4' } }, 201);
    const next = await codeOf('c1', 'owner', 'hume', true);
    assert.notEqual(next, code);
    await refused('/member-session', { member: token }, 401);
    await refused('/access-codes/preview', { method: 'POST', body: { code } }, 404);
    code = next;
    // Promoting a person must not turn their device into a staff session.
    const promoted = await ok('/member-sessions', { method: 'POST', body: { code, personId: 'p4' } }, 201);
    await setRole('p4', 'staff');
    await refused('/users/p4/views/schedule', { member: promoted.token }, 403);
    await setRole('p4', 'member');
    const elsewhere = await codeOf(club.id, 'stranger', own.id);
    await ok(`/clubs/${club.id}/archive`, { as: 'stranger', service: own.id, method: 'POST', body: { revision: club.revision } });
    await refused('/access-codes/preview', { method: 'POST', body: { code: elsewhere } }, 404);
  });

  await t.test('a staff invite links one account, once', async () => {
    const invite = await ok('/staff-invites', { as: 'owner', service: 'hume', method: 'POST', body: {} }, 201);
    assert.deepEqual(await ok('/access-codes/preview', { method: 'POST', body: { code: invite.code } }), { kind: 'staff', library: 'Hume' });
    await refused('/member-sessions', { method: 'POST', body: { code: invite.code, name: 'Sneaky' } }, 409);
    await refused('/access-codes/redeem', { method: 'POST', body: { code: invite.code } }, 401);
    await refused('/access-codes/redeem', { as: 'newcomer', method: 'POST', body: { code } }, 409);
    // Using it with an account that already has access leaves it for the person it was meant for.
    await ok('/access-codes/redeem', { as: 'owner', method: 'POST', body: { code: invite.code } });
    const results = await Promise.all(['newcomer', 'latecomer'].map((as) => call('/access-codes/redeem', { as, method: 'POST', body: { code: invite.code } })));
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 404]);
    const winner = results[0].status === 200 ? 'newcomer' : 'latecomer';
    assert.deepEqual((await ok('/library-services', { as: winner })).map((item) => item.id), ['hume']);
    const expired = await ok('/staff-invites', { as: 'owner', service: 'hume', method: 'POST', body: {} }, 201);
    await pool.query("UPDATE access_codes SET expires_at=now()-interval '1 minute' WHERE kind='staff' AND used_at IS NULL");
    await refused('/access-codes/redeem', { as: 'late', method: 'POST', body: { code: expired.code } }, 404);

    const open = await ok('/staff-invites', { as: winner, service: 'hume', method: 'POST', body: {} }, 201);
    const access = await ok('/library-access', { as: 'owner', service: 'hume' });
    assert.deepEqual(access.filter((account) => account.you).map((account) => account.uid), ['owner']);
    await ok(`/library-access/${winner}`, { as: 'owner', service: 'hume', method: 'DELETE' }, 204);
    await refused('/session', { as: winner, service: 'hume' }, 404);
    // Their unused invites go with them.
    await refused('/access-codes/preview', { method: 'POST', body: { code: open.code } }, 404);
    await ok('/library-access/colleague', { as: 'owner', service: 'hume', method: 'DELETE' }, 204);
    assert.match(await refused('/library-access/owner', { as: 'owner', service: 'hume', method: 'DELETE' }, 409), /last account/);
  });

  await t.test('deleting a library removes its access and codes', async () => {
    const { token, service } = await ok(`/library-services/${own.id}/deletion-preview`, { as: 'stranger', method: 'POST', body: {} });
    await ok(`/library-services/${own.id}`, { as: 'stranger', method: 'DELETE', body: { name: service.name, token, acknowledge: true } }, 204);
    for (const table of ['library_access', 'access_codes', 'member_sessions']) {
      assert.equal((await pool.query(`SELECT 1 FROM ${table} WHERE library_service_id=$1`, [own.id])).rowCount, 0, table);
    }
  });
});
