const { createHash, randomUUID } = require('node:crypto');
const { HttpError } = require('../http');
const { scheduleWarnings } = require('./schedule-warnings');

const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function readSchedule(c, cycleId) {
  const cycle = (await c.query('SELECT id,name,status,revision FROM cycles WHERE id=$1', [cycleId])).rows[0];
  if (!cycle) return null;
  const slots = (await c.query(`SELECT id,club_id AS "clubId",month,to_char(meeting,'YYYY-MM-DD') AS meeting
    FROM meeting_slots WHERE cycle_id=$1 ORDER BY id`, [cycleId])).rows;
  const assignments = (await c.query(`SELECT id,slot_id AS "slotId",club_id AS "clubId",kit_id AS "kitId",
    to_char(ready,'YYYY-MM-DD') AS ready,to_char(meeting,'YYYY-MM-DD') AS meeting,to_char(due,'YYYY-MM-DD') AS due,locked
    FROM schedule_assignments WHERE cycle_id=$1 ORDER BY id`, [cycleId])).rows;
  return { cycle, slots, assignments };
}

function summarize(slots, assignments) {
  const clubs = {};
  const club = (clubId) => (clubs[clubId] ||= { slots: 0, assignments: 0, locked: 0 });
  for (const slot of slots) club(slot.clubId).slots += 1;
  for (const assignment of assignments) {
    club(assignment.clubId).assignments += 1;
    if (assignment.locked) club(assignment.clubId).locked += 1;
  }
  return { slots: slots.length, assignments: assignments.length,
    locked: assignments.filter((assignment) => assignment.locked).length, clubs };
}

// Copies one cycle's meetings and assignments into schedule_checkpoints inside the caller's
// transaction. Automatic checkpoints are skipped when there is nothing to lose, or when the
// most recent checkpoint has the same content for the same reason, so repeated saves don't
// pile up duplicates while each kind of destructive action still shows in the history.
async function takeCheckpoint(c, cycleId, { kind = 'auto', reason, label = null, createdBy = null }) {
  const current = await readSchedule(c, cycleId);
  if (!current) return null;
  const { cycle, slots, assignments } = current;
  const contentHash = hash({ slots, assignments });
  if (kind === 'auto') {
    if (!slots.length && !assignments.length) return null;
    const latest = await c.query('SELECT id,content_hash,reason FROM schedule_checkpoints WHERE cycle_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1', [cycleId]);
    if (latest.rowCount && latest.rows[0].content_hash === contentHash && latest.rows[0].reason === reason) return latest.rows[0].id;
  }
  const checkpointId = randomUUID();
  await c.query(`INSERT INTO schedule_checkpoints(id,cycle_id,cycle_name,kind,reason,label,created_by,cycle_status,cycle_revision,content_hash,payload,summary)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [checkpointId, cycleId, cycle.name, kind, reason, label, createdBy, cycle.status, cycle.revision, contentHash,
      JSON.stringify({ slots, assignments }), JSON.stringify(summarize(slots, assignments))]);
  return checkpointId;
}

// Checkpoints every cycle touched by a set of rows that is about to be deleted.
async function checkpointCycles(c, cycleIds, options) {
  for (const cycleId of [...new Set(cycleIds)].sort()) await takeCheckpoint(c, cycleId, options);
}

function scheduleChanges(before, after) {
  const changes = [];
  const beforeSlots = new Map(before.slots.map((slot) => [slot.id, slot]));
  const afterSlots = new Map(after.slots.map((slot) => [slot.id, slot]));
  const beforeBySlot = new Map(before.assignments.map((a) => [a.slotId, a]));
  const afterBySlot = new Map(after.assignments.map((a) => [a.slotId, a]));
  const slotIds = [...new Set([...beforeSlots.keys(), ...afterSlots.keys()])].sort();
  for (const slotId of slotIds) {
    const from = beforeSlots.get(slotId); const to = afterSlots.get(slotId);
    const slot = to ?? from;
    const entry = (change, extra = {}) => changes.push({ slotId, clubId: slot.clubId, month: slot.month, change, ...extra });
    if (!from) entry('meetingAdded', { meeting: to.meeting });
    else if (!to) entry('meetingRemoved', { meeting: from.meeting });
    else if (from.meeting !== to.meeting || from.month !== to.month) entry('meetingMoved', { from: from.meeting ?? from.month, to: to.meeting ?? to.month });
    const was = beforeBySlot.get(slotId); const now = afterBySlot.get(slotId);
    if (was && !now) entry('assignmentRemoved', { kitId: was.kitId, locked: was.locked });
    else if (!was && now) entry('assignmentAdded', { kitId: now.kitId, locked: now.locked });
    else if (was && now) {
      if (was.kitId !== now.kitId) entry('kitChanged', { from: was.kitId, to: now.kitId });
      if (was.ready !== now.ready || was.due !== now.due) entry('loanDatesChanged', { from: { ready: was.ready, due: was.due }, to: { ready: now.ready, due: now.due } });
      if (was.locked !== now.locked) entry(now.locked ? 'locked' : 'unlocked');
    }
  }
  return changes;
}

// Works out what restoring a checkpoint would do to the live schedule: which rows can come
// back, which can't (and why), the resulting warnings and changes, and a token that
// confirms the preview is still accurate when the restore is applied.
async function restorePlan(c, checkpointId) {
  const checkpoint = (await c.query('SELECT id,cycle_id AS "cycleId",payload FROM schedule_checkpoints WHERE id=$1', [checkpointId])).rows[0];
  if (!checkpoint) throw new HttpError(404, 'Checkpoint not found.');
  const cycle = (await c.query(`SELECT id,name,status,revision,to_char(deadline,'YYYY-MM-DD') AS deadline,
    to_char(starts_on,'YYYY-MM') AS "startMonth",to_char(ends_on,'YYYY-MM') AS "endMonth" FROM cycles WHERE id=$1 FOR UPDATE`, [checkpoint.cycleId])).rows[0];
  if (!cycle) throw new HttpError(409, 'The cycle this checkpoint belongs to has been deleted, so it cannot be restored here.');
  const current = await readSchedule(c, cycle.id);
  const { slots, assignments } = checkpoint.payload;
  const clubIds = new Set((await c.query('SELECT id FROM clubs WHERE id=ANY($1::text[])', [[...new Set(slots.map((s) => s.clubId))]])).rows.map((r) => r.id));
  const kitIds = new Set((await c.query('SELECT id FROM kits WHERE id=ANY($1::text[])', [[...new Set(assignments.map((a) => a.kitId))]])).rows.map((r) => r.id));
  const takenSlotIds = new Set((await c.query('SELECT id FROM meeting_slots WHERE cycle_id<>$1 AND id=ANY($2::text[])', [cycle.id, slots.map((s) => s.id)])).rows.map((r) => r.id));
  const takenAssignmentIds = new Set((await c.query('SELECT id FROM schedule_assignments WHERE cycle_id<>$1 AND (id=ANY($2::text[]) OR slot_id=ANY($3::text[]))',
    [cycle.id, assignments.map((a) => a.id), assignments.map((a) => a.slotId)])).rows.map((r) => r.id));
  const dropped = [];
  const restoredSlots = slots.filter((slot) => {
    const reason = !clubIds.has(slot.clubId) ? 'clubMissing'
      : slot.month < cycle.startMonth || slot.month > cycle.endMonth ? 'outsideCycle'
      : takenSlotIds.has(slot.id) ? 'idInUse' : null;
    if (reason) dropped.push({ kind: 'meeting', id: slot.id, clubId: slot.clubId, month: slot.month, reason });
    return !reason;
  });
  const restoredSlotIds = new Set(restoredSlots.map((slot) => slot.id));
  const restoredAssignments = assignments.filter((a) => {
    const reason = !restoredSlotIds.has(a.slotId) ? 'meetingNotRestored' : !kitIds.has(a.kitId) ? 'kitMissing'
      : takenAssignmentIds.has(a.id) ? 'idInUse' : null;
    if (reason) dropped.push({ kind: 'assignment', id: a.id, clubId: a.clubId, slotId: a.slotId, kitId: a.kitId, reason });
    return !reason;
  });
  if (restoredAssignments.length && cycle.status === 'open') {
    throw new HttpError(409, 'Open voting on this cycle before restoring a schedule into it.');
  }
  const status = restoredAssignments.length ? 'drafted' : ['drafted', 'published'].includes(cycle.status) ? 'collecting' : cycle.status;
  const settings = (await c.query('SELECT loan_days,buffer_days FROM lending_settings WHERE singleton=true')).rows[0];
  const proposal = restoredAssignments.map((a) => ({ ...a, cycleId: cycle.id }));
  const { warnings, inputs } = await scheduleWarnings(c, { cycleId: cycle.id, cycleStatus: status, assignments: proposal, settings });
  const after = { slots: restoredSlots, assignments: restoredAssignments };
  const changes = scheduleChanges(current, after);
  const token = hash({ checkpointId, cycle, current, after, dropped, status, settings, warnings, inputs });
  return { checkpointId, cycle, status, slots: restoredSlots, assignments: proposal, dropped, warnings, changes, token };
}

async function applyRestore(c, plan, createdBy) {
  await takeCheckpoint(c, plan.cycle.id, { kind: 'pre_restore', reason: 'before_restore', createdBy });
  await c.query('DELETE FROM schedule_assignments WHERE cycle_id=$1', [plan.cycle.id]);
  await c.query('DELETE FROM meeting_slots WHERE cycle_id=$1', [plan.cycle.id]);
  for (const s of plan.slots) {
    await c.query('INSERT INTO meeting_slots(id,cycle_id,club_id,month,meeting) VALUES($1,$2,$3,$4,$5)', [s.id, plan.cycle.id, s.clubId, s.month, s.meeting]);
  }
  const column = (key) => plan.assignments.map((a) => a[key]);
  await c.query(`INSERT INTO schedule_assignments(id,cycle_id,slot_id,club_id,kit_id,ready,meeting,due,locked)
    SELECT * FROM unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::date[],$7::date[],$8::date[],$9::boolean[])`,
    [column('id'), column('cycleId'), column('slotId'), column('clubId'), column('kitId'), column('ready'), column('meeting'), column('due'), column('locked')]);
  return (await c.query('UPDATE cycles SET status=$2,revision=revision+1 WHERE id=$1 RETURNING revision', [plan.cycle.id, plan.status])).rows[0].revision;
}

module.exports = { takeCheckpoint, checkpointCycles, restorePlan, applyRestore, scheduleChanges, summarize };
