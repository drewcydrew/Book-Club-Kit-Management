-- Staff edits to a cycle's schedule, held apart from the live (member-visible) schedule
-- until they are published. payload has the shape the schedule endpoint accepts:
-- { assignments, newSlots, removedSlotIds, datedSlots, unlockIds }, relative to the live
-- schedule at base_revision. Saving a draft never changes the live tables or the cycle's
-- revision, so autosaves don't conflict with other work.
CREATE TABLE cycle_working_drafts (
  cycle_id text NOT NULL,
  library_service_id text NOT NULL DEFAULT NULLIF(current_setting('app.library_service_id', true), '')
    REFERENCES library_services(id) ON DELETE RESTRICT,
  base_revision integer NOT NULL CHECK (base_revision > 0),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  payload jsonb NOT NULL,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (cycle_id),
  FOREIGN KEY (cycle_id, library_service_id) REFERENCES cycles(id, library_service_id) ON DELETE CASCADE
);

CREATE INDEX library_scope_cycle_working_drafts ON cycle_working_drafts (library_service_id);
ALTER TABLE cycle_working_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cycle_working_drafts FORCE ROW LEVEL SECURITY;
CREATE POLICY library_service_isolation ON cycle_working_drafts
  USING (library_service_id = NULLIF(current_setting('app.library_service_id', true), ''))
  WITH CHECK (library_service_id = NULLIF(current_setting('app.library_service_id', true), ''));
