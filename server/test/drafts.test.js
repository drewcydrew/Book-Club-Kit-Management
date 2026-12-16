const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const test = require('node:test');
const { Pool } = require('pg');
const { draftProposal } = require('../src/routes/checkpoint-util');
const { app, fetchAuthenticated: fetch } = require('../test-support/authenticated-app');

const url = process.env.TEST_DATABASE_URL;
const enabled = Boolean(url && process.env.TEST_DATABASE_CONFIRM === 'isolated');

test('draftProposal expresses a restored schedule as changes to the live one', () => {
  const slot = (id, clubId, month, meeting) => ({ id, clubId, month, meeting });
  const assignment = (id, slotId, extra = {}) => ({ id, slotId, clubId: 'c1', kitId: 'k1', ready: '2027-01-01', meeting: '2027-01-20', due: '2027-02-01', locked: false, ...extra });
  const current = {
    slots: [slot('s1', 'c1', '2027-01', '2027-01-20'), slot('s2', 'c1', '2027-02', '2027-02-10'), slot('s3', 'c1', '2027-03', null)],
    assignments: [assignment('a1', 's1', { locked: true }), assignment('a2', 's2', { locked: true })],
  };
  const restoredSlots = [slot('s1', 'c1', '2027-01', '2027-01-27'), slot('s2', 'c1', '2027-02', null), slot('s4', 'c1', '2027-04', null)];
  const restoredAssignments = [assignment('a1', 's1', { meeting: '2027-01-27', due: '2027-02-08', locked: true }), assignment('a2', 's2', { locked: true })];
  const first = draftProposal(current, restoredSlots, 'seed', restoredAssignments);
  const second = draftProposal(current, restoredSlots, 'seed', restoredAssignments);
  assert.deepEqual(first, second, 'the proposal is deterministic');
  // s1 is re-dated in place. s2 can't be un-dated, so it is replaced under a new id. s3 goes, s4 comes back.
  const replacement = first.newSlots.find((item) => item.month === '2027-02').id;
  assert.notEqual(replacement, 's2');
  assert.deepEqual(first.datedSlots, [{ id: 's1', meeting: '2027-01-27' }]);
  assert.deepEqual(first.newSlots.map((item) => item.id).sort(), [replacement, 's4'].sort());
  assert.deepEqual(first.removedSlotIds, ['s2', 's3']);
  assert.equal(first.assignments.find((item) => item.id === 'a2').slotId, replacement);
  assert.deepEqual(first.unlockIds, ['a1', 'a2'], 'changed locked assignments must be unlocked to restore them');
});

test('working drafts leave the published schedule alone until they are published', { skip: !enabled, timeout: 30000 }, async (t) => {
  const schema = `drafts_${randomBytes(8).toString('hex')}`;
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
  const memberView = async () => (await req('/api/users/p3/views/schedule')).json;
  const plus = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);
  const cycleUrl = '/api/cycles/cycle1';
  const draftUrl = `${cycleUrl}/draft`;
  async function save(revision, assignments, publish) {
    const validation = await req(`${cycleUrl}/schedule/validate`, 'POST', { revision, assignments, publish, unlockIds: [] });
    assert.equal(validation.status, 200, JSON.stringify(validation.json));
    return req(`${cycleUrl}/schedule`, 'PUT', { revision, assignments, publish, unlockIds: [], validationToken: validation.json.token, acknowledge: true });
  }
  async function activate() {
    const { revision } = await current();
    const preview = await req(`${cycleUrl}/activate/preview`, 'POST', { revision });
    assert.equal(preview.status, 200, JSON.stringify(preview.json));
    const activated = await req(`${cycleUrl}/activate`, 'POST', { revision, token: preview.json.token, acknowledge: true });
    assert.equal(activated.status, 200, JSON.stringify(activated.json));
  }
  async function publishDraft(revision) {
    const validation = await req(`${draftUrl}/validate`, 'POST', { revision });
    assert.equal(validation.status, 200, JSON.stringify(validation.json));
    return req(`${draftUrl}/publish`, 'POST', { revision, validationToken: validation.json.token, acknowledge: true });
  }

  let cycle = await current();
  const kitBySlot = { s1: 'k1', s2: 'k4', s3: 'k3', s4: 'k5' };
  const assignments = cycle.slots.map((slot) => {
    const ready = plus(slot.meeting, -21);
    return { id: `a-${slot.id}`, cycleId: cycle.id, slotId: slot.id, clubId: slot.clubId, kitId: kitBySlot[slot.id],
      ready, meeting: slot.meeting, due: plus(ready, 28), locked: false };
  });

  // Saving straight to the live schedule as a draft no longer shows it to members.
  assert.equal((await save(cycle.revision, assignments, false)).status, 200);
  assert.equal((await memberView()).cycles.length, 0, 'members do not see plans that are not active');
  // Members see it once it is active, and from then on changes must be published.
  await activate();
  cycle = await current();
  assert.equal(cycle.active, true);
  assert.equal((await req(`${cycleUrl}/schedule/validate`, 'POST', { revision: cycle.revision, assignments, publish: false, unlockIds: [] })).status, 409);
  const member = await memberView();
  assert.deepEqual(member.cycles.map((item) => item.id), ['cycle1']);
  const liveAssignments = (await snapshot()).assignments;

  // Start a draft that changes one kit and removes a meeting from the published schedule.
  assert.equal((await req(draftUrl)).json, null);
  const edited = assignments.filter((item) => item.slotId !== 's4').map((item) => item.slotId === 's2' ? { ...item, kitId: 'k2' } : item);
  const body = (revision, extra = {}) => ({ revision, baseRevision: cycle.revision, assignments: edited, removedSlotIds: ['s4'], ...extra });
  assert.equal((await req(draftUrl, 'PUT', body(0, { assignments: [{ ...edited[0], cycleId: 'other' }] }))).status, 400, 'drafts are shape-checked');
  let draft = await req(draftUrl, 'PUT', body(0));
  assert.equal(draft.status, 200, JSON.stringify(draft.json));
  assert.equal(draft.json.revision, 1);
  assert.equal((await req(draftUrl, 'PUT', body(0))).status, 409, 'a second draft cannot be started over the first');
  draft = await req(draftUrl, 'PUT', body(1));
  assert.equal(draft.json.revision, 2);
  assert.equal((await req(draftUrl, 'PUT', body(1))).status, 409, 'a stale draft revision is rejected');

  // Nothing live changed: not the assignments, the cycle revision or what members see.
  assert.deepEqual((await snapshot()).assignments, liveAssignments);
  assert.equal((await current()).revision, cycle.revision);
  assert.deepEqual(await memberView(), member);

  // Publishing applies the draft (including removing a published meeting) and checkpoints first.
  assert.equal((await req(`${draftUrl}/validate`, 'POST', { revision: 1 })).status, 409, 'validation needs the current draft revision');
  const published = await publishDraft(2);
  assert.equal(published.status, 200, JSON.stringify(published.json));
  let state = await snapshot();
  cycle = state.cycles.find((item) => item.id === 'cycle1');
  assert.equal(cycle.active, true);
  assert.deepEqual(cycle.slots.map((slot) => slot.id), ['s1', 's2', 's3']);
  assert.equal(state.assignments.find((item) => item.slotId === 's2').kitId, 'k2');
  assert.equal((await req(draftUrl)).json, null);
  const before = (await req('/api/checkpoints?cycleId=cycle1')).json[0];
  assert.equal(before.reason, 'before_publish');
  assert.equal(before.summary.slots, 4, 'the checkpoint holds the schedule as it was before publishing');

  // A draft whose live schedule has moved on must be saved again before it can be published.
  draft = await req(draftUrl, 'PUT', { revision: 0, baseRevision: cycle.revision, assignments: state.assignments });
  assert.equal(draft.status, 200, JSON.stringify(draft.json));
  assert.equal((await save(cycle.revision, state.assignments, true)).status, 200, 'someone publishes directly');
  const stale = await req(`${draftUrl}/validate`, 'POST', { revision: draft.json.revision });
  assert.equal(stale.status, 409);
  assert.match(stale.json.error, /plan changed/);
  cycle = await current();
  draft = await req(draftUrl, 'PUT', { revision: draft.json.revision, baseRevision: cycle.revision, assignments: state.assignments });
  assert.equal(draft.status, 200);
  assert.equal((await req(draftUrl, 'DELETE', undefined, { 'If-Match': String(draft.json.revision - 1) })).status, 409);
  assert.equal((await req(draftUrl, 'DELETE', undefined, { 'If-Match': String(draft.json.revision) })).status, 204);
  assert.deepEqual((await snapshot()).assignments, state.assignments, 'discarding a draft leaves the live schedule alone');

  // Restoring the pre-publish checkpoint brings the removed meeting back through a draft.
  const preview = await req(`/api/checkpoints/${before.id}/restore/preview`, 'POST', {});
  assert.equal(preview.status, 200, JSON.stringify(preview.json));
  assert.deepEqual(preview.json.changes.filter((item) => item.slotId === 's4').map((item) => item.change), ['meetingAdded', 'assignmentAdded']);
  const restored = await req(`/api/checkpoints/${before.id}/restore`, 'POST', { token: preview.json.token, acknowledge: true });
  assert.equal(restored.status, 200, JSON.stringify(restored.json));
  assert.equal((await publishDraft(restored.json.draftRevision)).status, 200);
  state = await snapshot();
  assert.deepEqual(state.assignments, liveAssignments, 'the original published schedule is back');
  assert.equal(state.cycles.find((item) => item.id === 'cycle1').slots.length, 4);

  // Changing a meeting that already happened, or a loan already collected, is flagged.
  await require('../src/db').withLibraryService('hume', () => require('../src/db').withTransaction(async (c) => {
    await c.query("UPDATE cycles SET starts_on=CURRENT_DATE-60,deadline=CURRENT_DATE-60 WHERE id='cycle1'");
    await c.query("DELETE FROM schedule_assignments WHERE id='a-s1'");
    await c.query("UPDATE meeting_slots SET meeting=CURRENT_DATE-5,month=to_char(CURRENT_DATE-5,'YYYY-MM') WHERE id='s1'");
    await c.query(`INSERT INTO schedule_assignments(id,cycle_id,slot_id,club_id,kit_id,ready,meeting,due,locked)
      VALUES('a-s1','cycle1','s1','c1','k1',CURRENT_DATE-26,CURRENT_DATE-5,CURRENT_DATE+2,false)`);
    await c.query("UPDATE schedule_assignments SET ready=CURRENT_DATE-1 WHERE id='a-s3'");
  }));
  const pickup = await req('/api/kits/k3/events', 'POST', { id: 'pickup-k3', action: 'picked up', at: new Date().toISOString(), notes: '', revision: 1 });
  assert.equal(pickup.status, 201, JSON.stringify(pickup.json));
  state = await snapshot();
  cycle = state.cycles.find((item) => item.id === 'cycle1');
  const changed = state.assignments.filter((item) => item.cycleId === 'cycle1').map((item) =>
    item.slotId === 's1' ? { ...item, kitId: 'k2' } : item.slotId === 's3' ? { ...item, kitId: 'k4' } : item);
  draft = await req(draftUrl, 'PUT', { revision: 0, baseRevision: cycle.revision, assignments: changed });
  assert.equal(draft.status, 200, JSON.stringify(draft.json));
  const flagged = await req(`${draftUrl}/validate`, 'POST', { revision: draft.json.revision });
  assert.equal(flagged.status, 200, JSON.stringify(flagged.json));
  const kinds = flagged.json.warnings.map((warning) => `${warning.slotId}:${warning.issue.kind}`);
  assert.ok(kinds.includes('s1:pastMeeting'), kinds.join(', '));
  assert.ok(kinds.includes('s3:inCirculation'), kinds.join(', '));
  assert.equal((await req(`${draftUrl}/publish`, 'POST', { revision: draft.json.revision, validationToken: flagged.json.token })).status, 409,
    'publishing over these warnings needs acknowledgement');
});
