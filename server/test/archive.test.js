const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const test = require('node:test');
const { Pool } = require('pg');
const { app, fetchAuthenticated: fetch } = require('../test-support/authenticated-app');

const url = process.env.TEST_DATABASE_URL;
const enabled = Boolean(url && process.env.TEST_DATABASE_CONFIRM === 'isolated');

test('archiving clubs and plans hides them, keeps their data and restores it', { skip: !enabled, timeout: 30000 }, async (t) => {
  const schema = `archive_${randomBytes(8).toString('hex')}`;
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
  await require('../test-support/authenticated-app').grantTestAccess(pool);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  async function req(path, method = 'GET', body, headers = {}) {
    const response = await fetch(base + path, {
      method, headers: { 'X-Library-Service-Id': 'hume', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, json: response.status === 204 ? null : await response.json() };
  }
  const sql = (callback) => db.withLibraryService('hume', () => db.withTransaction(callback));
  const snapshot = async () => (await req('/api/shared')).json;
  const current = async () => (await snapshot()).cycles.find((item) => item.id === 'cycle1');
  const club = async (clubId) => (await snapshot()).clubs.find((item) => item.id === clubId);
  const view = async (personId, name) => (await req(`/api/users/${personId}/views/${name}`)).json;
  const plus = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);
  const cycleUrl = '/api/cycles/cycle1';
  const draftUrl = `${cycleUrl}/draft`;
  const assignmentKeys = (rows) => rows.filter((a) => a.cycleId === 'cycle1').map((a) => `${a.slotId}:${a.clubId}:${a.kitId}`).sort();

  // Publish a schedule for both clubs.
  let cycle = await current();
  const kitBySlot = { s1: 'k1', s2: 'k4', s3: 'k3', s4: 'k5' };
  const assignments = cycle.slots.map((slot) => {
    const ready = plus(slot.meeting, -21);
    return { id: `a-${slot.id}`, cycleId: cycle.id, slotId: slot.id, clubId: slot.clubId, kitId: kitBySlot[slot.id],
      ready, meeting: slot.meeting, due: plus(ready, 28), locked: false };
  });
  const validation = await req(`${cycleUrl}/schedule/validate`, 'POST', { revision: cycle.revision, assignments, publish: true, unlockIds: [] });
  assert.equal(validation.status, 200, JSON.stringify(validation.json));
  assert.equal((await req(`${cycleUrl}/schedule`, 'PUT', { revision: cycle.revision, assignments, publish: true, unlockIds: [],
    validationToken: validation.json.token, acknowledge: true })).status, 200);
  const { revision } = await current();
  const activation = await req(`${cycleUrl}/activate/preview`, 'POST', { revision });
  assert.equal((await req(`${cycleUrl}/activate`, 'POST', { revision, token: activation.json.token, acknowledge: true })).status, 200);
  const published = assignmentKeys((await snapshot()).assignments);
  assert.equal(published.length, 4);

  // An active club can't be deleted outright; it must be archived first.
  let westside = await club('c2');
  const early = await req('/api/clubs/c2/deletion-preview', 'POST', { revision: westside.revision });
  assert.equal(early.status, 409);
  assert.match(early.json.error, /Archive the club/);

  // A club with a kit picked up on its current loan can't be archived.
  await sql((c) => c.query("UPDATE schedule_assignments SET ready=CURRENT_DATE-1 WHERE id='a-s2'"));
  const pickup = await req('/api/kits/k4/events', 'POST', { id: 'pickup-k4', action: 'picked up', at: new Date().toISOString(), notes: '', revision: 1 });
  assert.equal(pickup.status, 201, JSON.stringify(pickup.json));
  const blocked = await req('/api/clubs/c2/archive', 'POST', { revision: westside.revision });
  assert.equal(blocked.status, 409);
  assert.match(blocked.json.error, /KIT-104 is picked up/);
  // Once the kit is returned, archiving goes ahead.
  await sql((c) => c.query("UPDATE schedule_assignments SET ready=meeting-21 WHERE id='a-s2'"));
  assert.equal((await req('/api/kits/k4/events', 'POST', { id: 'return-k4', action: 'returned', at: new Date().toISOString(), notes: '', revision: 2 })).status, 201);

  const archived = await req('/api/clubs/c2/archive', 'POST', { revision: westside.revision });
  assert.equal(archived.status, 200, JSON.stringify(archived.json));
  assert.deepEqual(archived.json.removed, { cycles: 1, slots: 2, assignments: 2 });
  let state = await snapshot();
  assert.ok(!state.clubs.some((item) => item.id === 'c2'), 'archived clubs leave the club list');
  assert.ok(!state.memberships.some((item) => item.clubId === 'c2'));
  assert.ok(!state.ballots.some((item) => item.clubId === 'c2'));
  assert.deepEqual(state.cycles.find((item) => item.id === 'cycle1').slots.map((slot) => slot.id).sort(), ['s1', 's3']);
  assert.deepEqual(assignmentKeys(state.assignments), published.filter((key) => !key.includes(':c2:')));
  assert.deepEqual((await view('p1', 'clubs')).archivedClubs.map((item) => item.id), ['c2']);
  assert.equal((await view('p1', 'admin')).archivedClubs, undefined);
  assert.deepEqual((await view('p5', 'schedule')).clubs, [], 'members of an archived club no longer see it');
  const archivePoint = (await req('/api/checkpoints?cycleId=cycle1')).json[0];
  assert.equal(archivePoint.reason, 'before_club_archive');
  assert.equal(archivePoint.clubId, 'c2');
  assert.equal(archivePoint.label, 'Westside Stories');

  // Restoring the club brings it back without meetings, and points to the checkpoint that has them.
  westside = (await view('p1', 'clubs')).archivedClubs[0];
  const restored = await req('/api/clubs/c2/restore', 'POST', { revision: westside.revision });
  assert.equal(restored.status, 200, JSON.stringify(restored.json));
  assert.deepEqual(restored.json.checkpoints.map(({ checkpointId, cycleId, meetings, assignments: count }) => ({ checkpointId, cycleId, meetings, count })),
    [{ checkpointId: archivePoint.id, cycleId: 'cycle1', meetings: 2, count: 2 }]);
  assert.ok((await club('c2')), 'the club is listed again');
  assert.equal((await current()).slots.length, 2);

  // Restoring just that club's meetings leaves the other club's live schedule as it is.
  const preview = await req(`/api/checkpoints/${archivePoint.id}/restore/preview`, 'POST', { clubId: 'c2' });
  assert.equal(preview.status, 200, JSON.stringify(preview.json));
  assert.equal(preview.json.clubId, 'c2');
  assert.deepEqual(preview.json.restored, { slots: 4, assignments: 4 });
  assert.ok(preview.json.changes.every((change) => change.clubId === 'c2'), JSON.stringify(preview.json.changes));
  const restore = await req(`/api/checkpoints/${archivePoint.id}/restore`, 'POST', { clubId: 'c2', token: preview.json.token, acknowledge: true });
  assert.equal(restore.status, 200, JSON.stringify(restore.json));
  assert.equal((await current()).slots.length, 2, 'restoring writes only the draft');
  const publishValidation = await req(`${draftUrl}/validate`, 'POST', { revision: restore.json.draftRevision });
  assert.equal(publishValidation.status, 200, JSON.stringify(publishValidation.json));
  const publish = await req(`${draftUrl}/publish`, 'POST', { revision: restore.json.draftRevision, validationToken: publishValidation.json.token, acknowledge: true });
  assert.equal(publish.status, 200, JSON.stringify(publish.json));
  assert.deepEqual(assignmentKeys((await snapshot()).assignments), published, 'the club\'s meetings are back');

  // The active plan can't be archived. Any other disappears from staff lists and writes, and comes back intact.
  cycle = await current();
  assert.equal((await req(`${cycleUrl}/archive`, 'POST', { revision: cycle.revision })).status, 409);
  await sql((c) => c.query("UPDATE cycles SET is_active=false,voting_open=false WHERE id='cycle1'"));
  const cycleArchive = await req(`${cycleUrl}/archive`, 'POST', { revision: cycle.revision });
  assert.equal(cycleArchive.status, 200, JSON.stringify(cycleArchive.json));
  state = await snapshot();
  assert.equal(state.cycles.length, 0);
  assert.ok(!state.assignments.some((item) => item.cycleId === 'cycle1'));
  assert.deepEqual((await view('p1', 'admin')).archivedCycles.map((item) => item.id), ['cycle1']);
  assert.deepEqual((await view('p3', 'schedule')).cycles, []);
  assert.equal((await req(draftUrl, 'PUT', { revision: 0, baseRevision: cycleArchive.json.revision, assignments: [] })).status, 404);

  // A club archived while the plan is archived loses its meetings when the plan is restored,
  // so a current plan never holds an archived club's meetings.
  westside = await club('c2');
  const whileArchived = await req('/api/clubs/c2/archive', 'POST', { revision: westside.revision });
  assert.equal(whileArchived.status, 200, JSON.stringify(whileArchived.json));
  assert.deepEqual(whileArchived.json.removed, { cycles: 0, slots: 0, assignments: 0 });
  const cycleRestore = await req(`${cycleUrl}/restore`, 'POST', { revision: cycleArchive.json.revision });
  assert.equal(cycleRestore.status, 200, JSON.stringify(cycleRestore.json));
  assert.deepEqual(cycleRestore.json.removedClubs, ['Westside Stories']);
  cycle = await current();
  assert.equal(cycle.active, false);
  assert.deepEqual(cycle.slots.map((slot) => slot.id).sort(), ['s1', 's3']);
  assert.deepEqual(assignmentKeys((await snapshot()).assignments), published.filter((key) => !key.includes(':c2:')));

  // Meetings with assignments can't be changed outside the schedule editor.
  const fields = { name: cycle.name, startsOn: cycle.startsOn, endsOn: cycle.endsOn };
  const removeAssigned = await req(cycleUrl, 'PUT', { ...fields, revision: cycle.revision, slots: cycle.slots.filter((slot) => slot.id !== 's1') });
  assert.equal(removeAssigned.status, 409);
  assert.match(removeAssigned.json.error, /schedule editor/);
  const used = new Set(cycle.slots.map((slot) => slot.month));
  let month = cycle.startsOn.slice(0, 7);
  while (used.has(month)) month = plus(`${month}-01`, 32).slice(0, 7);
  assert.ok(month <= cycle.endsOn.slice(0, 7), 'the seeded cycle has a free month');
  const addEmpty = await req(cycleUrl, 'PUT', { ...fields, revision: cycle.revision,
    slots: [...cycle.slots, { id: 'extra', clubId: 'c1', month, meeting: null }] });
  assert.equal(addEmpty.status, 200, JSON.stringify(addEmpty.json));
  assert.equal(addEmpty.json.slots.length, 3);
});
