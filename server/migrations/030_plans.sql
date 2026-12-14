-- Cycles become plans. Staff keep as many plans as they like, with any dates; at most one per
-- library is active (members' schedules and circulation) and at most one is open for voting
-- (members' preferences). The table keeps its name.
ALTER TABLE cycles
  ADD COLUMN is_active boolean NOT NULL DEFAULT false,
  ADD COLUMN voting_open boolean NOT NULL DEFAULT false,
  ADD COLUMN first_activated_at timestamptz,
  ALTER COLUMN deadline DROP NOT NULL;

-- Every published cycle has been shown to members.
UPDATE cycles SET first_activated_at = clock_timestamp() WHERE status = 'published';

-- Active: the published cycle covering today, then the nearest upcoming, then the most recent.
UPDATE cycles SET is_active = true WHERE id IN (
  SELECT DISTINCT ON (library_service_id) id FROM cycles
  WHERE status = 'published' AND archived_at IS NULL
  ORDER BY library_service_id,
    CASE WHEN starts_on <= CURRENT_DATE AND ends_on >= CURRENT_DATE THEN 0 WHEN starts_on > CURRENT_DATE THEN 1 ELSE 2 END,
    CASE WHEN starts_on > CURRENT_DATE THEN starts_on END,
    CASE WHEN starts_on <= CURRENT_DATE AND ends_on >= CURRENT_DATE THEN starts_on ELSE ends_on END DESC,
    id);

-- Open for voting: the collecting cycle that closes soonest, ignoring deadlines that have passed.
UPDATE cycles SET voting_open = true WHERE id IN (
  SELECT DISTINCT ON (library_service_id) id FROM cycles
  WHERE status = 'collecting' AND archived_at IS NULL AND deadline >= CURRENT_DATE
  ORDER BY library_service_id, deadline, id);

CREATE UNIQUE INDEX one_active_plan ON cycles (library_service_id) WHERE is_active;
CREATE UNIQUE INDEX one_voting_plan ON cycles (library_service_id) WHERE voting_open;
ALTER TABLE cycles
  ADD CONSTRAINT cycles_voting_deadline_check CHECK (NOT voting_open OR deadline IS NOT NULL),
  ADD CONSTRAINT cycles_archived_check CHECK (archived_at IS NULL OR NOT (is_active OR voting_open));

-- status is kept for one release. It now follows the two flags and is never set directly.
CREATE FUNCTION derive_plan_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.status := CASE WHEN NEW.is_active THEN 'published' WHEN NEW.voting_open THEN 'collecting' ELSE 'drafted' END;
  IF NEW.is_active AND NEW.first_activated_at IS NULL THEN NEW.first_activated_at := clock_timestamp(); END IF;
  RETURN NEW;
END;
$$;
UPDATE cycles SET status = CASE WHEN is_active THEN 'published' WHEN voting_open THEN 'collecting' ELSE 'drafted' END;
CREATE TRIGGER cycles_derive_status BEFORE INSERT OR UPDATE ON cycles FOR EACH ROW EXECUTE FUNCTION derive_plan_status();
