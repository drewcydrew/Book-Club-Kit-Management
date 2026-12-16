const express = require('express');
const { randomUUID } = require('node:crypto');
const { withTransaction } = require('../db');
const { HttpError, object, text } = require('../http');
const { id, date, list, unique, expected, transaction, one, stale } = require('./workflow-util');
const { takeCheckpoint } = require('./checkpoint-util');
const { cycleColumns } = require('./shared-selects');
const router = express.Router();
async function getCycle(c, cycleId) {
  const cycle = await one(c, `SELECT ${cycleColumns} FROM cycles WHERE id=$1`, [cycleId], 'Plan');
  cycle.slots = (await c.query(`SELECT id,club_id AS "clubId",month,to_char(meeting,'YYYY-MM-DD') AS meeting FROM meeting_slots WHERE cycle_id=$1 ORDER BY month,club_id,id`, [cycleId])).rows;
  cycle.finalized = Object.create(null);
  const groups = await c.query('SELECT club_id FROM finalized_groups WHERE cycle_id=$1 AND club_id IN (SELECT id FROM clubs WHERE archived_at IS NULL)', [cycleId]);
  for (const row of groups.rows) cycle.finalized[row.club_id] = [];
  const rankings = await c.query('SELECT club_id,title_id FROM finalized_rankings WHERE cycle_id=$1 AND club_id IN (SELECT id FROM clubs WHERE archived_at IS NULL) ORDER BY club_id,rank', [cycleId]);
  for (const row of rankings.rows) (cycle.finalized[row.club_id] ||= []).push(row.title_id);
  return cycle;
}
function yearMonth(v, field) {
  if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new HttpError(400, `${field} is invalid.`);
  return v;
}
// A plan's details. Slots are optional when editing: leaving them out keeps the plan's meetings.
// Voting and activation have their own endpoints.
function validate(b, { requireSlots }) {
  object(b);
  const startsOn = date(b.startsOn, 'startsOn');
  const endsOn = date(b.endsOn, 'endsOn');
  if (startsOn > endsOn) throw new HttpError(400, 'The plan must start on or before it ends.');
  const name = text(b.name, 'name', true, 200);
  if (b.slots === undefined && !requireSlots) return { name, startsOn, endsOn, slots: null };
  const slots = list(b.slots, 'slots', 5000).map((s) => {
    object(s);
    const month = yearMonth(s.month, 'month');
    const meeting = s.meeting === undefined || s.meeting === null ? null : date(s.meeting, 'meeting');
    if (meeting && meeting.slice(0, 7) !== month) throw new HttpError(400, 'A meeting must fall in its month.');
    return { id: id(s.id), clubId: id(s.clubId, 'clubId'), month, meeting };
  });
  unique(slots.map((s) => s.id), 'slots');
  unique(slots.map((s) => `${s.clubId}\0${s.month}`), 'club months');
  if (slots.some((s) => s.month < startsOn.slice(0, 7) || s.month > endsOn.slice(0, 7))) throw new HttpError(400, 'Every month must fall within the plan.');
  return { name, startsOn, endsOn, slots };
}
router.get('/cycles', async (_req, res) => {
  const cycles = await withTransaction(async (c) => {
    const ids = await c.query('SELECT id FROM cycles WHERE archived_at IS NULL ORDER BY id');
    return Promise.all(ids.rows.map((r) => getCycle(c, r.id)));
  }, { readOnly: true });
  res.json(cycles);
});
router.get('/cycles/:cycleId', async (req, res) => {
  const cycleId = id(req.params.cycleId);
  res.json(await withTransaction((c) => getCycle(c, cycleId), { readOnly: true }));
});
router.post('/cycles', async (req, res) => {
  const b = validate(req.body, { requireSlots: true }); const cycleId = req.body.id === undefined ? randomUUID() : id(req.body.id);
  const result = await transaction(async (c) => {
    await c.query("INSERT INTO cycles(id,name,starts_on,ends_on,status) VALUES($1,$2,$3,$4,'drafted')", [cycleId,b.name,b.startsOn,b.endsOn]);
    for (const s of b.slots) await c.query('INSERT INTO meeting_slots(id,cycle_id,club_id,month,meeting) VALUES($1,$2,$3,$4,$5)', [s.id,cycleId,s.clubId,s.month,s.meeting]);
    return getCycle(c, cycleId);
  });
  res.status(201).json(result);
});
// Removes every assignment, and the working draft, from a plan that isn't active. Meetings and
// votes stay. The saved schedule is checkpointed first; unsaved draft changes are not.
router.post('/cycles/:cycleId/discard-schedule', async (req, res) => {
  const b = object(req.body); const rev = expected(b.revision); const cycleId = id(req.params.cycleId);
  if (b.acknowledge !== true) throw new HttpError(400, 'Confirm discarding this schedule.');
  const result = await transaction(async (c) => {
    const old = await one(c, 'SELECT is_active AS active,revision FROM cycles WHERE id=$1 AND archived_at IS NULL FOR UPDATE', [cycleId], 'Plan');
    stale(old.revision, rev);
    if (old.active) throw new HttpError(409, 'The active plan cannot be cleared. Change its meetings in Schedule instead.');
    await takeCheckpoint(c, cycleId, { reason: 'before_discard', createdBy: req.auth?.uid });
    const removed = await c.query('DELETE FROM schedule_assignments WHERE cycle_id=$1', [cycleId]);
    const draft = await c.query('DELETE FROM cycle_working_drafts WHERE cycle_id=$1', [cycleId]);
    if (!removed.rowCount && !draft.rowCount) throw new HttpError(409, 'This plan has no schedule to clear.');
    await c.query('UPDATE cycles SET revision=revision+1 WHERE id=$1', [cycleId]);
    return getCycle(c, cycleId);
  });
  res.json(result);
});
router.post('/cycles/:cycleId/slots', async (req, res) => {
  const b = object(req.body); const rev = expected(b.revision); const cycleId = id(req.params.cycleId);
  const clubId = id(b.clubId, 'clubId'); const month = yearMonth(b.month, 'month');
  const result = await transaction(async (c) => {
    const old = await one(c, `SELECT is_active AS active,revision,to_char(starts_on,'YYYY-MM') AS "startMonth",to_char(ends_on,'YYYY-MM') AS "endMonth" FROM cycles WHERE id=$1 AND archived_at IS NULL FOR UPDATE`, [cycleId], 'Plan');
    stale(old.revision, rev);
    if (old.active) throw new HttpError(409, 'Add meetings to the active plan in Schedule, then publish the changes.');
    if (month < old.startMonth || month > old.endMonth) throw new HttpError(400, 'The month must fall within the plan.');
    const existing = await c.query('SELECT 1 FROM meeting_slots WHERE cycle_id=$1 AND club_id=$2 AND month=$3', [cycleId, clubId, month]);
    if (existing.rowCount > 0) throw new HttpError(409, 'This club already has a meeting in that month.');
    await c.query('INSERT INTO meeting_slots(id,cycle_id,club_id,month,meeting) VALUES($1,$2,$3,$4,NULL)', [randomUUID(), cycleId, clubId, month]);
    await c.query('UPDATE cycles SET revision=revision+1 WHERE id=$1', [cycleId]);
    return getCycle(c, cycleId);
  });
  res.status(201).json(result);
});
router.put('/cycles/:cycleId', async (req, res) => {
  const b = validate(req.body, { requireSlots: false }); const rev = expected(req.body.revision); const cycleId = id(req.params.cycleId);
  const result = await transaction(async (c) => {
    const old = await one(c, 'SELECT is_active AS active,revision FROM cycles WHERE id=$1 AND archived_at IS NULL FOR UPDATE', [cycleId], 'Plan'); stale(old.revision,rev);
    if (b.slots) await replaceSlots(c, cycleId, b.slots, old.active, req.auth?.uid);
    const outside = (await c.query('SELECT count(*)::int AS count FROM meeting_slots WHERE cycle_id=$1 AND (month < $2 OR month > $3)', [cycleId,b.startsOn.slice(0,7),b.endsOn.slice(0,7)])).rows[0].count;
    if (outside) throw new HttpError(409, `${outside} ${outside === 1 ? 'meeting falls' : 'meetings fall'} outside those months. Remove ${outside === 1 ? 'it' : 'them'} in Schedule first.`);
    await c.query('UPDATE cycles SET name=$2,starts_on=$3,ends_on=$4,revision=revision+1 WHERE id=$1', [cycleId,b.name,b.startsOn,b.endsOn]);
    return getCycle(c,cycleId);
  });
  res.json(result);
});
// Replaces a plan's meetings, keeping unchanged ones.
async function replaceSlots(c, cycleId, slots, active, createdBy) {
  if (active) throw new HttpError(409, 'Change the active plan\'s meetings in Schedule, then publish the changes.');
  const existing = (await c.query(`SELECT id,cycle_id AS "cycleId",club_id AS "clubId",month,to_char(meeting,'YYYY-MM-DD') AS meeting
    FROM meeting_slots WHERE cycle_id=$1 OR id=ANY($2::text[])`, [cycleId,slots.map((s) => s.id)])).rows;
  if (existing.some((s) => s.cycleId !== cycleId)) throw new HttpError(409, 'Slot belongs to another plan.');
  const previous = new Map(existing.map((s) => [s.id,s]));
  const submitted = new Map(slots.map((s) => [s.id,s]));
  const changed = (a,b) => a.clubId !== b.clubId || a.month !== b.month || a.meeting !== b.meeting;
  const removedIds = existing.filter((s) => !submitted.has(s.id) || changed(s,submitted.get(s.id))).map((s) => s.id);
  // Changing a meeting here replaces it, which would drop its assignment. Assigned meetings
  // are changed in the schedule editor instead, where the assignment moves with them.
  const assigned = await c.query('SELECT 1 FROM schedule_assignments WHERE cycle_id=$1 AND slot_id=ANY($2::text[]) LIMIT 1', [cycleId,removedIds]);
  if (assigned.rowCount) throw new HttpError(409, 'This meeting has an assignment. Change or remove it in the schedule editor, so the assignment is kept or removed deliberately.');
  if (removedIds.length) await takeCheckpoint(c, cycleId, { reason: 'before_slot_edit', createdBy });
  await c.query('DELETE FROM schedule_assignments WHERE cycle_id=$1 AND slot_id=ANY($2::text[])', [cycleId,removedIds]);
  await c.query('DELETE FROM meeting_slots WHERE cycle_id=$1 AND id=ANY($2::text[])', [cycleId,removedIds]);
  for (const s of slots) {
    if (!previous.has(s.id) || changed(previous.get(s.id),s)) {
      await c.query('INSERT INTO meeting_slots(id,cycle_id,club_id,month,meeting) VALUES($1,$2,$3,$4,$5)', [s.id,cycleId,s.clubId,s.month,s.meeting]);
    }
  }
}
router.delete('/cycles/:cycleId', async (req, res) => {
  await transaction(async (c) => {
    const cycleId = id(req.params.cycleId);
    const row = await one(c,'SELECT revision,is_active AS active,voting_open AS "votingOpen",first_activated_at IS NOT NULL AS "wasActive",archived_at IS NOT NULL AS archived FROM cycles WHERE id=$1 FOR UPDATE',[cycleId],'Plan');
    stale(row.revision,expected(Number(req.get('If-Match'))));
    if (row.active) throw new HttpError(409, 'The active plan cannot be deleted. Activate another plan first.');
    if (row.votingOpen) throw new HttpError(409, 'Close voting on this plan before deleting it.');
    if (row.wasActive && !row.archived) throw new HttpError(409, 'This plan has been active, so archive it before deleting it permanently.');
    await takeCheckpoint(c, cycleId, { reason: 'before_cycle_delete', createdBy: req.auth?.uid });
    // Child rows first, in foreign-key order, since plan references are ON DELETE RESTRICT.
    for (const table of ['schedule_assignments','finalized_rankings','finalized_groups','ballot_marks','ballots','meeting_slots']) {
      await c.query(`DELETE FROM ${table} WHERE cycle_id=$1`,[cycleId]);
    }
    await c.query('DELETE FROM cycles WHERE id=$1',[cycleId]);
  });
  res.status(204).end();
});
module.exports = { router, getCycle, validatePlan: validate };
