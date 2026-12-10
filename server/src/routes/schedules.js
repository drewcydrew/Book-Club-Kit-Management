const express = require('express');
const { createHash } = require('node:crypto');
const { HttpError, object, boolean } = require('../http');
const { id, date, list, unique, expected, transaction, one, stale } = require('./workflow-util');
const router = express.Router();
const { scheduleWarnings } = require('./schedule-warnings');
const { takeCheckpoint } = require('./checkpoint-util');
const MAX_ASSIGNMENTS = 5000;
const found = (rows, key, label) => { const row = rows.get(key); if (!row) throw new HttpError(404, `${label} not found.`); return row; };

// Validates the shape of a proposed schedule for one cycle: the full assignment list plus
// meeting additions, removals and date changes relative to the live schedule. Used both by
// direct saves and to check working drafts before they are stored.
function parseProposal(b, cycleId) {
  object(b);
  const unlockIds = unique(list(b.unlockIds ?? [], 'unlockIds', MAX_ASSIGNMENTS).map((value) => id(value)), 'unlockIds').sort();
  const assignments = list(b.assignments,'assignments',MAX_ASSIGNMENTS).map((a) => {
    object(a);
    const item = { id:id(a.id),cycleId:id(a.cycleId,'cycleId'),slotId:id(a.slotId,'slotId'),clubId:id(a.clubId,'clubId'),kitId:id(a.kitId,'kitId'),
      ready:date(a.ready,'ready'),meeting:date(a.meeting,'meeting'),due:date(a.due,'due'),locked:boolean(a.locked,'locked') };
    if (item.cycleId !== cycleId || item.ready > item.meeting || item.meeting > item.due) throw new HttpError(400,'Assignment dates or cycle are invalid.');
    return item;
  });
  unique(assignments.map((a) => a.id),'assignments'); unique(assignments.map((a) => a.slotId),'slots');
  const newSlots = list(b.newSlots ?? [],'newSlots',MAX_ASSIGNMENTS).map((s) => {
    object(s);
    const month = s.month;
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400,'month is invalid.');
    return { id:id(s.id), clubId:id(s.clubId,'clubId'), month };
  });
  const removedSlotIds = unique(list(b.removedSlotIds ?? [],'removedSlotIds',MAX_ASSIGNMENTS).map((value) => id(value,'removedSlotIds')),'removedSlotIds').sort();
  const datedSlots = list(b.datedSlots ?? [],'datedSlots',MAX_ASSIGNMENTS).map((s) => {
    object(s);
    // meeting null clears a fixed date; the slot keeps its month.
    return { id:id(s.id), meeting:s.meeting === null ? null : date(s.meeting,'meeting') };
  }).sort((a,b) => a.id.localeCompare(b.id));
  unique(datedSlots.map((s) => s.id),'datedSlots');
  unique(newSlots.map((s) => s.id),'newSlots'); unique(newSlots.map((s) => `${s.clubId}\0${s.month}`),'newSlots');
  return { unlockIds, assignments, newSlots, removedSlotIds, datedSlots };
}

// Validates a proposal against the live schedule inside the caller's transaction and, unless
// validateOnly, replaces the cycle's live meetings and assignments with it after taking a
// checkpoint. Returns { warnings, token } when validating, or { revision } when saved.
async function applySchedule(c, cycleId, proposal, { revision: rev, publish, basis = null, validateOnly, validationToken, acknowledge, createdBy }) {
  const { unlockIds, assignments, newSlots, removedSlotIds, datedSlots } = proposal;
  const cycle = await one(c,`SELECT revision,status,to_char(deadline,'YYYY-MM-DD') AS deadline,to_char(starts_on,'YYYY-MM') AS "startMonth",to_char(ends_on,'YYYY-MM') AS "endMonth" FROM cycles WHERE id=$1 AND archived_at IS NULL FOR UPDATE`,[cycleId],'Cycle'); stale(cycle.revision,rev);
  if (!['collecting','drafted','published'].includes(cycle.status)) throw new HttpError(409,'Cycle must be collecting before drafting.');
  if (cycle.status === 'published' && !publish) throw new HttpError(409,'A published schedule cannot be reverted to a draft.');
  const settings = await one(c,'SELECT loan_days,buffer_days FROM lending_settings WHERE singleton=true',[],'Settings');
  if (basis) {
    const sortIds = (rows) => rows.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const currentBasis = {
      cycles:sortIds((await c.query('SELECT id,revision FROM cycles WHERE archived_at IS NULL ORDER BY id FOR SHARE')).rows),
      kits:sortIds((await c.query('SELECT id,revision FROM kits ORDER BY id FOR SHARE')).rows),
      clubs:sortIds((await c.query('SELECT id,revision FROM clubs WHERE archived_at IS NULL ORDER BY id FOR SHARE')).rows),
      settings:(await c.query('SELECT revision FROM lending_settings WHERE singleton=true')).rows[0].revision,
    };
    const submittedBasis = { cycles:basis.cycles, kits:basis.kits, clubs:basis.clubs, settings:basis.settings };
    if (JSON.stringify(submittedBasis) !== JSON.stringify(currentBasis)) throw new HttpError(409,'Shared schedule inputs changed. Refresh and start the local schedule again.');
  }
  const locked = (await c.query(`SELECT id,slot_id AS "slotId",club_id AS "clubId",kit_id AS "kitId",to_char(ready,'YYYY-MM-DD') AS ready,
    to_char(meeting,'YYYY-MM-DD') AS meeting,to_char(due,'YYYY-MM-DD') AS due FROM schedule_assignments WHERE cycle_id=$1 AND locked=true ORDER BY id`,[cycleId])).rows;
  if (unlockIds.some((value) => !locked.some((item) => item.id === value))) throw new HttpError(409,'An assignment to unlock is no longer locked. Refresh and retry.');
  for (const old of locked) {
    const current = assignments.find((a) => a.id === old.id);
    if ((!current || ['slotId','clubId','kitId','ready','meeting','due'].some((key) => old[key] !== current[key])) && !unlockIds.includes(old.id)) {
      throw new HttpError(409,'Unlock the assignment before changing or removing it.');
    }
  }
  const cycleSlots = (await c.query(`SELECT id,club_id AS "clubId",month,to_char(meeting,'YYYY-MM-DD') AS meeting FROM meeting_slots WHERE cycle_id=$1 ORDER BY id`,[cycleId])).rows;
  const cycleSlotIds = new Set(cycleSlots.map((s) => s.id));
  const removedSet = new Set(removedSlotIds);
  for (const slotId of removedSlotIds) {
    if (!cycleSlotIds.has(slotId)) throw new HttpError(409,'A meeting to remove is no longer available. Refresh and retry.');
    if (assignments.some((a) => a.slotId === slotId)) throw new HttpError(409,'Clear the assignment before removing its meeting.');
  }
  const kept = cycleSlots.filter((s) => !removedSet.has(s.id));
  const activeClubs = new Set((await c.query('SELECT id FROM clubs WHERE id=ANY($1::text[]) AND archived_at IS NULL',[[...new Set(newSlots.map((s) => s.clubId))]])).rows.map((r) => r.id));
  for (const s of newSlots) {
    if (!activeClubs.has(s.clubId)) throw new HttpError(409,'A new meeting belongs to a club that is archived or no longer exists. Refresh and review the draft.');
    if (cycleSlotIds.has(s.id)) throw new HttpError(409,'A new meeting reuses an existing id. Refresh and retry.');
    if (s.month < cycle.startMonth || s.month > cycle.endMonth) throw new HttpError(400,'The month must fall within the cycle range.');
    if (kept.some((k) => k.clubId === s.clubId && k.month === s.month)) throw new HttpError(409,'This club already has a meeting in that month.');
  }
  const slots = [...kept, ...newSlots.map((s) => ({ id:s.id, clubId:s.clubId, month:s.month, meeting:null }))];
  const slotById = new Map(slots.map((r) => [r.id,r]));
  for (const change of datedSlots) {
    const slot = found(slotById,change.id,'Slot');
    if (change.meeting === null) { slot.meeting = null; continue; }
    const month = change.meeting.slice(0,7);
    if (month < cycle.startMonth || month > cycle.endMonth) throw new HttpError(409,'The meeting must fall within the cycle range.');
    if (change.meeting <= cycle.deadline) throw new HttpError(409,'A meeting must fall after the voting deadline.');
    if (kept.some((k) => k.id !== slot.id && k.clubId === slot.clubId && k.month === month)) throw new HttpError(409,'This club already has a meeting in that month.');
    slot.month = month;
    slot.meeting = change.meeting;
  }
  const dateless = [];
  for (const a of assignments) {
    const slot = found(slotById,a.slotId,'Slot');
    if (slot.clubId !== a.clubId) throw new HttpError(409,'Assignment does not match the meeting slot.');
    if (slot.meeting) {
      if (slot.meeting !== a.meeting) throw new HttpError(409,'Assignment does not match the meeting slot.');
    } else {
      if (a.meeting.slice(0,7) !== slot.month || a.meeting <= cycle.deadline) throw new HttpError(409,'Assignment meeting must fall in the slot month and after the voting deadline.');
      dateless.push({ slotId:a.slotId, meeting:a.meeting });
    }
  }
  const { warnings, inputs:{ kits,history,existing,active,allOther,dbToday } } = await scheduleWarnings(c,{ cycleId,cycleStatus:cycle.status,assignments,settings });
  if (publish) {
    if (!slots.length || slots.length !== assignments.length) throw new HttpError(409,'Every meeting needs an assignment before publication.');
  }
  const token = createHash('sha256').update(JSON.stringify({ cycleId,cycle,settings,assignments,unlockIds,publish,basis,slots,newSlots,removedSlotIds,datedSlots,kits,history,existing,locked,active,allOther,dbToday,warnings })).digest('hex');
  if (validateOnly) return { warnings, token };
  if (validationToken === undefined) {
    if (unlockIds.length) throw new HttpError(409,'Validate and confirm unlocked assignments before saving.');
    if (warnings.length) throw new HttpError(409,'Validate the schedule and review its warnings before saving.');
  } else if (typeof validationToken !== 'string' || validationToken !== token || (warnings.length && acknowledge !== true)) {
    throw new HttpError(409,'Schedule validation changed or warnings were not acknowledged. Review and validate again.');
  }
  await takeCheckpoint(c,cycleId,{ reason:publish?'before_publish':'before_save', createdBy });
  await c.query('DELETE FROM schedule_assignments WHERE cycle_id=$1',[cycleId]);
  if (removedSlotIds.length) await c.query('DELETE FROM meeting_slots WHERE cycle_id=$1 AND id=ANY($2)',[cycleId,removedSlotIds]);
  for (const s of newSlots) await c.query('INSERT INTO meeting_slots(id,cycle_id,club_id,month,meeting) VALUES($1,$2,$3,$4,NULL)',[s.id,cycleId,s.clubId,s.month]);
  for (const d of datedSlots) await c.query('UPDATE meeting_slots SET meeting=$3,month=COALESCE($4,month) WHERE cycle_id=$1 AND id=$2',[cycleId,d.id,d.meeting,d.meeting?.slice(0,7) ?? null]);
  for (const d of dateless) await c.query('UPDATE meeting_slots SET meeting=$3 WHERE cycle_id=$1 AND id=$2',[cycleId,d.slotId,d.meeting]);
  const column = (key) => assignments.map((a) => a[key]);
  await c.query(`INSERT INTO schedule_assignments(id,cycle_id,slot_id,club_id,kit_id,ready,meeting,due,locked)
    SELECT * FROM unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::date[],$7::date[],$8::date[],$9::boolean[])`,
    [column('id'),column('cycleId'),column('slotId'),column('clubId'),column('kitId'),column('ready'),column('meeting'),column('due'),column('locked')]);
  return { revision:(await c.query('UPDATE cycles SET status=$2,revision=revision+1 WHERE id=$1 RETURNING revision',[cycleId,publish?'published':'drafted'])).rows[0].revision };
}

async function schedule(req, res, validateOnly) {
  const b = object(req.body); const cycleId = id(req.params.cycleId);
  const options = { revision:expected(b.revision), publish:boolean(b.publish,'publish'), basis:b.basis === undefined ? null : object(b.basis),
    validateOnly, validationToken:b.validationToken, acknowledge:b.acknowledge, createdBy:req.auth?.uid };
  const proposal = parseProposal(b, cycleId);
  res.json(await transaction((c) => applySchedule(c, cycleId, proposal, options)));
}
router.post('/cycles/:cycleId/schedule/validate', (req,res) => schedule(req,res,true));
router.put('/cycles/:cycleId/schedule', (req,res) => schedule(req,res,false));
module.exports = { router, parseProposal, applySchedule };
