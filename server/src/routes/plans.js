const express = require('express');
const { createHash, randomUUID } = require('node:crypto');
const { HttpError, object, text } = require('../http');
const { id, date, list, unique, expected, transaction, one, stale } = require('./workflow-util');
const { takeCheckpoint } = require('./checkpoint-util');
const { parseProposal, applySchedule } = require('./schedules');
const { blockedByLoan } = require('./schedule-warnings');
const { STALE_BASE } = require('./drafts');
const { getCycle } = require('./cycles');
const router = express.Router();

// Plans are stored in the cycles table. At most one per library is active, and at most one is
// open for voting; the database enforces both. The two are independent of each other.
const MAX_ROWS = 5000;
const isoDate = (column) => `to_char(${column},'YYYY-MM-DD')`;

const lockPlan = (c, planId) => one(c, `SELECT id,name,revision,is_active AS active,voting_open AS "votingOpen",${isoDate('starts_on')} AS "startsOn",${isoDate('ends_on')} AS "endsOn"
  FROM cycles WHERE id=$1 AND archived_at IS NULL FOR UPDATE`, [planId], 'Plan');

async function readPlan(c, planId) {
  const slots = (await c.query(`SELECT id,club_id AS "clubId",month,${isoDate('meeting')} AS meeting FROM meeting_slots WHERE cycle_id=$1 ORDER BY id`, [planId])).rows;
  const assignments = (await c.query(`SELECT id,cycle_id AS "cycleId",slot_id AS "slotId",club_id AS "clubId",kit_id AS "kitId",
    ${isoDate('ready')} AS ready,${isoDate('meeting')} AS meeting,${isoDate('due')} AS due,locked FROM schedule_assignments WHERE cycle_id=$1 ORDER BY id`, [planId])).rows;
  return { slots, assignments };
}

const readDraft = async (c, planId) => (await c.query(
  'SELECT base_revision AS "baseRevision",revision,payload FROM cycle_working_drafts WHERE cycle_id=$1 FOR UPDATE', [planId])).rows[0] ?? null;

// Opens voting on a plan until its deadline, or changes the deadline, or closes voting.
// Opening it here closes it on any other plan, which the caller must confirm with replace.
router.post('/cycles/:cycleId/voting', async (req, res) => {
  const b = object(req.body); const planId = id(req.params.cycleId); const rev = expected(b.revision);
  if (typeof b.open !== 'boolean') throw new HttpError(400, 'open is invalid.');
  const deadline = b.open ? date(b.deadline, 'deadline') : null;
  const result = await transaction(async (c) => {
    const plan = await lockPlan(c, planId);
    stale(plan.revision, rev);
    if (b.open) {
      if (!(await c.query('SELECT $1::date >= CURRENT_DATE AS valid', [deadline])).rows[0].valid) throw new HttpError(400, 'The voting deadline must be today or later.');
      const other = (await c.query('SELECT id,name FROM cycles WHERE voting_open AND id<>$1 FOR UPDATE', [planId])).rows[0];
      if (other && b.replace !== true) throw new HttpError(409, `Voting is open on ${other.name}. Confirm closing it there first.`);
      if (other) await c.query('UPDATE cycles SET voting_open=false,revision=revision+1 WHERE id=$1', [other.id]);
      await c.query('UPDATE cycles SET voting_open=true,deadline=$2,revision=revision+1 WHERE id=$1', [planId, deadline]);
    } else {
      if (!plan.votingOpen) throw new HttpError(409, 'Voting is not open on this plan.');
      await c.query('UPDATE cycles SET voting_open=false,revision=revision+1 WHERE id=$1', [planId]);
    }
    return getCycle(c, planId);
  });
  res.json(result);
});

// The plan's meetings and assignments with its working draft applied, which is what staff see.
// Rows whose club or kit has gone are left out. A draft can be slightly behind the saved plan,
// so anything that no longer matches is skipped rather than refused.
async function planWithDraft(c, planId) {
  const saved = await readPlan(c, planId);
  const draft = await readDraft(c, planId);
  let { slots, assignments } = saved;
  if (draft) {
    const payload = parseProposal(draft.payload, planId);
    const removed = new Set(payload.removedSlotIds);
    slots = [...saved.slots.filter((slot) => !removed.has(slot.id)), ...payload.newSlots.map((slot) => ({ ...slot, meeting: null }))];
    const dates = new Map(payload.datedSlots.map((slot) => [slot.id, slot.meeting]));
    slots = slots.map((slot) => !dates.has(slot.id) ? slot : { ...slot, meeting: dates.get(slot.id), month: dates.get(slot.id)?.slice(0, 7) ?? slot.month });
    assignments = payload.assignments;
  }
  const clubs = new Set((await c.query('SELECT id FROM clubs WHERE archived_at IS NULL')).rows.map((row) => row.id));
  const kits = new Map((await c.query('SELECT id,title_id AS "titleId" FROM kits')).rows.map((row) => [row.id, row.titleId]));
  const taken = new Set();
  slots = slots.filter((slot) => {
    const key = `${slot.clubId}\0${slot.month}`;
    if (!clubs.has(slot.clubId) || taken.has(key)) return false;
    taken.add(key);
    return true;
  });
  const slotById = new Map(slots.map((slot) => [slot.id, slot]));
  assignments = assignments.filter((a) => {
    const slot = slotById.get(a.slotId);
    return slot && slot.clubId === a.clubId && kits.has(a.kitId) && a.meeting.slice(0, 7) === slot.month && (!slot.meeting || slot.meeting === a.meeting);
  });
  return { slots, assignments, titleByKit: kits };
}

async function insertSlots(c, planId, slots) {
  const column = (key) => slots.map((slot) => slot[key]);
  await c.query(`INSERT INTO meeting_slots(id,cycle_id,club_id,month,meeting)
    SELECT s.id,$1,s.club_id,s.month,s.meeting FROM unnest($2::text[],$3::text[],$4::text[],$5::date[]) AS s(id,club_id,month,meeting)`,
    [planId, column('id'), column('clubId'), column('month'), column('meeting')]);
}

// Copies votes and final rankings. readTitles are titles each club is already getting in the
// source plan: in a plan for new dates they become "already read", so they aren't chosen again.
async function copyVotes(c, sourceId, planId, readTitles) {
  const clubIds = readTitles.map((row) => row.clubId); const titleIds = readTitles.map((row) => row.titleId);
  const withRead = 'WITH read AS (SELECT DISTINCT * FROM unnest($3::text[],$4::text[]) AS r(club_id,title_id))';
  const params = [planId, sourceId, clubIds, titleIds];
  const active = 'club_id IN (SELECT id FROM clubs WHERE archived_at IS NULL)';
  await c.query(`INSERT INTO ballots(cycle_id,club_id,person_id) SELECT $1,club_id,person_id FROM ballots WHERE cycle_id=$2 AND ${active}`, [planId, sourceId]);
  await c.query(`${withRead} INSERT INTO ballot_marks(cycle_id,club_id,person_id,title_id,mark,rank)
    SELECT $1,m.club_id,m.person_id,m.title_id,m.mark,
      CASE WHEN m.mark='selected' THEN row_number() OVER (PARTITION BY m.club_id,m.person_id ORDER BY m.rank) END
    FROM ballot_marks m WHERE m.cycle_id=$2 AND m.${active}
      AND NOT EXISTS (SELECT 1 FROM read r WHERE r.club_id=m.club_id AND r.title_id=m.title_id)`, params);
  await c.query(`${withRead} INSERT INTO ballot_marks(cycle_id,club_id,person_id,title_id,mark,rank)
    SELECT $1,b.club_id,b.person_id,r.title_id,'read',NULL FROM ballots b JOIN read r ON r.club_id=b.club_id WHERE b.cycle_id=$2 AND b.${active}`, params);
  await c.query(`INSERT INTO finalized_groups(cycle_id,club_id) SELECT $1,club_id FROM finalized_groups WHERE cycle_id=$2 AND ${active}`, [planId, sourceId]);
  await c.query(`${withRead} INSERT INTO finalized_rankings(cycle_id,club_id,title_id,rank)
    SELECT $1,f.club_id,f.title_id,row_number() OVER (PARTITION BY f.club_id ORDER BY f.rank) FROM finalized_rankings f
    WHERE f.cycle_id=$2 AND f.${active} AND NOT EXISTS (SELECT 1 FROM read r WHERE r.club_id=f.club_id AND r.title_id=f.title_id)`, params);
}

// Copies a plan, including unpublished draft changes, as an inactive plan closed to voting.
// "same" keeps the months, meetings and kits. "new" takes new months and the meetings worked
// out by the app from each club's rule, and leaves kits unassigned.
router.post('/cycles/:cycleId/duplicate', async (req, res) => {
  const b = object(req.body); const sourceId = id(req.params.cycleId); const rev = expected(b.revision);
  const name = text(b.name, 'name', true, 200);
  if (b.mode !== 'same' && b.mode !== 'new') throw new HttpError(400, 'mode is invalid.');
  const dates = b.mode === 'new' ? { startsOn: date(b.startsOn, 'startsOn'), endsOn: date(b.endsOn, 'endsOn') } : null;
  if (dates && dates.startsOn > dates.endsOn) throw new HttpError(400, 'The plan must start on or before it ends.');
  const months = dates ? list(b.slots, 'slots', MAX_ROWS).map((value) => {
    const slot = object(value);
    if (typeof slot.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(slot.month)) throw new HttpError(400, 'month is invalid.');
    if (slot.month < dates.startsOn.slice(0, 7) || slot.month > dates.endsOn.slice(0, 7)) throw new HttpError(400, 'Every month must fall within the plan.');
    return { id: randomUUID(), clubId: id(slot.clubId, 'clubId'), month: slot.month, meeting: null };
  }) : [];
  unique(months.map((slot) => `${slot.clubId}\0${slot.month}`), 'club months');
  const result = await transaction(async (c) => {
    const source = await lockPlan(c, sourceId);
    stale(source.revision, rev);
    const planId = randomUUID();
    const { startsOn, endsOn } = dates ?? source;
    await c.query("INSERT INTO cycles(id,name,starts_on,ends_on,status) VALUES($1,$2,$3,$4,'drafted')", [planId, name, startsOn, endsOn]);
    const { slots, assignments, titleByKit } = await planWithDraft(c, sourceId);
    if (dates) {
      const clubs = new Set((await c.query('SELECT id FROM clubs WHERE archived_at IS NULL')).rows.map((row) => row.id));
      if (months.some((slot) => !clubs.has(slot.clubId))) throw new HttpError(409, 'A club was archived or removed. Refresh and try again.');
      await insertSlots(c, planId, months);
      await copyVotes(c, sourceId, planId, assignments.map((a) => ({ clubId: a.clubId, titleId: titleByKit.get(a.kitId) })));
    } else {
      const slotIds = new Map(slots.map((slot) => [slot.id, randomUUID()]));
      const meetings = new Map(assignments.map((a) => [a.slotId, a.meeting]));
      await insertSlots(c, planId, slots.map((slot) => ({ ...slot, id: slotIds.get(slot.id), meeting: slot.meeting ?? meetings.get(slot.id) ?? null })));
      const column = (key) => assignments.map((a) => a[key]);
      await c.query(`INSERT INTO schedule_assignments(id,cycle_id,slot_id,club_id,kit_id,ready,meeting,due,locked)
        SELECT a.id,$1,a.slot_id,a.club_id,a.kit_id,a.ready,a.meeting,a.due,a.locked
        FROM unnest($2::text[],$3::text[],$4::text[],$5::text[],$6::date[],$7::date[],$8::date[],$9::boolean[]) AS a(id,slot_id,club_id,kit_id,ready,meeting,due,locked)`,
        [planId, assignments.map(() => randomUUID()), assignments.map((a) => slotIds.get(a.slotId)), column('clubId'), column('kitId'), column('ready'), column('meeting'), column('due'), column('locked')]);
      await copyVotes(c, sourceId, planId, []);
    }
    return getCycle(c, planId);
  });
  res.status(201).json(result);
});

// Works out what activating a plan would do now: what members stop seeing, what is still out,
// and what blocks it. The token confirms nothing has changed when the switch is made.
async function activationPlan(c, planId, rev) {
  const plan = await lockPlan(c, planId);
  stale(plan.revision, rev);
  if (plan.active) throw new HttpError(409, 'This plan is already active.');
  const draft = await readDraft(c, planId);
  const saved = await readPlan(c, planId);
  const proposal = draft ? parseProposal(draft.payload, planId)
    : { assignments: saved.assignments, unlockIds: [], newSlots: [], removedSlotIds: [], datedSlots: [] };
  // Votes also change a plan's revision, so a draft started earlier is fine as long as it still fits.
  const validation = await applySchedule(c, planId, proposal, { revision: plan.revision, publish: true, validateOnly: true }).catch((error) => {
    if (error instanceof HttpError && draft && draft.baseRevision !== plan.revision) throw new HttpError(409, STALE_BASE);
    throw error;
  });
  const today = (await c.query(`SELECT ${isoDate('CURRENT_DATE')} AS today`)).rows[0].today;
  const settings = (await c.query('SELECT buffer_days FROM lending_settings WHERE singleton=true')).rows[0];
  const assignmentBySlot = new Map(proposal.assignments.map((a) => [a.slotId, a]));
  const nextMeeting = (slots, meetingOf) => slots.map((slot) => ({ clubId: slot.clubId, month: slot.month, meeting: meetingOf(slot) }))
    .filter((slot) => (slot.meeting ?? slot.month) >= (slot.meeting ? today : today.slice(0, 7)))
    .sort((x, y) => (x.meeting ?? x.month).localeCompare(y.meeting ?? y.month));
  const upcoming = nextMeeting(validation.slots, (slot) => slot.meeting ?? assignmentBySlot.get(slot.id)?.meeting ?? null);
  const previous = (await c.query('SELECT id,name,revision FROM cycles WHERE is_active FOR UPDATE')).rows[0] ?? null;
  let replaces = null;
  if (previous) {
    const remaining = nextMeeting((await readPlan(c, previous.id)).slots, (slot) => slot.meeting);
    const counts = new Map();
    for (const slot of remaining) counts.set(slot.clubId, (counts.get(slot.clubId) ?? 0) + 1);
    replaces = { id: previous.id, name: previous.name, nextMeeting: remaining[0] ? remaining[0].meeting ?? remaining[0].month : null,
      remaining: [...counts].map(([clubId, meetings]) => ({ clubId, meetings })).sort((x, y) => x.clubId.localeCompare(y.clubId)) };
  }
  const out = (await c.query(`SELECT k.id AS "kitId",COALESCE((SELECT identifier FROM kit_identifiers WHERE kit_id=k.id AND kind='kit'),k.id) AS barcode,
      l.club_id AS "clubId",l.assignment_id AS "assignmentId",${isoDate('l.ready')} AS ready,${isoDate('l.due')} AS due
    FROM kits k LEFT JOIN kit_loans l ON l.kit_id=k.id WHERE k.status='out' ORDER BY k.id`)).rows;
  const kitsOut = out.map((loan) => {
    const needed = proposal.assignments.filter((a) => a.kitId === loan.kitId && a.due >= today && blockedByLoan(loan, a, settings.buffer_days, today))
      .sort((x, y) => x.ready.localeCompare(y.ready))[0];
    return { kitId: loan.kitId, barcode: loan.barcode, clubId: loan.clubId, due: loan.due, neededOn: needed?.ready ?? null };
  });
  const preview = {
    planId, planRevision: plan.revision, meetings: validation.slots.length, unassigned: validation.slots.length - proposal.assignments.length,
    firstMeeting: upcoming[0] ? upcoming[0].meeting ?? upcoming[0].month : null, upcomingMeetings: upcoming.length,
    replaces, kitsOut, warnings: validation.warnings, hasDraft: !!draft,
  };
  const token = createHash('sha256').update(JSON.stringify({ preview, schedule: validation.token, draft: draft?.revision ?? null, previous })).digest('hex');
  return { plan, draft, proposal, previous, scheduleToken: validation.token, preview: { ...preview, token } };
}

router.post('/cycles/:cycleId/activate/preview', async (req, res) => {
  const b = object(req.body); const planId = id(req.params.cycleId); const rev = expected(b.revision);
  res.json((await transaction((c) => activationPlan(c, planId, rev))).preview);
});

// Makes a plan the active one immediately, in place of any other. Its draft is applied first.
router.post('/cycles/:cycleId/activate', async (req, res) => {
  const b = object(req.body); const planId = id(req.params.cycleId); const rev = expected(b.revision);
  if (b.acknowledge !== true || typeof b.token !== 'string' || !/^[a-f0-9]{64}$/.test(b.token)) throw new HttpError(400, 'Review and confirm the activation preview first.');
  const result = await transaction(async (c) => {
    const { draft, proposal, previous, scheduleToken, preview } = await activationPlan(c, planId, rev);
    if (preview.token !== b.token) throw new HttpError(409, 'Something changed since the preview. Review the new details before activating.');
    if (!preview.meetings) throw new HttpError(409, 'Add meetings to this plan before activating it.');
    if (preview.unassigned) throw new HttpError(409, 'Every meeting needs a kit before this plan can be activated.');
    const createdBy = req.auth?.uid;
    if (draft) {
      await applySchedule(c, planId, proposal, { revision: rev, publish: true, validateOnly: false, validationToken: scheduleToken, acknowledge: true, createdBy });
      await c.query('DELETE FROM cycle_working_drafts WHERE cycle_id=$1', [planId]);
    }
    await takeCheckpoint(c, planId, { reason: 'before_activate', createdBy });
    if (previous) {
      await takeCheckpoint(c, previous.id, { reason: 'before_replace', createdBy });
      await c.query('UPDATE cycles SET is_active=false,revision=revision+1 WHERE id=$1', [previous.id]);
    }
    await c.query('UPDATE cycles SET is_active=true,revision=revision+1 WHERE id=$1', [planId]);
    return getCycle(c, planId);
  });
  res.json(result);
});

module.exports = router;
