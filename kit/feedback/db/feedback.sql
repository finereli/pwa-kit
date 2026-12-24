-- pwa-kit: feedback/db/feedback.sql v2
-- Which account sent which public issue. Never shown in the issue. Delete an account's rows with the account.
CREATE TABLE IF NOT EXISTS feedback_reports (
  issue      INTEGER PRIMARY KEY, -- the GitHub issue's number
  account    TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_reports_account ON feedback_reports(account, created_at);
