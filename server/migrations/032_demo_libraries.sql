-- Each account's own demo library. The row outlives the library, so a demo someone deleted is
-- not made for them again unless they ask. Read before a library is chosen, so no row-level security.
CREATE TABLE demo_libraries (
  uid text PRIMARY KEY,
  library_service_id text UNIQUE REFERENCES library_services(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- New tables are not readable by the deployed API's role unless it is granted access.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bookclub_api') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON demo_libraries TO bookclub_api;
  END IF;
END $$;

-- Circulation history can still never be edited. It can be deleted only by a transaction that names
-- the library it is deleting from, when a title or a whole library is removed. Disabling the trigger
-- instead would need the API to own the table, and would lock it for every library.
CREATE OR REPLACE FUNCTION reject_circulation_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.library_service_id = current_setting('app.deleting_events_of', true) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Circulation events are append-only' USING ERRCODE = '55000';
END;
$$;
