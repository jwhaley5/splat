-- 0007: whether a finished recording is still held on this phone, being sent, or has been sent. A held scan has no
-- cloud record; `remote_state` keeps mirroring the service. Existing scans keep their meaning: an upload that was in
-- flight is still being sent, a scan that completed and never uploaded is held, and everything else was sent.

ALTER TABLE scans ADD COLUMN send_state TEXT NOT NULL DEFAULT 'sent'
  CHECK (send_state IN ('held', 'sending', 'sent'));

UPDATE scans SET send_state = 'sending' WHERE remote_state IN ('uploading', 'upload_failed');
UPDATE scans SET send_state = 'held' WHERE status = 'complete' AND remote_state = 'not_uploaded';
