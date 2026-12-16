const { records } = require('./records');
const { object, text, integer, HttpError } = require('../http');
const { clubRule } = require('./club-rule');
const { clubColumns } = require('./shared-selects');
const { previewClubDeletion, deleteClub } = require('./club-deletion');
const { list, unique, expected, transaction, one, stale } = require('./workflow-util');

const router = records({
  table: 'clubs',
  columns: ['name', 'branch', 'size', 'cadence', 'meeting_weekday', 'meeting_occurrence', 'pickup_offset_days', 'skip_months', 'pickup', 'address'],
  select: clubColumns,
  remove: deleteClub,
  listWhere: 'archived_at IS NULL',
  validate(value) {
    const b = object(value);
    const pickup = text(b.pickup, 'pickup', true, 20);
    if (!['pickup', 'delivery'].includes(pickup)) throw new HttpError(400, 'pickup is invalid.');
    return [text(b.name, 'name', true, 200), text(b.branch, 'branch', true, 200), integer(b.size, 'size', 1),
      ...clubRule(b), pickup, text(b.address, 'address', pickup === 'delivery')];
  },
});
router.post('/:id/deletion-preview', previewClubDeletion);
// Rule-only updates for many clubs. All rows apply in one transaction, so any stale revision or invalid row changes nothing.
router.post('/import', async (req, res) => {
  const updates = list(object(req.body).rows, 'rows', 500).map((row) => {
    const b = object(row);
    return { id: text(b.id, 'id', true, 100), revision: expected(b.revision), rule: clubRule(b) };
  });
  unique(updates.map((update) => update.id), 'Club ids');
  const clubs = await transaction(async (c) => {
    const updated = [];
    for (const update of updates) {
      const club = await one(c, 'SELECT id,revision FROM clubs WHERE id=$1 FOR UPDATE', [update.id], 'Club');
      stale(club.revision, update.revision);
      const result = await c.query(
        `UPDATE clubs SET cadence=$2,meeting_weekday=$3,meeting_occurrence=$4,pickup_offset_days=$5,skip_months=$6,revision=revision+1 WHERE id=$1 RETURNING ${clubColumns}`,
        [update.id, ...update.rule],
      );
      updated.push(result.rows[0]);
    }
    return updated;
  });
  res.json(clubs);
});
module.exports = router;
