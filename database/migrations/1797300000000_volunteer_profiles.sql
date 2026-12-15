-- Up Migration
-- Step 5 of the roadmap: volunteer applications and organisation positions.
--
-- The sign-in details (name, email, password, role, status) stay in "users".
-- Everything else about a volunteer lives here, one row per volunteer (a 1-to-1 relationship).
-- PRIVATE: phone, city and the answers are for the admin only. No public route reads this table.

CREATE TYPE org_position AS ENUM ('member', 'committee_member', 'secretary', 'treasurer', 'chairman');

CREATE TABLE volunteer_profiles (
  user_id      BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,  -- delete the account → the profile goes too
  phone        TEXT NOT NULL CHECK (char_length(phone) BETWEEN 7 AND 30),
  city         TEXT NOT NULL CHECK (char_length(city) BETWEEN 2 AND 80),
  skills       TEXT NOT NULL DEFAULT '' CHECK (char_length(skills) <= 500),
  availability TEXT NOT NULL DEFAULT '' CHECK (char_length(availability) <= 300),
  motivation   TEXT NOT NULL CHECK (char_length(motivation) BETWEEN 10 AND 1000),  -- "why I want to help"
  language     TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('si', 'en', 'ta')),  -- language they wrote in
  org_position org_position NOT NULL DEFAULT 'member',
  reviewed_at  TIMESTAMPTZ,
  reviewed_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Only ONE Chairman, ONE Secretary and ONE Treasurer at a time.
-- A "partial" unique index: the rule applies only to rows matching the WHERE,
-- so any number of people can still be members or committee members.
CREATE UNIQUE INDEX volunteer_one_holder_per_office
  ON volunteer_profiles (org_position)
  WHERE org_position IN ('chairman', 'secretary', 'treasurer');

CREATE TRIGGER volunteer_profiles_updated_at BEFORE UPDATE ON volunteer_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Down Migration
DROP TABLE IF EXISTS volunteer_profiles;
DROP TYPE IF EXISTS org_position;
