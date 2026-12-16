-- Who may open each library. These tables are read before a library has been chosen, so they have
-- no row-level security; src/access.js is the only code that queries them.

-- Firebase accounts that manage a library.
CREATE TABLE library_access (
  uid text NOT NULL,
  library_service_id text NOT NULL REFERENCES library_services(id) ON DELETE CASCADE,
  email text,
  granted_by text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (uid, library_service_id)
);
CREATE INDEX library_access_service ON library_access (library_service_id);

-- A club code lets people join one club as members, until it is reset. A staff code links one
-- account to the library, once. Only club codes are kept readable, because staff share them again.
CREATE TABLE access_codes (
  code_hash text PRIMARY KEY CHECK (code_hash ~ '^[a-f0-9]{64}$'),
  code text,
  kind text NOT NULL CHECK (kind IN ('club', 'staff')),
  library_service_id text NOT NULL REFERENCES library_services(id) ON DELETE CASCADE,
  club_id text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz,
  used_at timestamptz,
  used_by text,
  CHECK ((kind = 'club') = (club_id IS NOT NULL)),
  CHECK ((kind = 'club') = (code IS NOT NULL)),
  CHECK (kind = 'club' OR expires_at IS NOT NULL),
  FOREIGN KEY (club_id, library_service_id) REFERENCES clubs(id, library_service_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX one_code_per_club ON access_codes (club_id) WHERE kind = 'club';
CREATE INDEX access_codes_service ON access_codes (library_service_id);

-- A device signed in as a member. Resetting the code it joined with signs it out.
CREATE TABLE member_sessions (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  library_service_id text NOT NULL REFERENCES library_services(id) ON DELETE CASCADE,
  person_id text NOT NULL,
  code_hash text NOT NULL REFERENCES access_codes(code_hash) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (person_id, library_service_id) REFERENCES people(id, library_service_id) ON DELETE CASCADE
);
CREATE INDEX member_sessions_person ON member_sessions (person_id);
CREATE INDEX member_sessions_code ON member_sessions (code_hash);

-- New tables are not readable by the deployed API's role unless it is granted access.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bookclub_api') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON library_access, access_codes, member_sessions TO bookclub_api;
  END IF;
END $$;
