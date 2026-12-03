# Splat Studio

An early Nitro UI app for exploring Gaussian splats. On iOS, the capture screen
shows a rear-camera preview and saves photos locally. It does not yet render or
create splats; `SplatView` is still a generated scaffold.

## Run the starter

```sh
bun install
bun run start
```

Open `ios/NitroUI.xcodeproj` in Xcode and run it on an iPhone, with the dev
server running. Allow camera access when prompted. Open **Your photos** to view
and share captures. They also appear in Files under On My iPhone → SplatStudio
→ Captures. A native rebuild is needed after camera module changes.

The photo library indexes these files in `splat-studio.sqlite` in Application
Support using `nitro-sqlite`. Existing captures are indexed when the photo
screen opens; new captures are indexed after saving. Camera pose, intrinsics,
capture time and file creation time are not currently recorded. Photo files
remain usable if the database is unavailable.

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
