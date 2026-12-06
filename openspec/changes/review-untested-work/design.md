# Design

## Context

See proposal.md. These decisions were made quickly and are written down here so the review can challenge them.

## Decisions

**Own Metal renderer instead of MetalSplatter.** MetalSplatter requires iOS 18; the Nitro-generated app package pins iOS 16, so adding it would fail to build. The renderer projects each Gaussian's covariance in the vertex shader, sorts back to front with a CPU counting sort off the main thread, and redraws only on change. It shows base colour only (spherical-harmonic bands are ignored).

**Camera orientation convention.** World up is -Y (COLMAP), matching what the job writes for aligned scans.

**Download once, cache by key.** The viewer downloads the splat over a signed link into the Caches folder; the key is `<scanId>_<version>` and older versions of the same scan are removed.

**Ultra-wide only for the plain camera.** ARKit's session cannot be pointed at the ultra-wide camera, so the lens switch applies to photos and Camera-source scans, which have no ARKit poses and so no metric scale.

**Room size from Gaussian centres.** Faint Gaussians are dropped, the outer 1% on each axis is trimmed, and for aligned scans width and depth are the sides of the smallest rectangle around the floor plan at any turn. Unaligned scans report only proportions in model units.

## Risks / Trade-offs

[Renderer not tried on a device] → test on the phone before relying on it; gestures use guessed sensitivities.

[Memory on large splats] → about 64 MB per 500k Gaussians split across CPU and GPU; not measured.

[Room size trims real extents or keeps floaters] → thresholds were chosen on synthetic data; check against a tape measure.

[Signed link expiry mid-download] → the viewer reports a failure with a Try again action; not exercised.
