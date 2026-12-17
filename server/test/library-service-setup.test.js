const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const test = require('node:test');

const databaseUrl = process.env.TEST_LIBRARY_DATABASE_URL;
const enabled = Boolean(databaseUrl && process.env.TEST_DATABASE_CONFIRM === 'isolated');

test('guided setup and deletion are atomic, scoped and retry-safe', { skip: !enabled }, async (t) => {
  process.env.DATABASE_URL = databaseUrl;
  const { getPool, withLibraryService, withTransaction } = require('../src/db');
  const pool = getPool();
  const app = require('../src/app').createApp(async () => ({ uid: 'setup-test-admin' }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await pool.end(); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = (path, { method = 'GET', body, service, auth = true } = {}) => fetch(base + path, {
    method,
    headers: {
      ...(auth ? { Authorization: 'Bearer test-token' } : {}),
      ...(service ? { 'X-Library-Service-Id': service } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const setup = {
    requestId: randomUUID(), name: 'Test library', branches: ['Main'],
    titles: [{ name: 'Fictional title', author: 'Fictional author', isbn: '', copies: 10 }],
    clubs: [{ id: randomUUID(), name: 'Test club', branch: 'Main', size: 10, meetingWeekday: 2, meetingOccurrence: -1 }],
  };
  const slot = { id: randomUUID(), clubId: setup.clubs[0].id, month: '2099-02', meeting: null };
  setup.plan = { name: 'Test plan', startsOn: '2099-02-01', endsOn: '2099-12-31', deadline: '2099-01-01', openVoting: true, slots: [slot] };
  // Ids are unique across libraries, so a second library needs its own.
  const other = (changes = {}) => {
    const clubId = randomUUID();
    return { ...setup, requestId: randomUUID(), clubs: [{ ...setup.clubs[0], id: clubId }],
      plan: { ...setup.plan, slots: [{ ...slot, id: randomUUID(), clubId }] }, ...changes };
  };
  assert.equal((await call('/library-services/setup', { method: 'POST', auth: false, body: setup })).status, 401);
  for (const bad of [{ titles: [] }, { branches: [] }, { clubs: [] }, { clubs: [{ ...setup.clubs[0], branch: 'Elsewhere' }] },
    { plan: { ...setup.plan, deadline: null } }, { plan: { ...setup.plan, deadline: '2000-01-01' } },
    { plan: { ...setup.plan, slots: [{ ...slot, clubId: 'another-club' }] } },
    { loanDays: 0 }, { loanDays: 366 }, { bufferDays: -1 }, { loanDays: '28' }, { titles: [{ ...setup.titles[0], branch: 'Elsewhere' }] },
    ...[{ cadence: 3 }, { pickupOffsetDays: 8 }, { skipMonths: 4096 }, { address: 5 }].map((rule) => ({ clubs: [{ ...setup.clubs[0], ...rule }] }))]) {
    assert.equal((await call('/library-services/setup', { method: 'POST', body: { ...setup, ...bad } })).status, 400, JSON.stringify(bad));
  }
  const firstResponse = await call('/library-services/setup', { method: 'POST', body: setup });
  assert.equal(firstResponse.status, 201);
  const first = await firstResponse.json();
  assert.equal(first.clubs.length, 1);
  assert.match(first.clubs[0].code, /^[0-9A-Z]{5}-[0-9A-Z]{5}$/);
  const retry = await call('/library-services/setup', { method: 'POST', body: setup });
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), first);
  assert.equal((await call('/library-services/setup', { method: 'POST', body: { ...setup, name: 'Changed' } })).status, 409);
  assert.deepEqual(await (await call(`/library-services/setup/${setup.requestId}`)).json(), first);
  const secondResponse = await call('/library-services/setup', { method: 'POST', body: other({ name: 'Other library' }) });
  assert.equal(secondResponse.status, 201);
  const second = await secondResponse.json();
  const bare = await call('/library-services/setup', { method: 'POST', body: { ...setup, requestId: randomUUID(), titles: [], clubs: [], plan: null } });
  assert.equal(bare.status, 201);
  const bareService = await bare.json();
  assert.deepEqual(bareService.clubs, []);
  await t.test('a waiting read rejects a service deleted before its lock is acquired', async () => {
    const transientId = randomUUID();
    await pool.query('INSERT INTO library_services(id,name) VALUES($1,$2)', [transientId, 'Transient']);
    let release;
    let acquired;
    const ready = new Promise((resolve) => { acquired = resolve; });
    const deletion = withLibraryService(transientId, () => withTransaction(async (c) => {
      acquired();
      await new Promise((resolve) => { release = resolve; });
      await c.query('DELETE FROM library_services WHERE id=$1', [transientId]);
    }, { exclusiveService: true }));
    await ready;
    const read = withLibraryService(transientId, () => withTransaction(
      (c) => c.query('SELECT id FROM library_services WHERE id=$1', [transientId]), { readOnly: true }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    release();
    await deletion;
    await assert.rejects(read, { status: 404 });
  });
  const kits = await (await call('/kits', { service: first.id })).json();
  const cycles = await (await call('/cycles', { service: first.id })).json();
  assert.equal(kits.length, 1);
  assert.equal(kits[0].copies, 10);
  assert.match(kits[0].barcode, /^starter-/);
  assert.equal(cycles[0].votingOpen, true);
  assert.deepEqual(cycles[0].slots.map(({ clubId, month }) => [clubId, month]), [[setup.clubs[0].id, '2099-02']]);
  const club = (await (await call('/clubs', { service: first.id })).json())[0];
  assert.deepEqual([club.meetingWeekday, club.meetingOccurrence], [2, -1]);
  const details = (service) => withLibraryService(service, () => withTransaction(async (c) => {
    const rows = async (sql) => (await c.query(sql, [service])).rows;
    return { lending: await rows('SELECT loan_days,buffer_days FROM lending_settings WHERE library_service_id=$1'),
      kits: await rows('SELECT branch FROM kits WHERE library_service_id=$1'),
      clubs: await rows('SELECT cadence::int,pickup_offset_days,skip_months,pickup,address FROM clubs WHERE library_service_id=$1') };
  }));
  assert.deepEqual(await details(first.id), { lending: [{ loan_days: 28, buffer_days: 3 }], kits: [{ branch: 'Main' }],
    clubs: [{ cadence: 1, pickup_offset_days: -7, skip_months: 0, pickup: 'pickup', address: '' }] });
  assert.equal((await call(`/kits/${kits[0].id}/events`, { method: 'POST', service: first.id,
    body: { action: 'reserved', at: '2099-01-01T00:00:00Z', notes: '', revision: kits[0].revision } })).status, 201);
  const previewPath = `/library-services/${first.id}/deletion-preview`;
  const preview = await (await call(previewPath, { method: 'POST' })).json();
  assert.equal(preview.counts.circulation_events, 1);
  assert.equal((await call('/users', { method: 'POST', service: first.id, body: { name: 'Another member', role: 'member' } })).status, 201);
  const deletionPath = `/library-services/${first.id}`;
  assert.equal((await call(deletionPath, { method: 'DELETE', body: { name: first.name, token: preview.token, acknowledge: true } })).status, 409);
  const current = await (await call(previewPath, { method: 'POST' })).json();
  assert.equal((await call(deletionPath, { method: 'DELETE', auth: false, body: { name: first.name, token: current.token, acknowledge: true } })).status, 401);
  assert.equal((await call(deletionPath, { method: 'DELETE', body: { name: 'wrong', token: current.token, acknowledge: true } })).status, 409);

  await t.test('deletion rolls back and restores the circulation trigger', {
    skip: !process.env.TEST_LIBRARY_ADMIN_DATABASE_URL,
  }, async () => {
    const { Client } = require('pg');
    const admin = new Client({ connectionString: process.env.TEST_LIBRARY_ADMIN_DATABASE_URL });
    await admin.connect();
    const table = `setup_blocker_${randomUUID().replace(/-/g, '')}`;
    let created = false;
    try {
      const location = 'SELECT current_database() AS database, inet_server_addr()::text AS address, inet_server_port() AS port';
      assert.deepEqual((await admin.query(location)).rows[0], (await pool.query(location)).rows[0]);
      await admin.query(`CREATE TABLE ${table} (service_id text REFERENCES library_services(id))`);
      created = true;
      await admin.query(`INSERT INTO ${table}(service_id) VALUES($1)`, [first.id]);
      assert.equal((await call(deletionPath, { method: 'DELETE', body: { name: first.name, token: current.token, acknowledge: true } })).status, 409);
      assert.equal((await (await call('/kits', { service: first.id })).json()).length, 1);
      const rolledBack = await (await call(previewPath, { method: 'POST' })).json();
      assert.equal(rolledBack.counts.circulation_events, 1);
      const trigger = await pool.query("SELECT tgenabled FROM pg_trigger WHERE tgrelid = 'circulation_events'::regclass AND tgname = 'circulation_events_append_only'");
      assert.equal(trigger.rows[0].tgenabled, 'O');
    } finally {
      if (created) await admin.query(`DROP TABLE ${table}`);
      await admin.end();
    }
  });

  let release;
  let acquired;
  const ready = new Promise((resolve) => { acquired = resolve; });
  const held = withLibraryService(first.id, () => withTransaction(async () => {
    acquired();
    await new Promise((resolve) => { release = resolve; });
  }));
  await ready;
  let finished = false;
  const deleting = call(deletionPath, { method: 'DELETE', body: { name: first.name, token: current.token, acknowledge: true } })
    .then((response) => { finished = true; return response; });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(finished, false);
  release();
  await held;
  assert.equal((await deleting).status, 204);
  assert.equal((await call('/kits', { service: first.id })).status, 404);
  assert.equal((await (await call('/kits', { service: second.id })).json()).length, 1);
  const remove = async (service) => {
    const { token } = await (await call(`/library-services/${service.id}/deletion-preview`, { method: 'POST' })).json();
    assert.equal((await call(`/library-services/${service.id}`, { method: 'DELETE', body: { name: service.name, token, acknowledge: true } })).status, 204);
  };
  for (const service of [second, bareService]) await remove(service);
  const ruled = other({ branches: ['Central', 'West'], loanDays: 42, bufferDays: 0, titles: [{ ...setup.titles[0], branch: 'West' }] });
  ruled.clubs = [{ ...ruled.clubs[0], branch: 'West', cadence: 2, pickupOffsetDays: 3, skipMonths: 2049, address: ' 1 High St ' }];
  const ruledService = await (await call('/library-services/setup', { method: 'POST', body: ruled })).json();
  assert.deepEqual(await details(ruledService.id), { lending: [{ loan_days: 42, buffer_days: 0 }], kits: [{ branch: 'West' }],
    clubs: [{ cadence: 2, pickup_offset_days: 3, skip_months: 2049, pickup: 'delivery', address: '1 High St' }] });
  await remove(ruledService);
  const made = [];
  for (let index = 0; index < 5; index++) made.push(await (await call('/library-services', { method: 'POST', body: { name: 'Limit', branch: 'Main' } })).json());
  assert.equal((await call('/library-services', { method: 'POST', body: { name: 'Limit', branch: 'Main' } })).status, 409);
  assert.equal((await call('/library-services/setup', { method: 'POST', body: other() })).status, 409);
  for (const service of made) await remove(service);
});
