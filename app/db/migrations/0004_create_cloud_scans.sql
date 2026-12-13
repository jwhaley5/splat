-- 0004: the last list of scans fetched from the cloud, so the library still shows scans recorded on other
-- devices when the service cannot be reached. Replaced as a whole on every refresh.

CREATE TABLE cloud_scans (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  duration_seconds REAL,
  state TEXT NOT NULL,
  stage TEXT,
  updated_at TEXT,
  dimensions TEXT,
  fetched_at TEXT NOT NULL
);
