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
async function takeCheckpoint(c, cycleId, { kind = 'auto', reason, label = null, createdBy = null, clubId = null }) {
  const current = await readSchedule(c, cycleId);
  if (!current) return null;
  const { cycle, slots, assignments } = current;
  const contentHash = hash({ slots, assignments });
  if (kind === 'auto') {
    if (!slots.length && !assignments.length) return null;
    const latest = await c.query('SELECT id,content_hash,reason,club_id FROM schedule_checkpoints WHERE cycle_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1', [cycleId]);
    const last = latest.rows[0];
    if (last && last.content_hash === contentHash && last.reason === reason && last.club_id === clubId) return last.id;
  }
  const checkpointId = randomUUID();
  await c.query(`INSERT INTO schedule_checkpoints(id,cycle_id,cycle_name,kind,reason,label,created_by,cycle_status,cycle_revision,content_hash,payload,summary,club_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [checkpointId, cycleId, cycle.name, kind, reason, label, createdBy, cycle.status, cycle.revision, contentHash,
      JSON.stringify({ slots, assignments }), JSON.stringify(summarize(slots, assignments)), clubId]);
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
// confirms the preview is still accurate when the restore is applied. With clubId, only that
// club's meetings and assignments come back from the checkpoint; every other club keeps its
// live schedule. That is how a restored club gets its archived meetings back.
async function restorePlan(c, checkpointId, { clubId = null } = {}) {
  const checkpoint = (await c.query('SELECT id,cycle_id AS "cycleId",payload FROM schedule_checkpoints WHERE id=$1', [checkpointId])).rows[0];
  if (!checkpoint) throw new HttpError(404, 'Checkpoint not found.');
  const cycle = (await c.query(`SELECT id,name,status,revision,to_char(deadline,'YYYY-MM-DD') AS deadline,
    to_char(starts_on,'YYYY-MM') AS "startMonth",to_char(ends_on,'YYYY-MM') AS "endMonth",archived_at IS NOT NULL AS archived FROM cycles WHERE id=$1 FOR UPDATE`, [checkpoint.cycleId])).rows[0];
  if (!cycle) throw new HttpError(409, 'The cycle this checkpoint belongs to has been deleted, so it cannot be restored here.');
  if (cycle.archived) throw new HttpError(409, 'This cycle is archived. Restore the cycle before restoring its schedule.');
  delete cycle.archived;
  const current = await readSchedule(c, cycle.id);
  const ofClub = (row) => clubId === null || row.clubId === clubId;
  const slots = checkpoint.payload.slots.filter(ofClub);
  const assignments = checkpoint.payload.assignments.filter(ofClub);
  const clubRows = (await c.query('SELECT id,archived_at IS NOT NULL AS archived FROM clubs WHERE id=ANY($1::text[])', [[...new Set(slots.map((s) => s.clubId))]])).rows;
  const clubIds = new Set(clubRows.filter((r) => !r.archived).map((r) => r.id));
  const archivedClubIds = new Set(clubRows.filter((r) => r.archived).map((r) => r.id));
  const kitIds = new Set((await c.query('SELECT id FROM kits WHERE id=ANY($1::text[])', [[...new Set(assignments.map((a) => a.kitId))]])).rows.map((r) => r.id));
  const takenSlotIds = new Set((await c.query('SELECT id FROM meeting_slots WHERE cycle_id<>$1 AND id=ANY($2::text[])', [cycle.id, slots.map((s) => s.id)])).rows.map((r) => r.id));
  const takenAssignmentIds = new Set((await c.query('SELECT id FROM schedule_assignments WHERE cycle_id<>$1 AND (id=ANY($2::text[]) OR slot_id=ANY($3::text[]))',
    [cycle.id, assignments.map((a) => a.id), assignments.map((a) => a.slotId)])).rows.map((r) => r.id));
  const dropped = [];
  const restoredSlots = slots.filter((slot) => {
    const reason = archivedClubIds.has(slot.clubId) ? 'clubArchived' : !clubIds.has(slot.clubId) ? 'clubMissing'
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
  if (!['collecting', 'drafted', 'published'].includes(cycle.status)) {
    throw new HttpError(409, 'Start collecting preferences on this cycle before restoring a schedule into it.');
  }
  // For a single club, the other clubs' live meetings and assignments are part of the target.
  const others = { slots: current.slots.filter((s) => !ofClub(s)), assignments: current.assignments.filter((a) => !ofClub(a)) };
  const proposal = draftProposal(current, [...others.slots, ...restoredSlots], `${checkpointId}:${clubId ?? ''}:${cycle.revision}`,
    [...others.assignments, ...restoredAssignments].map((a) => ({ ...a, cycleId: cycle.id })));
  const draft = (await c.query('SELECT revision,updated_at AS "updatedAt" FROM cycle_working_drafts WHERE cycle_id=$1 FOR UPDATE', [cycle.id])).rows[0] ?? null;
  const settings = (await c.query('SELECT loan_days,buffer_days FROM lending_settings WHERE singleton=true')).rows[0];
  const { warnings, inputs } = await scheduleWarnings(c, { cycleId: cycle.id, cycleStatus: cycle.status, assignments: proposal.assignments, settings });
  const changes = scheduleChanges(current, proposal.after);
  const token = hash({ checkpointId, clubId, cycle, current, proposal, dropped, draft, settings, warnings, inputs });
  return { checkpointId, clubId, cycle, proposal, draft, dropped, warnings, changes, token };
}

// Expresses restored meetings and assignments as a working-draft proposal relative to the
// live schedule. A restored meeting keeps its id when the live meeting with that id can be
// turned into it by a date change; otherwise the live one is removed and the restored one
// is added under a new id, so the server's slot rules still hold. New ids are derived from
// seed so the same preview always produces the same proposal (and token).
function draftProposal(current, slots, seed, assignments) {
  const live = new Map(current.slots.map((slot) => [slot.id, slot]));
  const slotIds = new Map();
  const kept = new Set();
  const newSlots = []; const datedSlots = []; const afterSlots = [];
  for (const slot of slots) {
    const was = live.get(slot.id);
    const compatible = was && was.clubId === slot.clubId && (slot.meeting !== null || (was.meeting === null && was.month === slot.month));
    const slotId = compatible || !was ? slot.id : `restored-${hash([seed, slot.id]).slice(0, 32)}`;
    slotIds.set(slot.id, slotId);
    if (compatible) kept.add(slot.id);
    else newSlots.push({ id: slotId, clubId: slot.clubId, month: slot.month });
    if (slot.meeting !== null && (!compatible || slot.meeting !== was.meeting)) datedSlots.push({ id: slotId, meeting: slot.meeting });
    afterSlots.push({ ...slot, id: slotId });
  }
  const restored = assignments.map((a) => ({ ...a, slotId: slotIds.get(a.slotId) }));
  const restoredById = new Map(restored.map((a) => [a.id, a]));
  const unlockIds = current.assignments.filter((old) => old.locked && (!restoredById.has(old.id)
    || ['slotId', 'clubId', 'kitId', 'ready', 'meeting', 'due'].some((key) => old[key] !== restoredById.get(old.id)[key]))).map((old) => old.id).sort();
  return {
    assignments: restored, newSlots, datedSlots, unlockIds,
    removedSlotIds: current.slots.filter((slot) => !kept.has(slot.id)).map((slot) => slot.id).sort(),
    after: { slots: afterSlots, assignments: restored },
  };
}

// Writes the restore into the cycle's working draft, replacing any draft there. The live
// schedule is untouched until the draft is reviewed and published.
async function applyRestore(c, plan, updatedBy) {
  const { after, ...payload } = plan.proposal;
  const values = [plan.cycle.id, plan.cycle.revision, JSON.stringify(payload), updatedBy ?? null];
  const saved = plan.draft
    ? await c.query(`UPDATE cycle_working_drafts SET base_revision=$2,payload=$3,updated_by=$4,updated_at=clock_timestamp(),revision=revision+1
        WHERE cycle_id=$1 RETURNING revision`, values)
    : await c.query('INSERT INTO cycle_working_drafts(cycle_id,base_revision,payload,updated_by) VALUES($1,$2,$3,$4) RETURNING revision', values);
  return saved.rows[0].revision;
}

module.exports = { takeCheckpoint, checkpointCycles, restorePlan, applyRestore, draftProposal, scheduleChanges, summarize };
