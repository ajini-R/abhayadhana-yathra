-- Up Migration
-- Step 7 of the roadmap: WHO wrote a feedback message, and which project it is about.
--   type        = WHAT it is   (story / suggestion / concern)   -- already existed
--   author_type = WHO wrote it (visitor / beneficiary / volunteer / donor)   -- new
-- Existing messages become "visitor", which is what they were treated as before.

CREATE TYPE feedback_author AS ENUM ('visitor', 'beneficiary', 'volunteer', 'donor');

ALTER TABLE feedback
  ADD COLUMN author_type feedback_author NOT NULL DEFAULT 'visitor',
  -- Optional: the project the message is about. If the project is deleted, the message stays.
  ADD COLUMN project_id BIGINT REFERENCES projects(id) ON DELETE SET NULL;

-- Extra privacy for people the charity helped: their public display name may NEVER be their real name.
-- (For example "A mother from Anuradhapura" instead of "Kumari Silva".)
ALTER TABLE feedback ADD CONSTRAINT feedback_beneficiary_not_real_name CHECK (
  author_type <> 'beneficiary' OR display_name IS NULL OR name IS NULL
  OR lower(btrim(display_name)) <> lower(btrim(name))
);

-- Fast public lists: stories by author type, and stories for one project.
CREATE INDEX feedback_public_author_idx ON feedback (author_type, published_at DESC)
  WHERE is_published = TRUE AND type = 'testimonial';
CREATE INDEX feedback_project_idx ON feedback (project_id, published_at DESC)
  WHERE is_published = TRUE AND type = 'testimonial';

-- Down Migration
DROP INDEX IF EXISTS feedback_project_idx;
DROP INDEX IF EXISTS feedback_public_author_idx;
ALTER TABLE feedback DROP CONSTRAINT IF EXISTS feedback_beneficiary_not_real_name;
ALTER TABLE feedback DROP COLUMN IF EXISTS project_id, DROP COLUMN IF EXISTS author_type;
DROP TYPE IF EXISTS feedback_author;
