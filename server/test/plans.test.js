const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const test = require('node:test');
const { Pool } = require('pg');
const { app, fetchAuthenticated: fetch } = require('../test-support/authenticated-app');

const url = process.env.TEST_DATABASE_URL;
const enabled = Boolean(url && process.env.TEST_DATABASE_CONFIRM === 'isolated');

test('plans: one active, one open for voting, duplication, activation and loans', { skip: !enabled, timeout: 60000 }, async (t) => {
  const schema = `plans_${randomBytes(8).toString('hex')}`;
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
  async function ok(path, method, body, status = 200) {
    const result = await req(path, method, body);
    assert.equal(result.status, status, `${method} ${path}: ${JSON.stringify(result.json)}`);
    return result.json;
  }
  const sql = (text, args) => db.withLibraryService('hume', () => db.withTransaction((c) => c.query(text, args)));
  const snapshot = () => ok('/api/shared', 'GET');
  const plan = async (planId) => (await snapshot()).cycles.find((item) => item.id === planId);
  const view = (personId, name) => ok(`/api/users/${personId}/views/${name}`, 'GET');
  const plus = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const assignmentsOf = async (planId) => (await snapshot()).assignments.filter((a) => a.cycleId === planId);
  async function activate(planId) {
    const { revision } = await plan(planId);
    const preview = await ok(`/api/cycles/${planId}/activate/preview`, 'POST', { revision });
    return { preview, saved: await ok(`/api/cycles/${planId}/activate`, 'POST', { revision, token: preview.token, acknowledge: true }) };
  }

  // Fill the seeded plan through a working draft, without publishing it.
  let cycle = await plan('cycle1');
  assert.deepEqual([cycle.active, cycle.votingOpen, cycle.wasActive], [false, true, false]);
  const kitBySlot = { s1: 'k1', s2: 'k4', s3: 'k3', s4: 'k2' };
  const assignments = cycle.slots.map((slot) => ({ id: `a-${slot.id}`, cycleId: cycle.id, slotId: slot.id, clubId: slot.clubId, kitId: kitBySlot[slot.id],
    ready: plus(slot.meeting, -14), meeting: slot.meeting, due: plus(slot.meeting, 7), locked: slot.id === 's1' }));
  const slotChanges = { unlockIds: [], newSlots: [], removedSlotIds: [], datedSlots: [] };
  await ok('/api/cycles/cycle1/draft', 'PUT', { revision: 0, baseRevision: cycle.revision, assignments, ...slotChanges });
  assert.equal((await assignmentsOf('cycle1')).length, 0);
  const pending = (await view('p1', 'admin')).planDrafts;
  assert.deepEqual(pending.map(({ cycleId, assigned, meetings }) => ({ cycleId, assigned, meetings })), [{ cycleId: 'cycle1', assigned: 4, meetings: 4 }]);

  await t.test('a same-date copy includes the draft, votes and locks under new ids', async () => {
    const ballot = await ok('/api/cycles/cycle1/clubs/c1/ballots/p3', 'GET');
    await ok('/api/cycles/cycle1/clubs/c1/ballots/p3', 'PUT', { marks: { t1: 'selected', t2: 'selected', t3: 'wont' }, ranking: ['t2', 't1'], revision: ballot.revision });
    cycle = await plan('cycle1');
    assert.equal((await req('/api/cycles/cycle1/duplicate', 'POST', { revision: cycle.revision - 1, name: 'Stale', mode: 'same' })).status, 409);
    const copy = await ok('/api/cycles/cycle1/duplicate', 'POST', { revision: cycle.revision, name: 'Alternative', mode: 'same' }, 201);
    assert.deepEqual([copy.active, copy.votingOpen, copy.wasActive, copy.deadline, copy.startsOn, copy.endsOn], [false, false, false, null, cycle.startsOn, cycle.endsOn]);
    const key = (s) => `${s.clubId}:${s.month}:${s.meeting}`;
    assert.deepEqual(copy.slots.map(key).sort(), cycle.slots.map(key).sort());
    assert.ok(copy.slots.every((slot) => !cycle.slots.some((old) => old.id === slot.id)));
    const copied = await assignmentsOf(copy.id);
    assert.deepEqual(copied.map((a) => `${a.clubId}:${a.kitId}:${a.ready}:${a.locked}`).sort(), assignments.map((a) => `${a.clubId}:${a.kitId}:${a.ready}:${a.locked}`).sort());
    const votes = (await snapshot()).ballots.filter((b) => b.cycleId === copy.id);
    assert.equal(votes.length, 4);
    assert.deepEqual(votes.find((b) => b.personId === 'p3').ranking, ['t2', 't1']);
    assert.equal(votes.find((b) => b.personId === 'p3').marks.t3, 'wont');

    // Overlapping plans never clash, and don't stop the turnaround buffer or reading history being changed.
    const check = await ok(`/api/cycles/${copy.id}/schedule/validate`, 'POST', { revision: copy.revision, assignments: copied, publish: false, unlockIds: [] });
    assert.deepEqual(check.warnings.filter((w) => w.issue.kind === 'loanClash'), []);
    const { library, clubs } = await snapshot();
    await ok('/api/settings', 'PUT', { ...library });
    await ok('/api/clubs/c1/history', 'PUT', { titles: ['t4', 't1'], revision: clubs.find((c) => c.id === 'c1').revision });
    await ok('/api/clubs/c1/history', 'PUT', { titles: ['t4'], revision: clubs.find((c) => c.id === 'c1').revision + 1 });

    // Never active and not open for voting, so it can be deleted without archiving.
    assert.equal((await req(`/api/cycles/${copy.id}`, 'DELETE', undefined, { 'If-Match': String(copy.revision) })).status, 204);
    assert.equal((await req('/api/cycles/cycle1', 'DELETE', undefined, { 'If-Match': String(cycle.revision) })).status, 409);
  });

  await t.test('a new-date copy marks scheduled titles as read and leaves kits unassigned', async () => {
    cycle = await plan('cycle1');
    await ok('/api/cycles/cycle1/clubs/c2/ranking', 'PUT', { ranking: ['t1', 't3', 't2'], revision: cycle.revision });
    cycle = await plan('cycle1');
    const slots = [{ clubId: 'c1', month: '2040-01' }, { clubId: 'c2', month: '2040-02' }];
    assert.equal((await req('/api/cycles/cycle1/duplicate', 'POST', { revision: cycle.revision, name: 'Next', mode: 'new', startsOn: '2040-02-01', endsOn: '2040-12-31', slots })).status, 400);
    const copy = await ok('/api/cycles/cycle1/duplicate', 'POST', { revision: cycle.revision, name: 'Next', mode: 'new', startsOn: '2040-01-01', endsOn: '2040-12-31', slots }, 201);
    assert.deepEqual(copy.slots.map((s) => `${s.clubId}:${s.month}:${s.meeting}`), ['c1:2040-01:null', 'c2:2040-02:null']);
    assert.equal((await assignmentsOf(copy.id)).length, 0);
    // Club c1 gets t1 and t2 in the source; c2 gets t3 and t1.
    const votes = (await snapshot()).ballots.filter((b) => b.cycleId === copy.id);
    const of = (personId) => votes.find((b) => b.personId === personId);
    assert.deepEqual(of('p3').marks, { t1: 'read', t2: 'read', t3: 'wont' });
    assert.deepEqual([of('p4').ranking, of('p4').marks.t1], [['t3'], 'read']);
    assert.deepEqual([of('p6').ranking, of('p6').marks], [['t2'], { t1: 'read', t2: 'selected', t3: 'read' }]);
    assert.deepEqual(copy.finalized, { c2: ['t2'] });
    assert.equal((await req(`/api/cycles/${copy.id}`, 'DELETE', undefined, { 'If-Match': String(copy.revision) })).status, 204);
  });

  let other;
  await t.test('only one plan is open for voting, and members only see and vote on it', async () => {
    cycle = await plan('cycle1');
    other = await ok('/api/cycles', 'POST', { name: 'Other', startsOn: cycle.startsOn, endsOn: cycle.endsOn, slots: [] }, 201);
    const open = { revision: other.revision, open: true, deadline: plus(today, 5) };
    const refused = await req(`/api/cycles/${other.id}/voting`, 'POST', open);
    assert.equal(refused.status, 409);
    assert.match(refused.json.error, /Voting is open on/);
    assert.equal((await req(`/api/cycles/${other.id}/voting`, 'POST', { ...open, deadline: plus(today, -2), replace: true })).status, 400);
    other = await ok(`/api/cycles/${other.id}/voting`, 'POST', { ...open, replace: true });
    assert.deepEqual([other.votingOpen, (await plan('cycle1')).votingOpen], [true, false]);
    assert.deepEqual((await view('p3', 'preferences')).cycles.map((c) => c.id), [other.id]);
    const vote = { marks: { t2: 'selected' }, ranking: ['t2'] };
    assert.equal((await req('/api/cycles/cycle1/clubs/c1/ballots/p3', 'PUT', { ...vote, revision: 2 })).status, 409);
    assert.equal((await req('/api/users/p3/clubs/c1/cycles/cycle1/review')).status, 404);
    await ok(`/api/cycles/${other.id}/clubs/c1/ballots/p3`, 'PUT', { ...vote, revision: 0 });
    await assert.rejects(sql("UPDATE cycles SET voting_open=true WHERE id='cycle1'"), { code: '23505' });
    assert.equal((await req(`/api/cycles/${other.id}/archive`, 'POST', { revision: (await plan(other.id)).revision })).status, 409);
  });

  await t.test('activation applies the draft, shows members the plan and blocks incomplete plans', async () => {
    assert.deepEqual((await view('p3', 'schedule')).cycles, []);
    const empty = await plan(other.id);
    const emptyPreview = await ok(`/api/cycles/${other.id}/activate/preview`, 'POST', { revision: empty.revision });
    assert.equal((await req(`/api/cycles/${other.id}/activate`, 'POST', { revision: empty.revision, token: emptyPreview.token, acknowledge: true })).status, 409);
    const { preview, saved } = await activate('cycle1');
    assert.deepEqual([preview.meetings, preview.unassigned, preview.replaces, preview.hasDraft], [4, 0, null, true]);
    assert.deepEqual([saved.active, saved.wasActive, saved.votingOpen], [true, true, false]);
    assert.equal(await ok('/api/cycles/cycle1/draft', 'GET'), null);
    const member = await view('p3', 'schedule');
    assert.deepEqual(member.cycles.map((c) => c.id), ['cycle1']);
    assert.equal(member.assignments.length, 2);
    // Voting stays on the other plan.
    assert.deepEqual((await view('p3', 'preferences')).cycles.map((c) => c.id), [other.id]);
    await assert.rejects(sql('UPDATE cycles SET is_active=true WHERE id=$1', [other.id]), { code: '23505' });
    const active = await plan('cycle1');
    for (const [path, body] of [['archive', {}], ['discard-schedule', { acknowledge: true }]]) {
      assert.equal((await req(`/api/cycles/cycle1/${path}`, 'POST', { revision: active.revision, ...body })).status, 409);
    }
  });

  await t.test('loans recorded at pickup survive a switch of plan', async () => {
    const pickUp = async (kitId) => ok(`/api/kits/${kitId}/events`, 'POST', { action: 'picked up', at: new Date().toISOString(), notes: '',
      revision: (await snapshot()).kits.find((k) => k.id === kitId).revision }, 201);
    const loanOf = async (kitId) => (await view('p1', 'circulation')).kits.find((k) => k.id === kitId).loan;
    await pickUp('k1'); // c1's first meeting
    await pickUp('k5'); // not in the plan
    const loan = assignments.find((a) => a.kitId === 'k1');
    assert.deepEqual(await loanOf('k1'), { clubId: 'c1', ready: loan.ready, due: loan.due, assignmentId: loan.id });
    assert.deepEqual(await loanOf('k5'), { clubId: null, ready: null, due: null, assignmentId: null });
    assert.equal('loan' in (await view('p3', 'schedule')).kits[0], false);

    cycle = await plan('cycle1');
    const copy = await ok('/api/cycles/cycle1/duplicate', 'POST', { revision: cycle.revision, name: 'Replacement', mode: 'same' }, 201);
    // The copy keeps c1 on the same loan, so the kit being out is not a conflict. Give k1 to c2 soon after, which is.
    const same = await ok(`/api/cycles/${copy.id}/activate/preview`, 'POST', { revision: copy.revision });
    assert.deepEqual(same.kitsOut.map((k) => [k.kitId, k.due, k.neededOn]), [['k1', loan.due, null], ['k5', null, null]]);
    assert.equal(same.replaces.name, cycle.name);
    assert.deepEqual(same.replaces.remaining, [{ clubId: 'c1', meetings: 2 }, { clubId: 'c2', meetings: 2 }]);
    const copied = await assignmentsOf(copy.id);
    const swapped = copied.map((a) => a.clubId === 'c2' && a.kitId === 'k4' ? { ...a, kitId: 'k1' } : a.kitId === 'k1' ? { ...a, kitId: 'k4' } : a);
    await ok(`/api/cycles/${copy.id}/draft`, 'PUT', { revision: 0, baseRevision: copy.revision, assignments: swapped, ...slotChanges, unlockIds: copied.filter((a) => a.locked).map((a) => a.id) });
    const clash = await ok(`/api/cycles/${copy.id}/activate/preview`, 'POST', { revision: copy.revision });
    assert.equal(clash.kitsOut.find((k) => k.kitId === 'k1').neededOn, loan.ready);
    assert.ok(clash.warnings.some((w) => w.issue.kind === 'kitOnLoan'));

    // A preview stops working once anything it describes changes.
    await ok('/api/cycles/cycle1', 'PUT', { name: 'Renamed', startsOn: cycle.startsOn, endsOn: cycle.endsOn, revision: cycle.revision });
    assert.equal((await req(`/api/cycles/${copy.id}/activate`, 'POST', { revision: copy.revision, token: clash.token, acknowledge: true })).status, 409);
    const revision = copy.revision;
    const token = (await ok(`/api/cycles/${copy.id}/activate/preview`, 'POST', { revision })).token;
    const results = await Promise.all([0, 1].map(() => req(`/api/cycles/${copy.id}/activate`, 'POST', { revision, token, acknowledge: true })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.deepEqual((await snapshot()).cycles.filter((c) => c.active).map((c) => c.id), [copy.id]);
    assert.deepEqual(await loanOf('k1'), { clubId: 'c1', ready: loan.ready, due: loan.due, assignmentId: loan.id });
    const reasons = (await ok('/api/checkpoints?cycleId=cycle1', 'GET')).map((c) => c.reason);
    assert.ok(reasons.includes('before_replace'));

    // The old plan has been active, so it must be archived before it can be deleted. Its loan stays.
    const old = await plan('cycle1');
    assert.equal((await req('/api/cycles/cycle1', 'DELETE', undefined, { 'If-Match': String(old.revision) })).status, 409);
    const archived = await ok('/api/cycles/cycle1/archive', 'POST', { revision: old.revision });
    assert.equal((await req('/api/cycles/cycle1', 'DELETE', undefined, { 'If-Match': String(archived.revision) })).status, 204);
    assert.equal((await loanOf('k1')).due, loan.due);
    const { clubs, kits } = await snapshot();
    assert.equal((await req('/api/clubs/c1/archive', 'POST', { revision: clubs.find((c) => c.id === 'c1').revision })).status, 409);
    await ok('/api/kits/k1/events', 'POST', { action: 'returned', at: new Date().toISOString(), notes: '', revision: kits.find((k) => k.id === 'k1').revision }, 201);
    assert.equal(await loanOf('k1'), null);
  });

  await t.test('editing months is refused while meetings fall outside them', async () => {
    const active = (await snapshot()).cycles.find((c) => c.active);
    const body = { name: active.name, startsOn: '2041-01-01', endsOn: '2041-12-31', revision: active.revision };
    const refused = await req(`/api/cycles/${active.id}`, 'PUT', body);
    assert.equal(refused.status, 409);
    assert.match(refused.json.error, /4 meetings fall outside/);
  });
});

test('migration 030 picks one active and one voting plan per library', { skip: !enabled, timeout: 60000 }, async (t) => {
  const schema = `plans_migration_${randomBytes(8).toString('hex')}`;
  const pool = new Pool({ connectionString: url, options: `-c search_path=${schema}`, max: 1 });
  await pool.query(`CREATE SCHEMA "${schema}"`);
  t.after(async () => { await pool.query(`DROP SCHEMA "${schema}" CASCADE`); await pool.end(); });
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const folder = path.join(__dirname, '..', 'migrations');
  const files = (await fs.readdir(folder)).filter((name) => name.endsWith('.sql')).sort();
  const run = async (name) => pool.query(await fs.readFile(path.join(folder, name), 'utf8'));
  for (const name of files.filter((file) => file < '029')) await run(name);
  await pool.query(`
    INSERT INTO cycles(id,name,deadline,starts_on,ends_on,status) VALUES
      ('past','Past',CURRENT_DATE-400,CURRENT_DATE-390,CURRENT_DATE-30,'published'),
      ('now','Now',CURRENT_DATE-40,CURRENT_DATE-29,CURRENT_DATE+300,'published'),
      ('soon','Soon',CURRENT_DATE-1,CURRENT_DATE+301,CURRENT_DATE+500,'published'),
      ('late','Late',CURRENT_DATE+20,CURRENT_DATE+301,CURRENT_DATE+500,'collecting'),
      ('next','Next',CURRENT_DATE+10,CURRENT_DATE+301,CURRENT_DATE+500,'collecting'),
      ('closed','Closed',CURRENT_DATE-1,CURRENT_DATE+301,CURRENT_DATE+500,'collecting'),
      ('new','New',CURRENT_DATE+10,CURRENT_DATE+301,CURRENT_DATE+500,'open');
    INSERT INTO titles(id,name,author,isbn,pages) VALUES('t','T','A','',1);
    INSERT INTO kits(id,title_id,branch,copies,extras,status) VALUES('out','t','B',1,'','out'),('lost','t','B',1,'','out'),('in','t','B',1,'','available');
    INSERT INTO clubs(id,name,branch,size,cadence,pickup,address) VALUES('c','C','B',1,1,'pickup','');
    INSERT INTO meeting_slots(id,cycle_id,club_id,month,meeting) VALUES('s','now','c',to_char(CURRENT_DATE,'YYYY-MM'),CURRENT_DATE);
    INSERT INTO schedule_assignments(id,cycle_id,slot_id,club_id,kit_id,ready,meeting,due,locked) VALUES('a','now','s','c','out',CURRENT_DATE-5,CURRENT_DATE,CURRENT_DATE+7,false)`);
  for (const name of files.filter((file) => file >= '029')) await run(name);
  const plans = (await pool.query('SELECT id,is_active,voting_open,first_activated_at IS NOT NULL AS was_active,status FROM cycles')).rows;
  const ids = (key) => plans.filter((row) => row[key]).map((row) => row.id).sort();
  assert.deepEqual([ids('is_active'), ids('voting_open'), ids('was_active')], [['now'], ['next'], ['now', 'past', 'soon']]);
  assert.deepEqual(plans.filter((row) => row.status === 'drafted').map((row) => row.id).sort(), ['closed', 'late', 'new', 'past', 'soon']);
  assert.deepEqual((await pool.query('SELECT kit_id,club_id,assignment_id,due=CURRENT_DATE+7 AS due FROM kit_loans ORDER BY kit_id')).rows,
    [{ kit_id: 'lost', club_id: null, assignment_id: null, due: null }, { kit_id: 'out', club_id: 'c', assignment_id: 'a', due: true }]);
});
