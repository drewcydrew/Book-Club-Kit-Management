-- Point-in-time copies of one cycle's meetings and assignments, taken before every
-- destructive schedule change and on request, so a schedule can be rolled back.
-- There is deliberately no foreign key to cycles: a checkpoint must outlive the cycle
-- it copies, so the name is stored alongside the id.
CREATE TABLE schedule_checkpoints (
  id text PRIMARY KEY,
  library_service_id text NOT NULL DEFAULT NULLIF(current_setting('app.library_service_id', true), '')
    REFERENCES library_services(id) ON DELETE RESTRICT,
  cycle_id text NOT NULL,
  cycle_name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('auto', 'manual', 'publish', 'pre_restore')),
  reason text NOT NULL CHECK (reason ~ '^[a-z_]{1,60}$'),
  label text CHECK (label IS NULL OR length(trim(label)) BETWEEN 1 AND 200),
  created_by text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  cycle_status text NOT NULL,
  cycle_revision integer NOT NULL,
  content_hash text NOT NULL CHECK (content_hash ~ '^[a-f0-9]{64}$'),
  payload jsonb NOT NULL,
  summary jsonb NOT NULL
);

CREATE INDEX schedule_checkpoints_cycle ON schedule_checkpoints (library_service_id, cycle_id, created_at DESC);
CREATE INDEX library_scope_schedule_checkpoints ON schedule_checkpoints (library_service_id);
ALTER TABLE schedule_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_checkpoints FORCE ROW LEVEL SECURITY;
CREATE POLICY library_service_isolation ON schedule_checkpoints
  USING (library_service_id = NULLIF(current_setting('app.library_service_id', true), ''))
  WITH CHECK (library_service_id = NULLIF(current_setting('app.library_service_id', true), ''));
