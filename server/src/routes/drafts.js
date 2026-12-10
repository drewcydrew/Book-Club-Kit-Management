const express = require('express');
const { withTransaction } = require('../db');
const { HttpError, object, integer } = require('../http');
const { id, transaction, one } = require('./workflow-util');
const { parseProposal, applySchedule } = require('./schedules');
const router = express.Router();

// A working draft holds staff edits to one cycle's schedule. It lives beside the live
// schedule, which members keep seeing until the draft is published.
const draftColumns = `cycle_id AS "cycleId",base_revision AS "baseRevision",revision,payload,updated_by AS "updatedBy",updated_at AS "updatedAt"`;
const STALE_BASE = 'The live schedule changed after this draft was started. Review the draft against the current schedule, then save it again before publishing.';

async function lockedDraft(c, cycleId, revision) {
  const draft = (await c.query(`SELECT ${draftColumns} FROM cycle_working_drafts WHERE cycle_id=$1 FOR UPDATE`, [cycleId])).rows[0];
  if (!draft) throw new HttpError(409, 'This draft was discarded or published by someone else. Refresh the schedule.');
  if (draft.revision !== revision) throw new HttpError(409, 'Someone else saved a newer version of this draft. Load the latest draft before continuing.');
  return draft;
}

router.get('/cycles/:cycleId/draft', async (req, res) => {
  const cycleId = id(req.params.cycleId);
  res.json(await withTransaction(async (c) => {
    await one(c, 'SELECT 1 FROM cycles WHERE id=$1 AND archived_at IS NULL', [cycleId], 'Cycle');
    return (await c.query(`SELECT ${draftColumns} FROM cycle_working_drafts WHERE cycle_id=$1`, [cycleId])).rows[0] ?? null;
  }, { readOnly: true }));
});

// Creates (revision 0) or replaces the draft. Only the draft row changes.
router.put('/cycles/:cycleId/draft', async (req, res) => {
  const b = object(req.body); const cycleId = id(req.params.cycleId);
  const revision = integer(b.revision, 'revision', 0);
  const baseRevision = integer(b.baseRevision, 'baseRevision', 1);
  const payload = parseProposal(b, cycleId);
  const saved = await transaction(async (c) => {
    const cycle = await one(c, 'SELECT revision,status FROM cycles WHERE id=$1 AND archived_at IS NULL FOR SHARE', [cycleId], 'Cycle');
    if (!['collecting', 'drafted', 'published'].includes(cycle.status)) throw new HttpError(409, 'Start collecting preferences before editing this schedule.');
    if (baseRevision > cycle.revision) throw new HttpError(400, 'baseRevision is invalid.');
    if (revision === 0) {
      if ((await c.query('SELECT 1 FROM cycle_working_drafts WHERE cycle_id=$1', [cycleId])).rowCount) {
        throw new HttpError(409, 'Someone else already started a draft for this cycle. Load it before continuing.');
      }
      return (await c.query(`INSERT INTO cycle_working_drafts(cycle_id,base_revision,payload,updated_by) VALUES($1,$2,$3,$4) RETURNING ${draftColumns}`,
        [cycleId, baseRevision, JSON.stringify(payload), req.auth?.uid ?? null])).rows[0];
    }
    await lockedDraft(c, cycleId, revision);
    return (await c.query(`UPDATE cycle_working_drafts SET base_revision=$2,payload=$3,updated_by=$4,updated_at=clock_timestamp(),revision=revision+1
      WHERE cycle_id=$1 RETURNING ${draftColumns}`, [cycleId, baseRevision, JSON.stringify(payload), req.auth?.uid ?? null])).rows[0];
  });
  res.json(saved);
});

router.delete('/cycles/:cycleId/draft', async (req, res) => {
  const cycleId = id(req.params.cycleId);
  const revision = integer(Number(req.get('If-Match')), 'revision', 1);
  await transaction(async (c) => {
    await lockedDraft(c, cycleId, revision);
    await c.query('DELETE FROM cycle_working_drafts WHERE cycle_id=$1', [cycleId]);
  });
  res.status(204).end();
});

// Checks the draft exactly as publishing would, against the current live schedule.
async function publishDraft(req, res, validateOnly) {
  const b = object(req.body); const cycleId = id(req.params.cycleId);
  const revision = integer(b.revision, 'revision', 1);
  const result = await transaction(async (c) => {
    const draft = await lockedDraft(c, cycleId, revision);
    const cycle = await one(c, 'SELECT revision FROM cycles WHERE id=$1 AND archived_at IS NULL FOR UPDATE', [cycleId], 'Cycle');
    if (cycle.revision !== draft.baseRevision) throw new HttpError(409, STALE_BASE);
    const outcome = await applySchedule(c, cycleId, parseProposal(draft.payload, cycleId), {
      revision: draft.baseRevision, publish: true, validateOnly,
      validationToken: b.validationToken, acknowledge: b.acknowledge, createdBy: req.auth?.uid,
    });
    if (!validateOnly) await c.query('DELETE FROM cycle_working_drafts WHERE cycle_id=$1', [cycleId]);
    return outcome;
  });
  res.json(result);
}
router.post('/cycles/:cycleId/draft/validate', (req, res) => publishDraft(req, res, true));
router.post('/cycles/:cycleId/draft/publish', (req, res) => publishDraft(req, res, false));

module.exports = router;
