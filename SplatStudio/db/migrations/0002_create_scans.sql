-- 0002: record scan recordings and their state transitions.

CREATE TABLE scans (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('recording', 'finalizing', 'complete', 'interrupted', 'failed')),
  relative_path TEXT NOT NULL UNIQUE,
  duration_seconds REAL,
  error TEXT
);
