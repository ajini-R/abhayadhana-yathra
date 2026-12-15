-- Up Migration
-- Step 6 of the roadmap: project progress, volunteers joining projects, and project updates.
-- Only ADDS columns and tables, so every existing project, photo and news post is kept.

-- ---------- 1. Project progress ----------
-- Re-uses the existing plan_status type: planned / ongoing / completed.
-- Existing projects start as "ongoing"; the admin can change each one.
ALTER TABLE projects
  ADD COLUMN progress_status   plan_status NOT NULL DEFAULT 'ongoing',
  ADD COLUMN start_date        DATE,
  ADD COLUMN end_date          DATE,
  ADD COLUMN progress_percent  SMALLINT CHECK (progress_percent BETWEEN 0 AND 100),
  ADD COLUMN volunteers_needed SMALLINT CHECK (volunteers_needed BETWEEN 0 AND 1000),
  ADD CONSTRAINT projects_dates_in_order CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date);
CREATE INDEX projects_progress_idx ON projects (progress_status) WHERE status = 'published';

-- ---------- 2. Volunteers in projects (a many-to-many "junction" table) ----------
-- One volunteer can join many projects, and one project has many volunteers.
-- The pair (project_id, user_id) is the primary key, so nobody can join the same project twice.
CREATE TYPE project_role      AS ENUM ('member', 'coordinator', 'secretary', 'treasurer');
CREATE TYPE membership_status AS ENUM ('requested', 'approved', 'rejected');

CREATE TABLE project_members (
  project_id   BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id      BIGINT NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  project_role project_role      NOT NULL DEFAULT 'member',
  status       membership_status NOT NULL DEFAULT 'requested',
  message      TEXT NOT NULL DEFAULT '' CHECK (char_length(message) <= 500),  -- "how I can help", private
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at   TIMESTAMPTZ,
  decided_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX project_members_user_idx    ON project_members (user_id);
CREATE INDEX project_members_waiting_idx ON project_members (requested_at) WHERE status = 'requested';

-- Per project, only ONE approved Coordinator, Secretary and Treasurer (any number of members).
CREATE UNIQUE INDEX project_one_holder_per_role
  ON project_members (project_id, project_role)
  WHERE status = 'approved' AND project_role IN ('coordinator', 'secretary', 'treasurer');

-- ---------- 3. Project updates = news posts linked to a project ----------
-- If a project is deleted, its news posts stay (they just stop pointing to it).
ALTER TABLE articles ADD COLUMN project_id BIGINT REFERENCES projects(id) ON DELETE SET NULL;
CREATE INDEX articles_project_idx ON articles (project_id, published_at DESC) WHERE status = 'published';

-- Down Migration
DROP INDEX IF EXISTS articles_project_idx;
ALTER TABLE articles DROP COLUMN IF EXISTS project_id;
DROP TABLE IF EXISTS project_members;
DROP TYPE IF EXISTS membership_status;
DROP TYPE IF EXISTS project_role;
DROP INDEX IF EXISTS projects_progress_idx;
ALTER TABLE projects
  DROP CONSTRAINT IF EXISTS projects_dates_in_order,
  DROP COLUMN volunteers_needed, DROP COLUMN progress_percent,
  DROP COLUMN end_date, DROP COLUMN start_date, DROP COLUMN progress_status;
