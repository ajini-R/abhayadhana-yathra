-- Up Migration
-- Abhayadhana Yathra: initial schema (PostgreSQL 16)
-- Translated text columns are JSONB like {"en": "...", "si": "...", "ta": "..."}.
-- English is required; the API falls back to English when a language is missing.

-- ---------- Types (a fixed list of allowed values) ----------
CREATE TYPE content_status   AS ENUM ('draft', 'published', 'archived');
CREATE TYPE project_category AS ENUM ('project', 'baw_baw_yathra', 'shelter', 'other');
CREATE TYPE plan_status      AS ENUM ('planned', 'ongoing', 'completed');
CREATE TYPE care_status      AS ENUM ('in_care', 'adopted', 'released');
CREATE TYPE media_kind       AS ENUM ('image', 'video_embed');
CREATE TYPE feedback_type    AS ENUM ('testimonial', 'suggestion', 'complaint');
CREATE TYPE feedback_status  AS ENUM ('pending', 'approved', 'rejected', 'resolved', 'archived');

-- ---------- Helper: keep updated_at fresh automatically ----------
CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------- Admin accounts ----------
CREATE TABLE admins (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Media (photos stored as files, videos as links) ----------
CREATE TABLE media (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind           media_kind NOT NULL,
  storage_key    TEXT,            -- base path of the stored image, e.g. uploads/2026/12/abc123
  mime_type      TEXT,
  width          INTEGER,
  height         INTEGER,
  size_bytes     BIGINT,
  video_provider TEXT CHECK (video_provider IN ('youtube', 'facebook')),
  video_id       TEXT,
  alt_text       JSONB NOT NULL DEFAULT '{}'::jsonb,
  caption        JSONB NOT NULL DEFAULT '{}'::jsonb,
  in_gallery     BOOLEAN NOT NULL DEFAULT FALSE,   -- show on the public Gallery page
  uploaded_by    BIGINT REFERENCES admins(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT media_kind_fields CHECK (
    (kind = 'image' AND storage_key IS NOT NULL AND mime_type IS NOT NULL
        AND alt_text <> '{}'::jsonb)
    OR
    (kind = 'video_embed' AND video_provider IS NOT NULL AND video_id IS NOT NULL)
  )
);

CREATE INDEX media_gallery_idx ON media (id DESC) WHERE in_gallery = TRUE;

-- ---------- Projects (also Baw Baw Yathra and shelter pages) ----------
CREATE TABLE projects (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug           TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category       project_category NOT NULL DEFAULT 'project',
  title          JSONB NOT NULL CHECK (title ? 'en'),
  summary        JSONB NOT NULL DEFAULT '{}'::jsonb,
  body           JSONB NOT NULL DEFAULT '{}'::jsonb,
  status         content_status NOT NULL DEFAULT 'draft',
  cover_media_id BIGINT REFERENCES media(id) ON DELETE SET NULL,
  is_featured    BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  published_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT projects_published_date CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX projects_status_idx ON projects (status, published_at DESC);

-- ---------- Future plans ----------
CREATE TABLE future_plans (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug           TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title          JSONB NOT NULL CHECK (title ? 'en'),
  description    JSONB NOT NULL DEFAULT '{}'::jsonb,
  plan_status    plan_status NOT NULL DEFAULT 'planned',
  target_date    DATE,
  status         content_status NOT NULL DEFAULT 'draft',
  cover_media_id BIGINT REFERENCES media(id) ON DELETE SET NULL,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  published_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT plans_published_date CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX plans_status_idx ON future_plans (status, sort_order);

-- ---------- News articles ----------
CREATE TABLE articles (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug           TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title          JSONB NOT NULL CHECK (title ? 'en'),
  excerpt        JSONB NOT NULL DEFAULT '{}'::jsonb,
  body           JSONB NOT NULL DEFAULT '{}'::jsonb,
  status         content_status NOT NULL DEFAULT 'draft',
  cover_media_id BIGINT REFERENCES media(id) ON DELETE SET NULL,
  published_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT articles_published_date CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX articles_status_idx ON articles (status, published_at DESC);

-- ---------- Shelter animals ----------
CREATE TABLE animals (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug           TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name           TEXT NOT NULL,
  species        TEXT NOT NULL,
  story          JSONB NOT NULL DEFAULT '{}'::jsonb,
  care_status    care_status NOT NULL DEFAULT 'in_care',
  status         content_status NOT NULL DEFAULT 'draft',
  cover_media_id BIGINT REFERENCES media(id) ON DELETE SET NULL,
  published_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT animals_published_date CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX animals_status_idx ON animals (status, published_at DESC);

-- ---------- Impact numbers shown on the Impact page ----------
CREATE TABLE impact_stats (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  label      JSONB NOT NULL CHECK (label ? 'en'),
  value      BIGINT NOT NULL CHECK (value >= 0),
  suffix     TEXT NOT NULL DEFAULT '',     -- for example "+"
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Attach media to a project / plan / article / animal ----------
CREATE TABLE entity_media (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('project', 'plan', 'article', 'animal')),
  entity_id   BIGINT NOT NULL,
  media_id    BIGINT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (entity_type, entity_id, media_id)
);
CREATE INDEX entity_media_lookup_idx ON entity_media (entity_type, entity_id, sort_order);

-- ---------- Feedback: testimonials, suggestions, complaints ----------
CREATE TABLE feedback (
  id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type                 feedback_type NOT NULL,
  -- PRIVATE columns: never returned by public queries
  name                 TEXT,
  email                TEXT,
  phone                TEXT,
  ip_hash              TEXT,
  admin_note           TEXT,
  -- content
  message              TEXT NOT NULL CHECK (char_length(message) BETWEEN 10 AND 2000),
  language             TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('si', 'en', 'ta')),
  wants_reply          BOOLEAN NOT NULL DEFAULT FALSE,
  -- what the PUBLIC may see (testimonials only)
  display_name         TEXT,
  display_relationship TEXT,
  publication_consent  BOOLEAN NOT NULL DEFAULT FALSE,
  relationship_consent BOOLEAN NOT NULL DEFAULT FALSE,
  -- moderation
  status               feedback_status NOT NULL DEFAULT 'pending',
  is_published         BOOLEAN NOT NULL DEFAULT FALSE,
  published_at         TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  moderated_at         TIMESTAMPTZ,
  moderated_by         BIGINT REFERENCES admins(id) ON DELETE SET NULL,

  -- The database itself enforces the privacy rules:
  CONSTRAINT feedback_publish_rules CHECK (
    is_published = FALSE OR
    (type = 'testimonial' AND status = 'approved' AND publication_consent = TRUE
       AND display_name IS NOT NULL AND published_at IS NOT NULL)
  ),
  CONSTRAINT feedback_reply_needs_email CHECK (wants_reply = FALSE OR email IS NOT NULL),
  CONSTRAINT feedback_consent_testimonial_only CHECK (
    type = 'testimonial' OR (publication_consent = FALSE AND relationship_consent = FALSE)
  )
);
CREATE INDEX feedback_inbox_idx ON feedback (status, created_at DESC);
CREATE INDEX feedback_public_idx ON feedback (published_at DESC)
  WHERE is_published = TRUE AND type = 'testimonial';

-- ---------- Site settings (contact buttons, about text, ...) ----------
CREATE TABLE site_settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by BIGINT REFERENCES admins(id) ON DELETE SET NULL
);

-- ---------- Audit trail: who changed what, and when ----------
CREATE TABLE audit_logs (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id    BIGINT REFERENCES admins(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   TEXT,
  meta        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_recent_idx ON audit_logs (created_at DESC);

-- ---------- updated_at triggers ----------
CREATE TRIGGER admins_updated_at        BEFORE UPDATE ON admins        FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER projects_updated_at      BEFORE UPDATE ON projects      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER future_plans_updated_at  BEFORE UPDATE ON future_plans  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER articles_updated_at      BEFORE UPDATE ON articles      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER animals_updated_at       BEFORE UPDATE ON animals       FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER site_settings_updated_at BEFORE UPDATE ON site_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Down Migration
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS site_settings;
DROP TABLE IF EXISTS feedback;
DROP TABLE IF EXISTS entity_media;
DROP TABLE IF EXISTS impact_stats;
DROP TABLE IF EXISTS animals;
DROP TABLE IF EXISTS articles;
DROP TABLE IF EXISTS future_plans;
DROP TABLE IF EXISTS projects;
DROP TABLE IF EXISTS media;
DROP TABLE IF EXISTS admins;
DROP FUNCTION IF EXISTS set_updated_at();
DROP TYPE IF EXISTS feedback_status;
DROP TYPE IF EXISTS feedback_type;
DROP TYPE IF EXISTS media_kind;
DROP TYPE IF EXISTS care_status;
DROP TYPE IF EXISTS plan_status;
DROP TYPE IF EXISTS project_category;
DROP TYPE IF EXISTS content_status;
