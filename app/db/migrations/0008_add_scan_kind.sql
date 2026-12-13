-- 0008: what a scan holds. A splat scan has a walked video (and, with a floor plan, a room). A room scan is only the room
-- RoomPlan mapped in a room-only pass: no video, no splat, nothing to send yet. Existing scans are splat scans.

ALTER TABLE scans ADD COLUMN kind TEXT NOT NULL DEFAULT 'splat' CHECK (kind IN ('splat', 'room'));
