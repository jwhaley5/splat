# Design

## Context

See proposal.md. The module is about 1,150 lines: `SplatCloud.swift` (binary PLY in the 3D Gaussian Splatting layout, base colour only), `SplatRenderer.swift` (Metal, CPU depth sort off the main thread), `SplatMetalView.swift` (download and cache, share sheet, gestures, orientation and back-swipe), `CameraGesture.swift` (one recognizer for all touches), `OrbitCamera.swift`, `HybridSplatView.swift`, and the Nitro spec and host view in `src/`.

## Decisions

**Make it general in place first, then move it.** The generic API is built and tested inside Splat Studio, so the app proves it before anything is public. The repo is then a copy plus an example app, and the app switches to the npm package. Alternative: start a fresh repo and port later; rejected because two copies would drift.

**App behaviour becomes options with neutral defaults.** These are hard-coded for Splat Studio today:
- the navy clear colour
- the COLMAP up axis (-Y)
- the start distance of half the radius
- landscape on open
- swipe-back off
- the cache-group rule
- the dispatch queue label `com.example.splatstudio`

Each becomes a view property, and the app sets today's values.

**Up axis is an option.** Splats from COLMAP-based trainers use -Y up; other tools differ. Without the option, many users' scenes would load upside down.

**Keep the cache, make eviction opt-in.** `load(url, cacheKey)` stays. An optional `cacheGroup` removes other files in the same group once a new one is saved, which is the app's "newer version replaces older" rule.

**Credit and licence.** MIT. The gesture recognizer and camera are original work. If the keyboard inset is ever bundled it carries t3code's MIT notice, but it is not part of this package.

**Repo shape** follows the directory's entries: `package/` (the npm package with `nitro.json`, Package.swift, `ios/`, `src/`) and `example/` (a minimal NitroUI app that opens a sample splat), with a CI job that builds the example for the iOS simulator.

## Risks / Trade-offs

[Publishing before real-world testing spreads bugs] → extract only after the device check, and mark the package 0.x with known limits listed in the README.

[A 130 MB, 500k-Gaussian file on older phones] → document tested devices and sizes; the CPU sort and memory use are the limits to measure first.

[Ownership] → the owner confirmed the code is theirs to publish under MIT on their personal GitHub (2026-12-06).

[Maintaining a public package] → keep the API small; Android and extra formats are left out until there is demand.

## Open Questions

- Bundle a small sample splat in the example, or download one at runtime (licence of the sample matters).
- Whether to expose camera state to JS (for saving a view or matching a preview image).
