-- Up Migration
-- Step 10 of the roadmap: notifications (saved, and also sent live with Socket.IO).
--
-- Each row is ONE message for ONE person. The text is NOT stored: only the kind of message
-- (type) and its details (data). The browser builds the sentence in the reader's language,
-- so a volunteer who uses Sinhala sees Sinhala, even for messages created earlier.

CREATE TABLE notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- deleting an account deletes its messages
  type       TEXT NOT NULL CHECK (type IN (
               -- for the admin
               'volunteer.applied', 'feedback.received', 'project.join_requested', 'finance.treasurer_record',
               -- for a volunteer
               'volunteer.approved', 'volunteer.position', 'project.join_decided', 'project.role_changed', 'project.update')),
  data       JSONB NOT NULL DEFAULT '{}'::jsonb,   -- details, for example {"name": "Nimal"}
  link       TEXT CHECK (link IS NULL OR link ~ '^/[A-Za-z0-9/_?=&.-]*$'), -- only links inside our own site
  read_at    TIMESTAMPTZ,                          -- NULL = not read yet
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- "My latest messages" and "how many unread" must be fast.
CREATE INDEX notifications_user_idx   ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

-- Down Migration
DROP TABLE IF EXISTS notifications;
