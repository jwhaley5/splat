# Proposal

## Status

PLANNED (owner, 2026-12-07). Change 2 of the three the owner sequenced in `web-scan-detail`. Nothing is built.

## Why

The owner wants to touch up a splat outside the app (for example crop out part of the room, or remove something private) and upload the revised version, and to attach other files related to a scan. Today a scan has exactly one splat, written by the job, and nothing can be added to it.

## What Changes

- From a scan's page on the web, upload a **revised splat** (PLY, later SPZ) with a short note ("cropped out the whiteboard"). It is stored as a new revision of the scan's splat: `scans/<id>/revisions/<n>/scene.ply` plus a small record (note, date, size, who).
- **The original stays.** The job's splat is revision 0 and is never overwritten.
- **One revision is current**: the one the phone and the web viewer open, the downloads list first, and the list's thumbnail uses. The owner chooses which, and can go back.
- **Related files**: attach any other file to a scan (notes, a measured drawing, a reference photo) with a label; listed and downloadable on the scan's page.
- The scan's page lists revisions and attachments with their notes, sizes and dates.

## Capabilities

### New Capabilities
- `scan-revisions`: revised splats and attachments on a scan.

## Impact

- API: presigned upload for a revision or attachment, a revisions/attachments list in `GET /scans/{id}/details` (the shape already leaves room for `revisions`), and choosing the current revision. Table row gains `currentRevision`.
- Web: upload form, revisions list, "make current".
- Phone: opens the current revision.
- Privacy: an attachment is as private as the scan (owner only).
