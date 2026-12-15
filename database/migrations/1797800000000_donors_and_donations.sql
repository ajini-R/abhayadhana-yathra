-- Up Migration
-- Step 8 of the roadmap: donors and the donations they made OUTSIDE the website.
-- The website still takes no payments (AGENTS.md rule 1). The admin only RECORDS what happened.
--
-- Privacy by default: a donor is private until they say yes.
-- Each kind of consent is separate, because a person may be happy to show their name but not their photo or amount.

-- ---------- 1. Donors ----------
CREATE TABLE donors (
  id             BIGSERIAL PRIMARY KEY,
  name           TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),  -- real name, private
  public_name    TEXT CHECK (public_name IS NULL OR char_length(btrim(public_name)) BETWEEN 2 AND 120),
                                                    -- how they want to be shown ("The Perera family"); empty = their name
  phone          TEXT CHECK (phone IS NULL OR char_length(phone) <= 30),             -- private, never public
  email          TEXT CHECK (email IS NULL OR char_length(email) <= 200),            -- private, never public
  city           TEXT CHECK (city  IS NULL OR char_length(city)  <= 80),             -- private
  note           TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),         -- admin's private note
  public_message TEXT NOT NULL DEFAULT '' CHECK (char_length(public_message) <= 500),-- "why I give", public only with consent
  photo_key      TEXT,                                -- file in the PRIVATE upload folder

  -- Consent. Every switch starts OFF.
  is_public      BOOLEAN NOT NULL DEFAULT FALSE,      -- show me on the Donors page at all
  show_amount    BOOLEAN NOT NULL DEFAULT FALSE,      -- also show how much I gave
  show_photo     BOOLEAN NOT NULL DEFAULT FALSE,      -- also show my photo
  consent_at     TIMESTAMPTZ,                          -- when the admin recorded the donor's "yes" (proof)

  created_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Showing the amount or photo only makes sense when the donor is shown at all.
  CONSTRAINT donors_amount_needs_public CHECK (show_amount = FALSE OR is_public = TRUE),
  CONSTRAINT donors_photo_needs_public  CHECK (show_photo  = FALSE OR is_public = TRUE),
  CONSTRAINT donors_photo_needs_file    CHECK (show_photo  = FALSE OR photo_key IS NOT NULL),
  -- Being public needs a recorded consent date.
  CONSTRAINT donors_public_needs_consent CHECK (is_public = FALSE OR consent_at IS NOT NULL)
);
CREATE INDEX donors_public_idx ON donors (id) WHERE is_public = TRUE;
CREATE TRIGGER donors_updated_at BEFORE UPDATE ON donors FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- 2. Donations ----------
CREATE TYPE donation_method AS ENUM ('bank_transfer', 'cash', 'online_transfer', 'other');

CREATE TABLE donations (
  id          BIGSERIAL PRIMARY KEY,
  -- NULL donor = anonymous. If a donor asks to be deleted, their donations stay (so the totals stay true)
  -- but become anonymous.
  donor_id    BIGINT REFERENCES donors(id)   ON DELETE SET NULL,
  -- NULL project = the general fund.
  project_id  BIGINT REFERENCES projects(id) ON DELETE SET NULL,
  -- NUMERIC, never FLOAT, for money: 0.1 + 0.2 must be exactly 0.3. Rupees, 2 decimal places.
  amount      NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  donated_on  DATE NOT NULL,
  method      donation_method NOT NULL DEFAULT 'bank_transfer',
  note        TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),   -- private
  recorded_by BIGINT REFERENCES users(id) ON DELETE SET NULL,              -- who typed it in
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Soft delete: money records are never really removed, only hidden, so a mistake can be traced.
  deleted_at  TIMESTAMPTZ,
  deleted_by  BIGINT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX donations_donor_idx   ON donations (donor_id)   WHERE deleted_at IS NULL;
CREATE INDEX donations_project_idx ON donations (project_id) WHERE deleted_at IS NULL;
CREATE INDEX donations_date_idx    ON donations (donated_on) WHERE deleted_at IS NULL;
CREATE TRIGGER donations_updated_at BEFORE UPDATE ON donations FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Down Migration
DROP TABLE IF EXISTS donations;
DROP TYPE  IF EXISTS donation_method;
DROP TABLE IF EXISTS donors;
