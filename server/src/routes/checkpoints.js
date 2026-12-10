const express = require('express');
const { withTransaction } = require('../db');
const { HttpError, object, text } = require('../http');
const { id, transaction, one } = require('./workflow-util');
const { takeCheckpoint, restorePlan, applyRestore } = require('./checkpoint-util');
const router = express.Router();

const columns = `sc.id,sc.cycle_id AS "cycleId",sc.cycle_name AS "cycleName",sc.kind,sc.reason,sc.label,sc.club_id AS "clubId",sc.created_by AS "createdBy",
  p.name AS "createdByName",sc.created_at AS "createdAt",sc.cycle_status AS "cycleStatus",sc.cycle_revision AS "cycleRevision",sc.summary`;
// created_by is the signed-in user's Firebase uid; the person's name is shown in History.
const source = `schedule_checkpoints sc LEFT JOIN firebase_identities f ON f.uid=sc.created_by LEFT JOIN people p ON p.id=f.person_id`;
// Optional: restore only this club's meetings and assignments from the checkpoint.
const restoreClub = (b) => b?.clubId === undefined || b?.clubId === null ? null : id(b.clubId, 'clubId');

// Newest first. Optionally limited to one cycle; checkpoints of deleted cycles are kept and listed too.
router.get('/checkpoints', async (req, res) => {
  const cycleId = req.query.cycleId === undefined ? null : id(req.query.cycleId, 'cycleId');
  const rows = await withTransaction(async (c) => (await c.query(
    `SELECT ${columns} FROM ${source} WHERE ($1::text IS NULL OR sc.cycle_id=$1) ORDER BY sc.created_at DESC,sc.id DESC LIMIT 500`, [cycleId])).rows,
  { readOnly: true });
  res.json(rows);
});

router.get('/checkpoints/:checkpointId', async (req, res) => {
  const checkpointId = id(req.params.checkpointId, 'checkpointId');
  res.json(await withTransaction((c) => one(c, `SELECT ${columns},sc.payload FROM ${source} WHERE sc.id=$1`, [checkpointId], 'Checkpoint'), { readOnly: true }));
});

router.post('/cycles/:cycleId/checkpoints', async (req, res) => {
  const b = object(req.body); const cycleId = id(req.params.cycleId);
  const label = text(b.label, 'label', true, 200);
  const created = await transaction(async (c) => {
    await one(c, 'SELECT 1 FROM cycles WHERE id=$1 AND archived_at IS NULL FOR UPDATE', [cycleId], 'Cycle');
    const checkpointId = await takeCheckpoint(c, cycleId, { kind: 'manual', reason: 'manual', label, createdBy: req.auth?.uid });
    return one(c, `SELECT ${columns} FROM ${source} WHERE sc.id=$1`, [checkpointId], 'Checkpoint');
  });
  res.status(201).json(created);
});

const preview = ({ checkpointId, clubId, cycle, proposal, draft, dropped, warnings, changes, token }) => ({
  checkpointId, clubId, cycleId: cycle.id, cycleRevision: cycle.revision, cycleStatus: cycle.status,
  restored: { slots: proposal.after.slots.length, assignments: proposal.assignments.length },
  replacesDraft: !!draft, draftUpdatedAt: draft?.updatedAt ?? null, dropped, warnings, changes, token,
});

router.post('/checkpoints/:checkpointId/restore/preview', async (req, res) => {
  const checkpointId = id(req.params.checkpointId, 'checkpointId');
  const clubId = restoreClub(req.body);
  res.json(preview(await transaction((c) => restorePlan(c, checkpointId, { clubId }))));
});

// Loads the checkpoint into the cycle's working draft for review. The live schedule only
// changes when that draft is published, which checkpoints the live state first.
router.post('/checkpoints/:checkpointId/restore', async (req, res) => {
  const checkpointId = id(req.params.checkpointId, 'checkpointId');
  const b = object(req.body);
  if (b.acknowledge !== true || typeof b.token !== 'string' || !/^[a-f0-9]{64}$/.test(b.token)) {
    throw new HttpError(400, 'Review and confirm the restore preview first.');
  }
  const result = await transaction(async (c) => {
    const plan = await restorePlan(c, checkpointId, { clubId: restoreClub(b) });
    if (plan.token !== b.token) throw new HttpError(409, 'The schedule changed since the restore preview. Review a new preview.');
    const draftRevision = await applyRestore(c, plan, req.auth?.uid);
    return { cycleId: plan.cycle.id, draftRevision, baseRevision: plan.cycle.revision };
  });
  res.json(result);
});

module.exports = router;
