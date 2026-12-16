const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const test = require('node:test');
const { Pool } = require('pg');
const { scheduleChanges, summarize } = require('../src/routes/checkpoint-util');
const { app, fetchAuthenticated: fetch } = require('../test-support/authenticated-app');

const url = process.env.TEST_DATABASE_URL;
const enabled = Boolean(url && process.env.TEST_DATABASE_CONFIRM === 'isolated');

test('scheduleChanges lists meeting and assignment differences per slot', () => {
  const slot = (id, clubId, month, meeting) => ({ id, clubId, month, meeting });
  const assignment = (slotId, kitId, extra = {}) => ({ id: `a-${slotId}`, slotId, clubId: 'c1', kitId, ready: '2027-01-01', due: '2027-02-01', meeting: '2027-01-20', locked: false, ...extra });
  const before = {
    slots: [slot('s1', 'c1', '2027-01', '2027-01-20'), slot('s2', 'c1', '2027-02', null), slot('s3', 'c1', '2027-03', null)],
    assignments: [assignment('s1', 'k1'), assignment('s2', 'k2')],
  };
  const after = {
    slots: [slot('s1', 'c1', '2027-01', '2027-01-20'), slot('s2', 'c1', '2027-02', '2027-02-10'), slot('s4', 'c1', '2027-04', null)],
    assignments: [assignment('s1', 'k3', { locked: true }), assignment('s4', 'k1')],
  };
  assert.deepEqual(scheduleChanges(before, after).map(({ slotId, change }) => `${slotId}:${change}`), [
    's1:kitChanged', 's1:locked', 's2:meetingMoved', 's2:assignmentRemoved', 's3:meetingRemoved', 's4:meetingAdded', 's4:assignmentAdded',
  ]);
  assert.deepEqual(scheduleChanges(before, before), []);
  assert.deepEqual(summarize(after.slots, after.assignments), { slots: 3, assignments: 2, locked: 1, clubs: { c1: { slots: 3, assignments: 2, locked: 1 } } });
});

test('checkpoints are taken before destructive schedule changes and can be restored', { skip: !enabled, timeout: 30000 }, async (t) => {
  const schema = `checkpoints_${randomBytes(8).toString('hex')}`;
  const admin = new Pool({ connectionString: url });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  process.env.DATABASE_URL = url;
  process.env.PGOPTIONS = `-c search_path=${schema}`;
  const pool = require('../src/db').getPool();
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
  const snapshot = async () => (await req('/api/shared')).json;
  const current = async () => (await snapshot()).cycles.find((item) => item.id === 'cycle1');
  const checkpoints = async () => (await req('/api/checkpoints?cycleId=cycle1')).json;
  const plus = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);
  const cycleUrl = '/api/cycles/cycle1';
  async function save(revision, assignments, publish = false) {
    const validation = await req(`${cycleUrl}/schedule/validate`, 'POST', { revision, assignments, publish, unlockIds: [] });
    assert.equal(validation.status, 200, JSON.stringify(validation.json));
    return req(`${cycleUrl}/schedule`, 'PUT', { revision, assignments, publish, unlockIds: [], validationToken: validation.json.token, acknowledge: true });
  }

  let cycle = await current();
  const kitBySlot = { s1: 'k1', s2: 'k4', s3: 'k3', s4: 'k5' };
  const assignments = cycle.slots.map((slot) => {
    const ready = plus(slot.meeting, -21);
    return { id: `a-${slot.id}`, cycleId: cycle.id, slotId: slot.id, clubId: slot.clubId, kitId: kitBySlot[slot.id],
      ready, meeting: slot.meeting, due: plus(ready, 28), locked: slot.id === 's1' };
  });

  // The first save checkpoints the meetings that existed before it.
  assert.equal((await save(cycle.revision, assignments)).status, 200);
  let list = await checkpoints();
  assert.equal(list.length, 1);
  assert.equal(list[0].reason, 'before_save');
  assert.deepEqual(list[0].summary, { slots: 4, assignments: 0, locked: 0,
    clubs: { c1: { slots: 2, assignments: 0, locked: 0 }, c2: { slots: 2, assignments: 0, locked: 0 } } });

  // Saving the same schedule again doesn't add a duplicate; a changed save does.
  cycle = await current();
  assert.equal((await save(cycle.revision, assignments)).status, 200);
  assert.equal((await checkpoints()).length, 2, 'the drafted schedule is checkpointed before it is replaced');
  cycle = await current();
  assert.equal((await save(cycle.revision, assignments)).status, 200);
  assert.equal((await checkpoints()).length, 2, 'unchanged content is not checkpointed twice');

  const beforeDiscard = (await snapshot()).assignments;
  cycle = await current();
  assert.equal((await req(`${cycleUrl}/discard-schedule`, 'POST', { revision: cycle.revision, acknowledge: true })).status, 200);
  assert.deepEqual((await snapshot()).assignments, []);
  list = await checkpoints();
  const discardPoint = list.find((item) => item.reason === 'before_discard');
  assert.ok(discardPoint, 'discarding takes a checkpoint first');
  assert.equal(discardPoint.summary.assignments, 4);
  assert.equal(discardPoint.cycleStatus, 'collecting');
  const full = await req(`/api/checkpoints/${discardPoint.id}`);
  assert.equal(full.json.payload.assignments.length, 4);

  // Restore: preview first, then apply with the preview's token. A restore loads the
  // checkpoint into the working draft; the live schedule changes only when it is published.
  const preview = await req(`/api/checkpoints/${discardPoint.id}/restore/preview`, 'POST', {});
  assert.equal(preview.status, 200, JSON.stringify(preview.json));
  assert.deepEqual(preview.json.restored, { slots: 4, assignments: 4 });
  assert.deepEqual(preview.json.dropped, []);
  assert.equal(preview.json.replacesDraft, false);
  assert.equal(preview.json.changes.filter((item) => item.change === 'assignmentAdded').length, 4);
  const restoreUrl = `/api/checkpoints/${discardPoint.id}/restore`;
  assert.equal((await req(restoreUrl, 'POST', { token: preview.json.token })).status, 400, 'acknowledgement is required');
  assert.equal((await req(restoreUrl, 'POST', { token: 'a'.repeat(64), acknowledge: true })).status, 409, 'a stale preview is rejected');
  const again = await req(`/api/checkpoints/${discardPoint.id}/restore/preview`, 'POST', {});
  assert.equal(again.json.token, preview.json.token, 'the same preview gives the same token');
  const restored = await req(restoreUrl, 'POST', { token: preview.json.token, acknowledge: true });
  assert.equal(restored.status, 200, JSON.stringify(restored.json));
  assert.equal(restored.json.draftRevision, 1);
  assert.deepEqual((await snapshot()).assignments, [], 'the live schedule is unchanged by a restore');
  const draft = (await req(`${cycleUrl}/draft`)).json;
  assert.equal(draft.payload.assignments.length, 4);
  const replacing = await req(`/api/checkpoints/${discardPoint.id}/restore/preview`, 'POST', {});
  assert.equal(replacing.json.replacesDraft, true, 'the preview warns that the draft will be replaced');
  const validation = await req(`${cycleUrl}/draft/validate`, 'POST', { revision: draft.revision });
  assert.equal(validation.status, 200, JSON.stringify(validation.json));
  const published = await req(`${cycleUrl}/draft/publish`, 'POST', { revision: draft.revision, validationToken: validation.json.token, acknowledge: true });
  assert.equal(published.status, 200, JSON.stringify(published.json));
  assert.deepEqual((await snapshot()).assignments, beforeDiscard);
  assert.equal((await current()).active, false, 'saving a draft does not activate its plan');
  assert.equal((await req(`${cycleUrl}/draft`)).json, null, 'saving removes the draft');
  assert.equal((await checkpoints())[0].reason, 'before_save');

  // Manual checkpoints need a label.
  assert.equal((await req(`${cycleUrl}/checkpoints`, 'POST', {})).status, 400);
  const manual = await req(`${cycleUrl}/checkpoints`, 'POST', { label: 'Before term 2 changes' });
  assert.equal(manual.status, 201, JSON.stringify(manual.json));
  assert.equal(manual.json.kind, 'manual');
  assert.equal(manual.json.label, 'Before term 2 changes');
  // The author's name is joined from their Firebase identity; it is absent when the creator can't be matched to a person.
  assert.ok('createdByName' in manual.json);
  assert.ok('createdByName' in (await checkpoints())[0]);

  // Deleting a title removes its kit's assignment; the checkpoint keeps it, and restoring
  // reports that the kit no longer exists instead of failing.
  const shared = await snapshot();
  const title = shared.titles.find((item) => item.id === shared.kits.find((kit) => kit.id === 'k5').titleId);
  assert.equal((await req(`/api/titles/${title.id}`, 'DELETE', undefined, { 'If-Match': String(title.revision) })).status, 204);
  assert.equal((await snapshot()).assignments.some((item) => item.kitId === 'k5'), false);
  const titlePoint = (await checkpoints()).find((item) => item.reason === 'before_title_delete');
  assert.ok(titlePoint, 'deleting a title checkpoints the affected cycles');
  const partial = await req(`/api/checkpoints/${titlePoint.id}/restore/preview`, 'POST', {});
  assert.equal(partial.status, 200, JSON.stringify(partial.json));
  assert.deepEqual(partial.json.dropped.map(({ kind, slotId, reason }) => ({ kind, slotId, reason })), [{ kind: 'assignment', slotId: 's4', reason: 'kitMissing' }]);
  assert.deepEqual(partial.json.restored, { slots: 4, assignments: 3 });

  // A plan that has been active is archived before it can be deleted. Archiving checkpoints it;
  // an archived plan's checkpoints can't be restored until the plan is.
  await require('../src/db').withLibraryService('hume', () => require('../src/db').withTransaction((c) =>
    c.query("UPDATE cycles SET voting_open=false,first_activated_at=now() WHERE id='cycle1'")));
  cycle = await current();
  assert.ok((await snapshot()).ballots.length > 0);
  const refused = await req(cycleUrl, 'DELETE', undefined, { 'If-Match': String(cycle.revision) });
  assert.equal(refused.status, 409);
  assert.match(refused.json.error, /archive it before/);
  const archived = await req(`${cycleUrl}/archive`, 'POST', { revision: cycle.revision });
  assert.equal(archived.status, 200, JSON.stringify(archived.json));
  list = await checkpoints();
  assert.equal(list[0].reason, 'before_cycle_archive');
  assert.equal((await req(`/api/checkpoints/${list[0].id}/restore/preview`, 'POST', {})).status, 409);
  // Deleting the archived cycle keeps its checkpoints, which can no longer be restored in place.
  assert.equal((await req(cycleUrl, 'DELETE', undefined, { 'If-Match': String(archived.json.revision) })).status, 204);
  list = await checkpoints();
  assert.equal(list[0].reason, 'before_cycle_delete');
  assert.equal(list[0].cycleName, 'Upcoming reading plan');
  assert.equal((await req(`/api/checkpoints/${list[0].id}/restore/preview`, 'POST', {})).status, 409);
});
