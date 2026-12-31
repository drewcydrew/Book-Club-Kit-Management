const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const test = require('node:test');
const { Pool } = require('pg');

const url = process.env.TEST_DATABASE_URL;
const enabled = Boolean(url && process.env.TEST_DATABASE_CONFIRM === 'isolated');

test('accounts and members can delete themselves', { skip: !enabled, timeout: 60000 }, async (t) => {
  const schema = `deletion_${randomBytes(8).toString('hex')}`;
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
  // The token is the uid. "old:" in front of it stands for a sign-in from an hour ago.
  server = require('../src/app').createApp(async (token) => {
    const uid = token.replace(/^old:/, '');
    return { uid, email: `${uid}@example.test`, name: `Name ${uid}`, auth_time: Date.now() / 1000 - (uid === token ? 1 : 3600) };
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function call(path, { as, member, guest, service, method = 'GET', body } = {}) {
    const credential = as ? `Bearer ${as}` : member ? `Member ${member}` : guest ? `Guest ${guest}` : null;
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method, headers: { ...(credential ? { Authorization: credential } : {}), ...(service ? { 'X-Library-Service-Id': service } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, json: response.status === 204 ? null : await response.json() };
  }
  async function ok(path, options, status = 200) {
    const result = await call(path, options);
    assert.equal(result.status, status, `${path}: ${JSON.stringify(result.json)}`);
    return result.json;
  }
  const inside = (service, sql, args) => db.withLibraryService(service, () => pool.query(sql, args));
  const create = async (as, name) => (await ok('/library-services', { as, method: 'POST', body: { name, branch: 'Main' } }, 201)).id;
  const invite = async (from, to, service) => {
    const { code } = await ok('/staff-invites', { as: from, service, method: 'POST', body: {} }, 201);
    await ok('/access-codes/redeem', { as: to, method: 'POST', body: { code } });
    await ok('/session', { as: to, service });
  };
  const remove = (as, deleteLibraries = []) => call('/account', { as, method: 'DELETE', body: { acknowledge: true, deleteLibraries } });
  const exists = async (service) => (await pool.query('SELECT 1 FROM library_services WHERE id=$1', [service])).rowCount > 0;
  // Every row in every table that mentions a value, looking inside each library in turn.
  async function mentions(value) {
    const tables = (await pool.query("SELECT table_name AS name FROM information_schema.tables WHERE table_schema=$1 AND table_type='BASE TABLE'", [schema])).rows;
    const services = (await pool.query('SELECT id FROM library_services')).rows;
    const found = new Set();
    for (const service of services) for (const { name } of tables) {
      if ((await inside(service.id, `SELECT 1 FROM "${name}" t WHERE strpos(row_to_json(t)::text,$1)>0 LIMIT 1`, [value])).rowCount) found.add(name);
    }
    return [...found].sort();
  }

  await t.test('libraries nobody else can open go, and shared ones stay without a trace of the account', async () => {
    const own = await create('leaver', 'Own');
    const shared = await create('leaver', 'Shared');
    const former = await create('colleague', 'Former');
    await ok('/session', { as: 'leaver', service: shared });
    await invite('leaver', 'colleague', shared);
    await invite('colleague', 'leaver', former);
    await ok('/library-access/leaver', { as: 'colleague', service: former, method: 'DELETE' }, 204);
    await ok('/staff-invites', { as: 'leaver', service: shared, method: 'POST', body: {} }, 201);
    const club = await ok('/clubs', { as: 'leaver', service: shared, method: 'POST', body: { name: 'Club', branch: 'Main', size: 5, cadence: 1,
      meetingWeekday: 1, meetingOccurrence: 1, pickupOffsetDays: -7, skipMonths: 0, pickup: 'pickup', address: '' } }, 201);
    const { code } = await ok(`/clubs/${club.id}/access-code`, { as: 'leaver', service: shared, method: 'POST', body: {} });
    await inside(shared, "UPDATE clubs SET archived_by='leaver' WHERE id=$1", [club.id]);
    await inside(shared, "INSERT INTO cycles(id,name,starts_on,ends_on,status,archived_by) VALUES('plan','Plan','2027-01-01','2027-12-31','drafted','leaver')");
    await inside(shared, "INSERT INTO cycle_working_drafts(cycle_id,base_revision,payload,updated_by) VALUES('plan',1,'{}','leaver')");
    await inside(shared, `INSERT INTO schedule_checkpoints(id,cycle_id,cycle_name,kind,reason,created_by,cycle_status,cycle_revision,content_hash,payload,summary)
      VALUES('check','plan','Plan','manual','manual','leaver','drafted',1,'${'a'.repeat(64)}','{}','{}')`);
    const demo = (await ok('/demo-library', { as: 'leaver', method: 'POST' })).library.id;

    const { libraries } = await ok('/account/deletion', { as: 'leaver' });
    assert.deepEqual(libraries.map((item) => [item.id, item.demo, item.outcome]), [[own, false, 'delete'], [shared, false, 'leave'], [demo, true, 'delete']]);
    const before = await mentions('leaver');
    for (const table of ['access_codes', 'clubs', 'cycle_working_drafts', 'cycles', 'demo_libraries', 'firebase_identities', 'library_access', 'library_services', 'people', 'schedule_checkpoints']) assert.ok(before.includes(table), table);

    assert.equal((await remove('old:leaver', [own])).status, 403);
    assert.equal((await remove('leaver')).status, 409);
    assert.equal((await call('/account', { as: 'leaver', method: 'DELETE', body: { deleteLibraries: [own] } })).status, 400);
    assert.deepEqual(await mentions('leaver'), before);

    assert.equal((await remove('leaver', [own])).status, 204);
    assert.deepEqual([await exists(own), await exists(demo), await exists(shared), await exists(former)], [false, false, true, true]);
    assert.deepEqual(await mentions('leaver'), []);
    // Colleagues and members carry on.
    await ok('/session', { as: 'colleague', service: shared });
    await ok('/access-codes/preview', { method: 'POST', body: { code } });
    // Sent again after a lost answer.
    assert.equal((await remove('leaver', [own])).status, 204);
  });

  await t.test('two last administrators leaving together never leave a library nobody can open', async () => {
    const service = await create('first', 'Pair');
    await invite('first', 'second', service);
    const results = await Promise.all([remove('first'), remove('second')]);
    // One of them is always left as the only administrator, and must agree to delete it.
    assert.deepEqual(results.map((result) => result.status).sort(), [204, 409]);
    const left = results[0].status === 409 ? 'first' : 'second';
    assert.equal((await ok('/account/deletion', { as: left })).libraries[0].outcome, 'delete');
    assert.equal((await remove(left, [service])).status, 204);
    assert.equal(await exists(service), false);
  });

  await t.test('a member can delete themselves and their votes, and nobody else’s', async () => {
    await pool.query("INSERT INTO library_access(uid,library_service_id) VALUES('staff','hume')");
    const { code } = await ok('/clubs/c1/access-code', { as: 'staff', service: 'hume', method: 'POST', body: {} });
    const count = async (table, personId) => (await inside('hume', `SELECT count(*)::int AS count FROM ${table} WHERE person_id=$1`, [personId])).rows[0].count;
    const others = async () => (await inside('hume', "SELECT * FROM ballot_marks WHERE person_id<>'p3' ORDER BY person_id,cycle_id,club_id,title_id")).rows;
    const join = async () => (await ok('/member-sessions', { method: 'POST', body: { code, personId: 'p3' } }, 201)).token;
    const [phone, tablet] = [await join(), await join()];
    assert.ok(await count('ballots', 'p3') > 0 && await count('ballot_marks', 'p3') > 0);
    const kept = await others();
    const version = async () => (await inside('hume', "SELECT revision FROM membership_versions WHERE club_id='c1'")).rows[0]?.revision ?? 0;
    const old = await version();
    await ok('/member-session/person', { member: phone, method: 'DELETE' }, 204);
    for (const table of ['ballots', 'ballot_marks', 'memberships', 'member_sessions']) assert.equal(await count(table, 'p3'), 0, table);
    assert.equal((await inside('hume', "SELECT 1 FROM people WHERE id='p3'")).rowCount, 0);
    assert.deepEqual(await others(), kept);
    assert.ok(await version() > old);
    assert.equal((await call('/member-session', { member: tablet })).status, 401);
  });

  await t.test('staff can remove and block a member who has voted', async () => {
    const service = 'hume';
    const people = (await inside(service, "SELECT p.id,p.revision FROM people p JOIN memberships m ON m.person_id=p.id WHERE m.club_id='c1' AND p.role='member' AND EXISTS (SELECT 1 FROM ballot_marks b WHERE b.person_id=p.id) ORDER BY p.id")).rows;
    assert.ok(people.length >= 1);
    const [target] = people;
    const { code } = await ok('/clubs/c1/access-code', { as: 'staff', service, method: 'POST', body: {} });
    const { token: member } = await ok('/member-sessions', { method: 'POST', body: { code, personId: target.id } }, 201);
    const { token: other } = await ok('/member-sessions', { method: 'POST', body: { code, name: 'Bystander' } }, 201);
    const kept = async () => (await inside(service, 'SELECT * FROM ballot_marks WHERE person_id<>$1 ORDER BY person_id,cycle_id,club_id,title_id', [target.id])).rows;
    const before = await kept();
    const block = (options, revision = target.revision) => call(`/users/${target.id}/block`, { method: 'POST', body: { revision }, ...options });
    await create('outsider', 'Elsewhere');
    assert.equal((await block({ member: other })).status, 403);
    assert.equal((await block({ as: 'outsider', service })).status, 404);
    assert.equal((await block({})).status, 401);
    assert.equal((await block({ as: 'staff', service }, target.revision + 1)).status, 409);
    await ok('/member-session', { member });

    const { clubIds } = (await block({ as: 'staff', service })).json;
    assert.ok(clubIds.includes('c1'));
    for (const table of ['ballots', 'ballot_marks', 'memberships', 'member_sessions']) assert.equal((await inside(service, `SELECT 1 FROM ${table} WHERE person_id=$1`, [target.id])).rowCount, 0, table);
    assert.equal((await inside(service, 'SELECT 1 FROM people WHERE id=$1', [target.id])).rowCount, 0);
    assert.deepEqual(await kept(), before);
    assert.equal((await call('/member-session', { member })).status, 401);
    // Nobody can come in with the old code, and there is a new one to send.
    assert.equal((await call('/member-session', { member: other })).status, 401);
    assert.notEqual((await call('/access-codes/preview', { method: 'POST', body: { code } })).status, 200);
    const { code: next } = await ok('/clubs/c1/access-code', { as: 'staff', service, method: 'POST', body: {} });
    assert.notEqual(next, code);
    await ok('/access-codes/preview', { method: 'POST', body: { code: next } });
    // Accounts are managed under People with access instead.
    const self = await ok('/session', { as: 'staff', service });
    assert.equal((await call(`/users/${self.id}/block`, { as: 'staff', service, method: 'POST', body: { revision: self.revision } })).status, 409);
  });

  await t.test('only accounts can use account deletion, and only members can use theirs', async () => {
    const { code } = await ok('/clubs/c1/access-code', { as: 'staff', service: 'hume', method: 'POST', body: {} });
    const { token: member } = await ok('/member-sessions', { method: 'POST', body: { code, name: 'New member' } }, 201);
    const { token: guest } = await ok('/demo-sessions', { method: 'POST', body: {} }, 201);
    for (const who of [{ member }, { guest }]) {
      assert.equal((await call('/account/deletion', who)).status, 403);
      assert.equal((await call('/account', { ...who, method: 'DELETE', body: { acknowledge: true, deleteLibraries: [] } })).status, 403);
    }
    assert.equal((await call('/account', { method: 'DELETE' })).status, 401);
    assert.equal((await call('/member-session/person', { as: 'staff', method: 'DELETE' })).status, 403);
  });
});
