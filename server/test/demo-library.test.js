const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const test = require('node:test');
const { Pool } = require('pg');

const url = process.env.TEST_DATABASE_URL;
const enabled = Boolean(url && process.env.TEST_DATABASE_CONFIRM === 'isolated');

test('each account can have its own demo library', { skip: !enabled, timeout: 60000 }, async (t) => {
  const schema = `demo_${randomBytes(8).toString('hex')}`;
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
  // Any token is a valid account here: the token is the uid.
  server = require('../src/app').createApp(async (token) => ({ uid: token, email: `${token}@example.test` })).listen(0, '127.0.0.1');
  await once(server, 'listening');
  async function call(path, { as, service, body, method = body ? 'POST' : 'GET', revision } = {}, status = 200) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method, headers: {
        ...(as ? { Authorization: `Bearer ${as}` } : {}), ...(service ? { 'X-Library-Service-Id': service } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}), ...(revision ? { 'If-Match': String(revision) } : {}),
      }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = response.status === 204 ? null : await response.json();
    assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(json)}`);
    return json;
  }
  const open = (as, firstVisit = false) => call('/demo-library', { as, body: { firstVisit } });
  const rows = (service, sql, args) => db.withLibraryService(service, () => pool.query(sql, args)).then((result) => result.rows);

  if ((await pool.query("SELECT 1 FROM pg_roles WHERE rolname='bookclub_api'")).rowCount) {
    for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
      assert.equal((await pool.query("SELECT has_table_privilege('bookclub_api',to_regclass('demo_libraries'),$1) AS granted", [privilege])).rows[0].granted, true, privilege);
    }
  }

  await call('/demo-library', { body: {} }, 401);
  // Two requests at once, as when a page loads twice.
  const [first, again] = await Promise.all([open('ana', true), open('ana', true)]);
  assert.deepEqual(first, again);
  const demo = first.library;
  assert.equal(demo.demo, true);
  assert.deepEqual(await call('/library-services', { as: 'ana' }), [demo]);

  await t.test('it is filled in, and only its account can open it', async () => {
    const person = await call('/session', { as: 'ana', service: demo.id });
    const view = await call(`/users/${person.id}/views/schedule`, { as: 'ana', service: demo.id });
    assert.equal(view.clubs.length, 5);
    assert.equal(view.cycles.filter((cycle) => cycle.active).length, 1);
    assert.equal(view.cycles.filter((cycle) => cycle.votingOpen).length, 1);
    assert.equal(view.assignments.length, 40);
    const other = (await open('ben', true)).library;
    assert.notEqual(other.id, demo.id);
    await call('/session', { as: 'ben', service: demo.id }, 404);
    await call(`/library-services/${demo.id}/deletion-preview`, { as: 'ben', body: {} }, 404);
  });

  await t.test('circulation history can only be deleted with its book or library', async () => {
    await assert.rejects(rows(demo.id, 'DELETE FROM circulation_events'), { code: '55000' });
    await assert.rejects(db.withLibraryService(demo.id, () => db.withTransaction(async (c) => {
      await c.query("SELECT set_config('app.deleting_events_of','another-library',true)");
      await c.query('DELETE FROM circulation_events');
    })), { code: '55000' });
    await assert.rejects(db.withLibraryService(demo.id, () => db.withTransaction(async (c) => {
      await c.query("SELECT set_config('app.deleting_events_of',$1,true)", [demo.id]);
      await c.query("UPDATE circulation_events SET notes='changed'");
    })), { code: '55000' });
    const [title] = await rows(demo.id, 'SELECT t.id,t.revision FROM titles t JOIN kits k ON k.title_id=t.id JOIN circulation_events e ON e.kit_id=k.id LIMIT 1');
    await call(`/titles/${title.id}`, { as: 'ana', service: demo.id, method: 'DELETE', revision: title.revision }, 204);
  });

  await t.test('nobody else can be invited, and it does not count as a library they created', async () => {
    await call('/staff-invites', { as: 'ana', service: demo.id, body: {} }, 409);
    for (let index = 0; index < 5; index += 1) await call('/library-services', { as: 'ana', body: { name: `Library ${index}`, branch: 'Main' } }, 201);
    await call('/library-services', { as: 'ana', body: { name: 'One too many', branch: 'Main' } }, 409);
    const libraries = await call('/library-services', { as: 'ana' });
    assert.deepEqual(libraries.map((library) => library.demo), [false, false, false, false, false, true]);
  });

  await t.test('starting again replaces an edited demo', async () => {
    const [kit] = await rows(demo.id, "SELECT id,revision FROM kits WHERE status='available' LIMIT 1");
    await call(`/kits/${kit.id}/events`, { as: 'ana', service: demo.id, body: { id: randomUUID(), action: 'picked up', at: new Date().toISOString(), notes: '', revision: kit.revision } }, 201);
    const [club] = await rows(demo.id, 'SELECT id FROM clubs LIMIT 1');
    const { code } = await call(`/clubs/${club.id}/access-code`, { as: 'ana', service: demo.id, body: {} });
    const { library } = await call('/demo-library/restart', { as: 'ana', body: {} });
    assert.notEqual(library.id, demo.id);
    await call('/session', { as: 'ana', service: demo.id }, 404);
    await call('/access-codes/preview', { body: { code } }, 404);
    assert.equal((await rows(library.id, 'SELECT id FROM titles')).length, 24);
    assert.equal((await pool.query('SELECT 1 FROM library_services WHERE id=$1', [demo.id])).rowCount, 0);
  });

  await t.test('a deleted demo comes back only when asked for', async () => {
    const { library } = await open('ana');
    const { token } = await call(`/library-services/${library.id}/deletion-preview`, { as: 'ana', body: {} });
    await call(`/library-services/${library.id}`, { as: 'ana', method: 'DELETE', body: { name: library.name, token, acknowledge: true } }, 204);
    assert.deepEqual(await open('ana', true), { library: null });
    assert.ok((await open('ana')).library.id);
  });

  await t.test('the grant script leaves demos out of every library', async () => {
    const { grantLibraryAccess } = require('../src/grant-library-access');
    const { services } = await grantLibraryAccess(pool, [{ uid: 'owner', email: 'owner@example.test' }],
      { emails: ['owner@example.test'], exclude: [], allUsers: false, service: null, allServices: true, apply: false });
    assert.equal(services.length, 6);
    assert.ok(services.every((service) => !service.name.includes('demo')));
  });
});
