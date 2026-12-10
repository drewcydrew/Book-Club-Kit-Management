const express = require('express');
const { HttpError, object } = require('../http');
const { id, expected, transaction, one, stale } = require('./workflow-util');
const { takeCheckpoint } = require('./checkpoint-util');
const router = express.Router();

// Kits that are picked up right now under one of this club's or cycle's assignments. The
// current loan of a kit is its latest published assignment that has started. Archiving
// would drop the assignment that says when the kit is due back, so it waits for the return.
async function kitsOut(c, column, value) {
  return (await c.query(`WITH current_loan AS (
      SELECT DISTINCT ON (a.kit_id) a.kit_id,a.club_id,a.cycle_id
      FROM schedule_assignments a JOIN cycles cy ON cy.id=a.cycle_id
      WHERE cy.status='published' AND cy.archived_at IS NULL AND a.ready <= CURRENT_DATE
      ORDER BY a.kit_id,a.ready DESC,a.id)
    SELECT COALESCE((SELECT identifier FROM kit_identifiers WHERE kit_id=k.id AND kind='kit'),k.id) AS barcode
    FROM current_loan l JOIN kits k ON k.id=l.kit_id WHERE k.status='out' AND l.${column}=$1 ORDER BY 1`, [value])).rows.map((r) => r.barcode);
}

function refuseKitsOut(barcodes, subject) {
  if (!barcodes.length) return;
  const many = barcodes.length > 1;
  throw new HttpError(409, `${many ? 'Kits' : 'Kit'} ${barcodes.join(', ')} ${many ? 'are' : 'is'} picked up for this ${subject}. Record ${many ? 'their' : 'its'} return before archiving.`);
}

// Takes a checkpoint of each active cycle holding the club's meetings, then removes those
// meetings and assignments. Archived cycles are left as they are.
async function removeClubFromCycles(c, clubId, checkpoint) {
  const cycleIds = (await c.query(`SELECT DISTINCT s.cycle_id FROM meeting_slots s JOIN cycles cy ON cy.id=s.cycle_id
    WHERE s.club_id=$1 AND cy.archived_at IS NULL ORDER BY 1`, [clubId])).rows.map((r) => r.cycle_id);
  for (const cycleId of cycleIds) await takeCheckpoint(c, cycleId, { ...checkpoint, clubId });
  const assignments = await c.query('DELETE FROM schedule_assignments WHERE club_id=$1 AND cycle_id=ANY($2::text[])', [clubId, cycleIds]);
  const slots = await c.query('DELETE FROM meeting_slots WHERE club_id=$1 AND cycle_id=ANY($2::text[])', [clubId, cycleIds]);
  await c.query('UPDATE cycles SET revision=revision+1 WHERE id=ANY($1::text[])', [cycleIds]);
  return { cycles: cycleIds.length, slots: slots.rowCount, assignments: assignments.rowCount };
}

// Archives a club: its meetings and assignments in active cycles are checkpointed and
// removed; its members, ballots, kit links and reading history are kept for a restore.
router.post('/clubs/:clubId/archive', async (req, res) => {
  const b = object(req.body); const rev = expected(b.revision); const clubId = id(req.params.clubId, 'clubId');
  const result = await transaction(async (c) => {
    const club = await one(c, 'SELECT id,name,revision,archived_at IS NOT NULL AS archived FROM clubs WHERE id=$1 FOR UPDATE', [clubId], 'Club');
    stale(club.revision, rev);
    if (club.archived) throw new HttpError(409, 'This club is already archived.');
    refuseKitsOut(await kitsOut(c, 'club_id', clubId), 'club');
    const removed = await removeClubFromCycles(c, clubId, { reason: 'before_club_archive', label: club.name, createdBy: req.auth?.uid });
    const saved = await one(c, `UPDATE clubs SET archived_at=clock_timestamp(),archived_by=$2,revision=revision+1 WHERE id=$1
      RETURNING id,name,archived_at AS "archivedAt",archived_by AS "archivedBy",revision`, [clubId, req.auth?.uid ?? null], 'Club');
    return { club: saved, removed };
  });
  res.json(result);
});

// Restores an archived club. Its meetings come back separately: the response lists, for
// each active cycle, the checkpoint taken when the club was archived, which can be restored
// for this club alone into that cycle's working draft.
router.post('/clubs/:clubId/restore', async (req, res) => {
  const b = object(req.body); const rev = expected(b.revision); const clubId = id(req.params.clubId, 'clubId');
  const result = await transaction(async (c) => {
    const club = await one(c, 'SELECT revision,archived_at IS NOT NULL AS archived FROM clubs WHERE id=$1 FOR UPDATE', [clubId], 'Club');
    stale(club.revision, rev);
    if (!club.archived) throw new HttpError(409, 'This club is not archived.');
    const saved = await one(c, `UPDATE clubs SET archived_at=NULL,archived_by=NULL,revision=revision+1 WHERE id=$1
      RETURNING id,name,revision`, [clubId], 'Club');
    const checkpoints = (await c.query(`SELECT DISTINCT ON (sc.cycle_id) sc.id AS "checkpointId",sc.cycle_id AS "cycleId",cy.name AS "cycleName",
        COALESCE((sc.summary->'clubs'->$1->>'slots')::int,0) AS meetings,COALESCE((sc.summary->'clubs'->$1->>'assignments')::int,0) AS assignments
      FROM schedule_checkpoints sc JOIN cycles cy ON cy.id=sc.cycle_id
      WHERE sc.club_id=$1 AND sc.reason='before_club_archive' AND cy.archived_at IS NULL
      ORDER BY sc.cycle_id,sc.created_at DESC,sc.id DESC`, [clubId])).rows.filter((row) => row.meetings > 0);
    return { club: saved, checkpoints };
  });
  res.json(result);
});

// Archives a cycle: it disappears from staff lists, member schedules and kit-clash checks.
// Its meetings, assignments, ballots and rankings stay in place for a restore.
router.post('/cycles/:cycleId/archive', async (req, res) => {
  const b = object(req.body); const rev = expected(b.revision); const cycleId = id(req.params.cycleId);
  const result = await transaction(async (c) => {
    const cycle = await one(c, 'SELECT revision,archived_at IS NOT NULL AS archived FROM cycles WHERE id=$1 FOR UPDATE', [cycleId], 'Cycle');
    stale(cycle.revision, rev);
    if (cycle.archived) throw new HttpError(409, 'This cycle is already archived.');
    refuseKitsOut(await kitsOut(c, 'cycle_id', cycleId), 'cycle');
    await takeCheckpoint(c, cycleId, { reason: 'before_cycle_archive', createdBy: req.auth?.uid });
    return one(c, `UPDATE cycles SET archived_at=clock_timestamp(),archived_by=$2,revision=revision+1 WHERE id=$1
      RETURNING id,name,status,archived_at AS "archivedAt",archived_by AS "archivedBy",revision`, [cycleId, req.auth?.uid ?? null], 'Cycle');
  });
  res.json(result);
});

// Restores an archived cycle. Meetings of clubs archived in the meantime are removed (after
// a checkpoint), so active cycles never hold an archived club's meetings; restoring the club
// brings them back.
router.post('/cycles/:cycleId/restore', async (req, res) => {
  const b = object(req.body); const rev = expected(b.revision); const cycleId = id(req.params.cycleId);
  const result = await transaction(async (c) => {
    const cycle = await one(c, 'SELECT revision,archived_at IS NOT NULL AS archived FROM cycles WHERE id=$1 FOR UPDATE', [cycleId], 'Cycle');
    stale(cycle.revision, rev);
    if (!cycle.archived) throw new HttpError(409, 'This cycle is not archived.');
    await c.query('UPDATE cycles SET archived_at=NULL,archived_by=NULL WHERE id=$1', [cycleId]);
    const archivedClubs = (await c.query(`SELECT DISTINCT cl.id,cl.name FROM meeting_slots s JOIN clubs cl ON cl.id=s.club_id
      WHERE s.cycle_id=$1 AND cl.archived_at IS NOT NULL ORDER BY cl.id`, [cycleId])).rows;
    for (const club of archivedClubs) {
      await takeCheckpoint(c, cycleId, { reason: 'before_club_archive', label: club.name, createdBy: req.auth?.uid, clubId: club.id });
      await c.query('DELETE FROM schedule_assignments WHERE cycle_id=$1 AND club_id=$2', [cycleId, club.id]);
      await c.query('DELETE FROM meeting_slots WHERE cycle_id=$1 AND club_id=$2', [cycleId, club.id]);
    }
    const saved = await one(c, 'UPDATE cycles SET revision=revision+1 WHERE id=$1 RETURNING id,name,status,revision', [cycleId], 'Cycle');
    return { cycle: saved, removedClubs: archivedClubs.map((club) => club.name) };
  });
  res.json(result);
});

module.exports = router;
