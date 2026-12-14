-- Who has each kit that is out, and when it is due back. Recorded at pickup, so a loan keeps
-- its club and due date when the plan it came from is replaced, edited or archived. One row
-- per kit that is out; removed when the kit is returned. club_id and the dates are empty when
-- the active plan had no matching assignment.
CREATE TABLE kit_loans (
  kit_id text NOT NULL,
  library_service_id text NOT NULL DEFAULT NULLIF(current_setting('app.library_service_id', true), '')
    REFERENCES library_services(id) ON DELETE RESTRICT,
  club_id text,
  ready date,
  due date,
  -- Not a foreign key: saving a schedule rewrites its assignments, and the loan must outlive them.
  assignment_id text,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (kit_id),
  CHECK (ready <= due),
  FOREIGN KEY (kit_id, library_service_id) REFERENCES kits(id, library_service_id) ON DELETE CASCADE,
  FOREIGN KEY (club_id, library_service_id) REFERENCES clubs(id, library_service_id) ON DELETE RESTRICT
);

-- Kits already out: the latest published assignment that has started, which is how the loan was worked out before.
INSERT INTO kit_loans (kit_id, library_service_id, club_id, ready, due, assignment_id)
SELECT k.id, k.library_service_id, l.club_id, l.ready, l.due, l.id
FROM kits k LEFT JOIN LATERAL (
  SELECT a.id, a.club_id, a.ready, a.due FROM schedule_assignments a JOIN cycles cy ON cy.id = a.cycle_id
  WHERE a.kit_id = k.id AND a.library_service_id = k.library_service_id
    AND cy.status = 'published' AND cy.archived_at IS NULL AND a.ready <= CURRENT_DATE
  ORDER BY a.ready DESC, a.id LIMIT 1
) l ON true
WHERE k.status = 'out';

CREATE INDEX library_scope_kit_loans ON kit_loans (library_service_id);
ALTER TABLE kit_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE kit_loans FORCE ROW LEVEL SECURITY;
CREATE POLICY library_service_isolation ON kit_loans
  USING (library_service_id = NULLIF(current_setting('app.library_service_id', true), ''))
  WITH CHECK (library_service_id = NULLIF(current_setting('app.library_service_id', true), ''));

-- New tables are not readable by the deployed API's role unless it is granted access.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bookclub_api') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON kit_loans TO bookclub_api;
  END IF;
END $$;
