-- 0006: the signed link to each cloud scan's thumbnail from the last list, so the scan list can show a picture of
-- the splat. The link expires after an hour and is replaced on every refresh; null when the scan has no preview.

ALTER TABLE cloud_scans ADD COLUMN thumb_url TEXT;
