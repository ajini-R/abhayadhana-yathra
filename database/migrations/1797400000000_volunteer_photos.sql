-- Up Migration
-- Volunteer photos (taken at registration) and the volunteer's permission to show them.
--
-- The photo FILE is stored in a PRIVATE folder that the web server never serves directly.
-- The admin and the volunteer see it through routes that check who is asking.
-- It may appear on public pages ONLY when photo_public_consent is TRUE (used from Step 6).

ALTER TABLE volunteer_profiles
  ADD COLUMN photo_key            TEXT,                            -- file name inside the private folder
  ADD COLUMN photo_public_consent BOOLEAN NOT NULL DEFAULT FALSE,  -- "you may show my photo and name"
  ADD COLUMN photo_consent_at     TIMESTAMPTZ;                     -- when they last said yes (proof of consent)

-- Consent to show a photo makes no sense without a photo.
ALTER TABLE volunteer_profiles ADD CONSTRAINT volunteer_consent_needs_photo
  CHECK (photo_public_consent = FALSE OR photo_key IS NOT NULL);

-- Down Migration
ALTER TABLE volunteer_profiles DROP CONSTRAINT IF EXISTS volunteer_consent_needs_photo;
ALTER TABLE volunteer_profiles DROP COLUMN photo_consent_at, DROP COLUMN photo_public_consent, DROP COLUMN photo_key;
