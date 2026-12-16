-- Up Migration
-- Step 9 of the roadmap: the finance dashboard (admin and Treasurer only, never public).
--
-- The golden rule: we store only the RAW records (money in, money out, plans).
-- Every total, balance and percentage is CALCULATED from them, so it can never go out of date.

-- The payment methods from Step 8 are used for expenses too, so the type gets a general name.
ALTER TYPE donation_method RENAME TO payment_method;

-- ---------- 1. Expense categories (the admin can add, rename and hide them) ----------
CREATE TABLE expense_categories (
  id         BIGSERIAL PRIMARY KEY,
  name       TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,   -- hidden categories keep their old expenses
  sort_order SMALLINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- "Food" and "food " would be the same category, so names are unique ignoring case and spaces.
CREATE UNIQUE INDEX expense_categories_name_unique ON expense_categories (lower(btrim(name)));
INSERT INTO expense_categories (name, sort_order) VALUES
  ('Food', 1), ('Vet / Medicine', 2), ('Transport', 3), ('Shelter', 4), ('Equipment', 5), ('Other', 6);

-- ---------- 2. Expenses (money out) ----------
CREATE TABLE expenses (
  id          BIGSERIAL PRIMARY KEY,
  amount      NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  spent_on    DATE NOT NULL,
  -- RESTRICT: a category that has expenses cannot be deleted (only hidden), so history stays complete.
  category_id BIGINT NOT NULL REFERENCES expense_categories(id) ON DELETE RESTRICT,
  project_id  BIGINT REFERENCES projects(id) ON DELETE SET NULL,          -- NULL = general fund
  description TEXT NOT NULL CHECK (char_length(btrim(description)) BETWEEN 2 AND 300), -- what it was for
  paid_to     TEXT NOT NULL DEFAULT '' CHECK (char_length(paid_to) <= 120), -- shop or person
  method      payment_method NOT NULL DEFAULT 'cash',
  receipt_key TEXT,                                                       -- photo in the PRIVATE folder
  recorded_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ,                                                -- soft delete
  deleted_by  BIGINT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX expenses_date_idx     ON expenses (spent_on)    WHERE deleted_at IS NULL;
CREATE INDEX expenses_project_idx  ON expenses (project_id)  WHERE deleted_at IS NULL;
CREATE INDEX expenses_category_idx ON expenses (category_id) WHERE deleted_at IS NULL;
CREATE TRIGGER expenses_updated_at BEFORE UPDATE ON expenses FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- 3. Other money in (not a donation) ----------
--   opening_balance = money already in hand on the day you start using this system
--   other           = event sales, refunds, interest...
CREATE TYPE income_kind AS ENUM ('opening_balance', 'other');

CREATE TABLE other_income (
  id          BIGSERIAL PRIMARY KEY,
  kind        income_kind NOT NULL DEFAULT 'other',
  amount      NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  received_on DATE NOT NULL,
  source      TEXT NOT NULL CHECK (char_length(btrim(source)) BETWEEN 2 AND 200), -- where it came from
  project_id  BIGINT REFERENCES projects(id) ON DELETE SET NULL,
  method      payment_method NOT NULL DEFAULT 'cash',
  note        TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  recorded_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ,
  deleted_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  -- The opening balance belongs to the whole organisation, not to one project.
  CONSTRAINT opening_balance_is_general CHECK (kind <> 'opening_balance' OR project_id IS NULL)
);
-- Only ONE opening balance can be active at a time.
CREATE UNIQUE INDEX one_opening_balance ON other_income (kind) WHERE kind = 'opening_balance' AND deleted_at IS NULL;
CREATE INDEX other_income_date_idx    ON other_income (received_on) WHERE deleted_at IS NULL;
CREATE INDEX other_income_project_idx ON other_income (project_id)  WHERE deleted_at IS NULL;
CREATE TRIGGER other_income_updated_at BEFORE UPDATE ON other_income FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------- 4. Project goals and budgets (the plan) ----------
ALTER TABLE projects ADD COLUMN fundraising_goal NUMERIC(12,2) CHECK (fundraising_goal > 0);

-- How much a project plans to spend in each category. One row per (project, category).
CREATE TABLE project_budget_items (
  project_id     BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  category_id    BIGINT NOT NULL REFERENCES expense_categories(id) ON DELETE RESTRICT,
  planned_amount NUMERIC(12,2) NOT NULL CHECK (planned_amount > 0),
  PRIMARY KEY (project_id, category_id)
);

-- ---------- 5. A VIEW: a saved query that calculates each project's numbers ----------
-- A view stores no data. Every time you SELECT from it, PostgreSQL runs the query again,
-- so the numbers are always up to date. Deleted (hidden) records are never counted.
CREATE VIEW project_finance_summary AS
SELECT p.id AS project_id,
       p.fundraising_goal AS goal,
       COALESCE((SELECT SUM(d.amount) FROM donations d    WHERE d.project_id = p.id AND d.deleted_at IS NULL), 0)
     + COALESCE((SELECT SUM(o.amount) FROM other_income o WHERE o.project_id = p.id AND o.deleted_at IS NULL), 0) AS raised,
       COALESCE((SELECT SUM(e.amount) FROM expenses e     WHERE e.project_id = p.id AND e.deleted_at IS NULL), 0) AS spent,
       COALESCE((SELECT SUM(b.planned_amount) FROM project_budget_items b WHERE b.project_id = p.id), 0) AS budget_total
  FROM projects p;

-- Down Migration
DROP VIEW IF EXISTS project_finance_summary;
DROP TABLE IF EXISTS project_budget_items;
ALTER TABLE projects DROP COLUMN IF EXISTS fundraising_goal;
DROP TABLE IF EXISTS other_income;
DROP TYPE IF EXISTS income_kind;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS expense_categories;
ALTER TYPE payment_method RENAME TO donation_method;
