# Text to image specification

Generate a PNG from a text prompt with Stable Diffusion XL Base. The same CLI runs through `uv` on a developer machine and as a one-off container job on an NVIDIA GPU.

## Behavior

- `image-gen PROMPT` generates one image at 1024 × 1024 with 30 inference steps. The default output is `output.png`.
- `--output` accepts a local file path or an `s3://bucket/key` URI. The command creates missing local parent directories. S3 uploads use the AWS credential chain so an ECS task role or AWS Batch job role can supply credentials. A successful run prints the output destination and exits.
- `--device auto` selects CUDA, then Apple Metal (MPS), then CPU. A developer can request a specific device. Unsupported devices and invalid inputs fail with an error before model download.
- `--width`, `--height`, `--steps`, and `--seed` let developers run small smoke tests and repeat a generation on the same setup. Dimensions must be positive multiples of eight.
- The first run downloads model weights from Hugging Face. Subsequent runs can reuse the Hugging Face cache. The Linux `amd64` container carries the Python runtime and locked dependencies and uses `/models/huggingface` for the model cache.
- AWS deployment resources are a separate milestone. The container entrypoint accepts the same arguments as the local CLI.

## Acceptance criteria

1. `uv sync --locked` succeeds and `uv run image-gen --help` documents the CLI options.
2. A short local inference run produces a PNG with the requested dimensions. A second run with `HF_HUB_OFFLINE=1` can use the populated cache.
3. An invalid dimension or output URI fails before model download with a readable message and a nonzero exit code.
4. The `linux/amd64` container builds and generates a PNG when run with `--gpus all --device cuda` on a compatible host.
5. An S3 output URI sends the generated PNG to the given bucket and key and reports a failed upload with a nonzero exit code.

## Local web interface

- A React, TypeScript, and Vite interface runs against a loopback-only Python server. The built interface and inference API share one origin. Vite proxies API requests when developing the frontend.
- `uv run dev` is the default local entry point. It installs the frontend dependencies if Vite is missing, starts Python and Vite together, and stops both when the command exits. `npm run dev` in `web/` starts Vite by itself.
- A user can enter a prompt, choose image size and steps, and optionally supply a seed. The form defaults to a square 768-pixel image and 20 steps. The Python backend picks the available inference device automatically.
- The interface shows when a request is running, displays the completed PNG, and offers a PNG download. Input and backend errors appear next to the form without clearing the prompt.
- The backend runs one generation at a time and keeps the SDXL pipeline loaded between requests. The CLI and web interface use the same model and inference code.

### Acceptance criteria

1. The frontend builds with TypeScript checking and loads from the Python server.
2. Submitting a valid prompt returns a PNG with the selected dimensions. The UI can display and download that PNG.
3. Blank prompts, invalid sizes and steps, and seeds outside the supported range return a readable error. A concurrent request receives a busy response.
4. `uv run dev` serves the interface on port 5173 and forwards `/api` requests to Python on port 8001. Ctrl+C releases both ports.

## Splat Studio: mobile Gaussian splat exploration

### Goal and scope

Splat Studio is an early mobile app in `SplatStudio/` for capturing a real object or environment, creating a 3D Gaussian splat, and exploring the result on a phone. The intended first platform is iOS on a physical iPhone. The app is a separate project from the text-to-image CLI and Image Studio web interface; the two do not currently exchange data.

The intended first end-to-end workflow is:

1. Capture a set of overlapping images while moving around an object.
2. Send a scan to a processing machine, estimate camera poses and sparse geometry with COLMAP, and train a Gaussian splat using a suitable reconstruction pipeline.
3. Transfer the resulting scene to the phone and display it in a native viewer with orbit, zoom, and reset controls.

Only the basic photo capture and library portions exist today. There is no upload, processing server, reconstruction, splat import, or splat rendering yet. Processing may run on a local machine or a remote GPU-equipped machine; no provider, API, or deployment architecture has been chosen.

### Technology and boundaries

- The app uses Nitro UI 0.3.0, React and TypeScript, with Bun for package management and development. Nitro UI is a distinct runtime from React Native; a React Native component cannot be assumed to work in it unchanged.
- App screens, navigation state, controls, gallery layout, and SQLite queries are written in React/TypeScript in `SplatStudio/src/`. Platform services and GPU rendering belong behind native interfaces. Prefer React for user-facing behavior and keep native code focused on functionality that needs platform APIs.
- `Modules/Camera` is an app-local Nitro module. Its iOS implementation uses AVFoundation for a rear-camera preview and still-photo capture and Quick Look to present a photo. Its TypeScript interface and view host connect the native view to React. Camera support is implemented only on iOS.
- `Modules/SplatView` is currently a generated greeting scaffold, not a splat renderer. An iOS viewer based on the Swift/Metal [MetalSplatter](https://github.com/scier/MetalSplatter) library is a candidate; integrating it as a Nitro UI native view, choosing a version, and validating formats and controls remain work to do. An Android renderer has not been selected.
- `nitro-sqlite` 11.0.0-alpha.1 is installed for a local photo index. The app stores image files separately from the database. SQLite's React Native package is a different adapter; use the Nitro UI package in this project.
- The iOS and Android projects are permanent app-owned projects. Local native modules live under `Modules/`. Nitro-generated bindings and `.nitro/` build metadata are generated artifacts; do not edit those outputs directly.

### Implemented capture and photo library

- The menu opens the iOS camera or **Your photos**. The camera requests permission, previews the back camera, captures JPEG stills, and displays status and errors. Captures are saved under the app's Documents `Captures/` directory with unique filenames. The camera session stops when the preview leaves the window.
- The photo library discovers saved JPEG files and displays a two-column thumbnail gallery. It initially shows 12 photos and offers **Show more**. Selecting a photo opens the system Quick Look preview and its sharing controls. Images can also be reached through Files under **On My iPhone → SplatStudio → Captures**.
- The photo index is `splat-studio.sqlite` in Application Support. The first initialization creates a version-1 `photos` table keyed by filename. Existing files are indexed when the library opens, and a successful capture triggers an index update. `indexed_at` is the time the app indexed the file, not a photo timestamp. Indexing uses insert-if-absent so existing records are not overwritten. If database synchronization fails, the gallery attempts to show the discovered files directly and displays an error.
- The schema reserves `file_created_at`, `captured_at`, `camera_pose_json`, and `camera_intrinsics_json`, but the current capture code does not populate them. The JPEG may contain camera metadata, but the app does not currently extract or index it. The app does not record the camera's 3D position, orientation, calibration, or tracking state, and cannot yet map an object from the captures.
- The index filters out database records whose corresponding files are no longer present; it does not currently remove those records. Timestamps for captures indexed together can be identical, so the current database ordering should not be treated as a reliable capture sequence.

### Positional data and reconstruction direction

- Start by evaluating COLMAP on captured images to estimate poses and sparse geometry after capture. This provides a route to a first reconstruction without requiring tracked poses from the current app. Image overlap, focus, lighting, and scene texture affect results.
- Explore an ARKit-based capture mode afterward to record camera pose, intrinsics, timestamps, and tracking quality alongside the corresponding image frames and to guide users during capture. ARKit poses and COLMAP estimates are complementary options, not interchangeable without accounting for coordinate systems, calibration, frame synchronization, and tracking quality. No ARKit capture has been implemented.
- Compare ARKit-assisted and image-only reconstruction on the same scans before depending on either path for quality. Store actual capture metadata separately from file and indexing timestamps; do not invent positions or report a scan as tracked when it is not.
- Scan grouping, a database relationship between scans and their images, upload and job status, output formats, storage and retention, and a reconstruction API are not yet designed or implemented.

### Local development and validation

From `SplatStudio/`, run `bun install` and `bun run start`. With the development server running, open `ios/NitroUI.xcodeproj`, select the connected iPhone, and run the app from Xcode. Debug builds connect to the Nitro UI development server; the phone may need local-network permission. Physical-device camera behavior requires a real device.

Run `bun run nitro-ui prepare` after changes to native module specs or configuration. When generated Swift files are added or removed, Xcode may need **File → Packages → Resolve Package Versions** before rebuilding; if necessary, try **Product → Clean Build Folder**. Native changes and new native dependencies require an Xcode rebuild. React-only changes can use the development server's refresh. `bun run typecheck` checks the TypeScript code but does not validate native compilation or physical-device behavior.

The user runs Xcode builds and device launches. Avoid starting another build or launch without a new request. The starter app and initial camera were run on the user's iPhone; subsequent native and gallery changes should not be considered device-verified solely because a TypeScript check or an unsigned command-line build passed.

### First end-to-end acceptance criteria

1. A user can create a named scan, capture and review its images, and distinguish one scan from another. Captures and any recorded metadata persist across app restarts.
2. The app exports or uploads the selected scan to a configured processing machine and reports processing progress and errors.
3. Processing estimates camera poses, trains a Gaussian splat, and produces a scene in a format supported by the chosen viewer. Capture or reconstruction failures are reported without presenting an invalid result as complete.
4. The app downloads or imports the resulting scene and displays it on an iPhone, with usable orbit, zoom, and reset controls. It handles unsupported or corrupt files and loading failures.
5. Where tracked capture is used, each recorded pose and calibration is associated with the correct image and tracking quality; missing or unreliable tracking is represented explicitly.
