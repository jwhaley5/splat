-- 0003: track the cloud processing state of each scan, separate from the local recording status.

ALTER TABLE scans ADD COLUMN remote_state TEXT NOT NULL DEFAULT 'not_uploaded'
  CHECK (remote_state IN ('not_uploaded', 'uploading', 'upload_failed', 'queued', 'processing', 'ready', 'failed'));
ALTER TABLE scans ADD COLUMN remote_stage TEXT;
ALTER TABLE scans ADD COLUMN remote_message TEXT;
