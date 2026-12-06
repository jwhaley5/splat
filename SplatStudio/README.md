# Splat Studio

An early Nitro UI app for exploring Gaussian splats. On iOS, the app captures
still photos and provides a scan workflow for silent video recordings. It does
not yet render or create splats; `SplatView` is still a generated scaffold.

## Run the starter

```sh
bun install
bun run start
```

Open `ios/SplatStudio.xcodeproj` in Xcode and run it on an iPhone, with the dev
server running. Allow camera access when prompted. Open **Your photos** to view
and share captures. They also appear in Files under On My iPhone → SplatStudio
→ Captures. A native rebuild is needed after camera module changes.

Choose **Capture** for a full-screen camera. A **Photo | Scan** switch above the
shutter button picks between taking a still photo and recording a scan. In Scan
mode, an **ARKit | Camera** switch at the top right picks how the video is
recorded. Photos always use the regular camera. Both switches are hidden while a
scan is recording, and the app remembers your last choice. Tap record, move slowly
around the subject, and tap again to stop.

With **ARKit** (the default), the app records silent video through ARKit at up to
30 frames per second and shows a short hint at the top if tracking degrades (for
example, "Move slower"). Next to each recording it saves `Scans/<id>.poses.jsonl`:
a header line (image size and orientation) followed by one line per video frame
with its ARKit camera-to-world matrix, intrinsics and tracking state. The video
file is rotated to play upright, but the poses refer to the unrotated,
landscape-right frames. ARKit needs a physical iPhone. With **Camera**, the app
records plain silent video through AVFoundation, with no tracking hints and no
pose file. Neither mode asks for microphone permission.
When the
recording is saved, the review screen opens; rename the scan there, play or share
the recording, then tap Done to return to the menu or go back to the camera to scan again. A failed or interrupted scan stays on the camera
and shows the problem. **Your scans** lists recordings with their date, status
and duration; open one to review it. Scan videos are stored under Documents →
Scans. The recording workflow needs physical-device validation.

Scan records are stored separately from photos. A finished recording is marked
complete after native finalization and database updates succeed. A recording
left in progress at startup is marked interrupted; an unconfirmed file is
retained. A missing completed file is shown as unavailable. The version-2
database migration preserves the version-1 photo table. An older app version
that only supports version 1 will report the newer database as unsupported;
rolling back code does not delete the database or files.

The photo library indexes these files in `splat-studio.sqlite` in Application
Support using `nitro-sqlite`. Existing captures are indexed when the photo
screen opens; new captures are indexed after saving. Camera pose, intrinsics,
capture time and file creation time are not currently recorded. Photo files
remain usable if the database is unavailable.

## Reconstruct a scan on your Mac

The experimental COLMAP pipeline extracts video frames and estimates camera
positions and a sparse point cloud. From **Your scans**, open a recording and
share it to your Mac (for example, with AirDrop). From the repository root:

```sh
uv run scripts/reconstruct_scan.py ~/Downloads/scan.mov reconstructions/my-scan
```

Replace `scan.mov` with the actual filename. This requires `uv`, `ffmpeg`, and
`ffprobe`; `uv` installs the pinned PyCOLMAP package in an isolated environment.
The script runs on the CPU and can take time. It refuses to overwrite an
existing output directory, including one left behind by a failed run.

The output includes `images/`, a COLMAP database, `sparse/0/` camera poses and
points, `sparse-points.ply`, and `summary.json`. Check how many frames were
registered in the summary. The PLY is a sparse point cloud, not a trained
Gaussian splat. Splat training and viewing in the app are still to come.

For an initial scan, move slowly around a stationary, textured object in good
light, with overlap between views and a textured background. If reconstruction
fails, try a new scan or add `--matching exhaustive`. Run the script with
`--help` for sampling and CPU options. The output directory is ignored by Git.

## Planned first vertical slice

1. Adapt `Modules/SplatView` into a Nitro UI renderer-native view. The installed
   `nitro-ui-native-code` skill describes the view contract and registration.
2. Integrate [MetalSplatter](https://github.com/scier/MetalSplatter) using Swift
   Package Manager. Its current release requires iOS 18 and supports PLY, SPZ,
   and SPLAT files. Check licensing and pin a tested release.
3. Load an existing small scene on a physical iPhone and implement orbit, zoom,
   reset, loading status, and errors. Test lifecycle and repeated loads.
4. Add capture and a reconstruction worker separately: estimate camera poses
   from photos or video, train the splat, and download the resulting scene.

The generated `SplatView` module is currently the CLI's greeting example, not a
native view. Nitro UI's view integration differs from React Native Fabric, so a
React Native viewer cannot be assumed to work directly.

## Architecture and development

The app uses Nitro UI with React and TypeScript. Code in `src/` follows the
feature layout of the inspections app: `features/<Feature>/` holds `types.ts`,
an `api/` folder of data hooks and stores (`useScans`, `useScanRecorder`, and so
on) and one folder per UI piece. `screens/` are thin wrappers around feature
components, `components/` is shared UI, and static styles sit at the bottom of
each file in `StyleSheet.create`. Prettier settings are in `.prettierrc.json`
(4 spaces, double quotes, trailing commas). The SQLite schema is defined by the
SQL files in `db/migrations/`; run `bun run db:generate` after adding a
migration to regenerate `src/db/migrations.generated.ts`. The app-local
`Modules/Camera` module uses AVFoundation for the iOS camera and Quick Look
for photo previews. Android capture is not implemented. Image generation in
the repository's Python and web projects is separate from this app.

Run `bun run typecheck` and `bun test` (database migrations, scan state and
formatting) before committing. Format with `npx prettier --write src`. The app is
forced to dark mode by `UIUserInterfaceStyle` in `ios/SplatStudio/Info.plist`.

`ios/` and `android/` are permanent native projects. Module specs and authored
native code belong in `Modules/`; `.nitro/` and generated bindings are build
artifacts. Run `bun run nitro-ui prepare` after changing a native spec or module
configuration. Native changes require an Xcode rebuild. If generated Swift
files are added or removed, Xcode may need **File → Packages → Resolve Package
Versions**. `bun run typecheck` checks TypeScript without validating native
compilation or device behavior.

The photo index records `indexed_at` as the time of indexing, not the time of
capture. It filters missing files from the gallery without removing their
database rows. Images indexed at the same time may not be in capture order.
There is no upload, in-app COLMAP processing, or splat viewer yet. The
automatic recording requirements are in
[`openspec/specs/scan-capture`](../openspec/specs/scan-capture/).
