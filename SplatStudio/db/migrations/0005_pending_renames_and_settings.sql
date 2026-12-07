-- 0005: a rename that has not reached the cloud yet, so a refresh cannot undo it and it can be retried; and a small
-- key-value table, first used to remember which account the saved cloud list belongs to.

CREATE TABLE pending_renames (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
