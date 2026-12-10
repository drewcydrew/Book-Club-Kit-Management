-- Archiving replaces deleting for clubs and cycles. An archived club or cycle is hidden from
-- lists, member views and schedule generation, but its rows stay so it can be restored.
-- Permanent deletion is a separate step, allowed only once something is archived.
ALTER TABLE clubs ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by text;
ALTER TABLE cycles ADD COLUMN archived_at timestamptz, ADD COLUMN archived_by text;

-- The club whose archiving (or deletion) caused an automatic checkpoint, so restoring the
-- club can find the checkpoint that holds its meetings.
ALTER TABLE schedule_checkpoints ADD COLUMN club_id text;
CREATE INDEX schedule_checkpoints_club ON schedule_checkpoints (club_id, created_at DESC) WHERE club_id IS NOT NULL;
