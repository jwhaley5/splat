/**
 * A SuperSplat editor link that loads the splat straight from its signed S3 URL, so the file never passes through
 * this site. The scan bucket allows cross-origin GET, which the editor needs to fetch it.
 *
 * SuperSplat decodes `load` twice (the query string, then decodeURIComponent), so encode it twice: one decode would
 * turn the signed link's %2B back into "+", which S3 reads as a space and rejects (400 InvalidToken).
 */
export const superSplatUrl = (splatUrl: string, filename: string) =>
    `https://superspl.at/editor?load=${encodeURIComponent(encodeURIComponent(splatUrl))}&filename=${encodeURIComponent(filename)}`;
