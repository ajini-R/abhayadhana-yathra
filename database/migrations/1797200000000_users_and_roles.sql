-- Up Migration
-- Step 1 of the roadmap: one account table for every person who can sign in.
--
-- Why rename instead of creating a new table?
--   "admins" already holds the founder's account, and other tables point to it
--   (media.uploaded_by, audit_logs.admin_id, ...). RENAME keeps every row AND every
--   foreign key, so nothing is lost and no data has to be copied.
--
-- Roles:  admin      = the founder, manages everything
--         volunteer  = signs in only after the admin approves them (pages come in Step 5)
--         (visitors have no account at all)

CREATE TYPE user_role      AS ENUM ('admin', 'volunteer');
CREATE TYPE account_status AS ENUM ('pending', 'approved', 'rejected');

ALTER TABLE admins RENAME TO users;
ALTER TABLE users RENAME CONSTRAINT admins_pkey        TO users_pkey;
ALTER TABLE users RENAME CONSTRAINT admins_email_key   TO users_email_key;
ALTER TABLE users RENAME CONSTRAINT admins_email_check TO users_email_check;
ALTER TRIGGER admins_updated_at ON users RENAME TO users_updated_at;

-- Existing accounts are the founder's, so they become approved admins.
ALTER TABLE users
  ADD COLUMN role   user_role      NOT NULL DEFAULT 'admin',
  ADD COLUMN status account_status NOT NULL DEFAULT 'approved';

-- New rows get the SAFEST values by default: a pending volunteer.
-- Creating an admin must say role = 'admin' on purpose (see scripts/createAdmin.ts).
ALTER TABLE users
  ALTER COLUMN role   SET DEFAULT 'volunteer',
  ALTER COLUMN status SET DEFAULT 'pending';

-- An admin can never be "pending" or "rejected" (enforced by the database, not only the API).
ALTER TABLE users ADD CONSTRAINT users_admin_is_approved CHECK (role <> 'admin' OR status = 'approved');

-- The admin's "waiting for approval" list will filter on these.
CREATE INDEX users_role_status_idx ON users (role, status);

-- Down Migration
-- Volunteer accounts cannot exist in the old design, so they are removed first;
-- otherwise they would silently turn into admins.
DELETE FROM users WHERE role <> 'admin';
DROP INDEX IF EXISTS users_role_status_idx;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_admin_is_approved;
ALTER TABLE users DROP COLUMN status, DROP COLUMN role;
ALTER TRIGGER users_updated_at ON users RENAME TO admins_updated_at;
ALTER TABLE users RENAME CONSTRAINT users_email_check TO admins_email_check;
ALTER TABLE users RENAME CONSTRAINT users_email_key   TO admins_email_key;
ALTER TABLE users RENAME CONSTRAINT users_pkey        TO admins_pkey;
ALTER TABLE users RENAME TO admins;
DROP TYPE IF EXISTS account_status;
DROP TYPE IF EXISTS user_role;
