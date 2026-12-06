-- 0001: index captured photos and reserve columns for capture metadata.
-- The applied version is stored in SQLite's PRAGMA user_version.

CREATE TABLE photos (
  filename TEXT PRIMARY KEY NOT NULL,
  file_created_at TEXT,
  indexed_at TEXT NOT NULL,
  captured_at TEXT,
  camera_pose_json TEXT,
  camera_intrinsics_json TEXT
);
