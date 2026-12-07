# NitroUI app

Before working on this app, run `bun run nitro-ui upgrade --json` to check whether an SDK upgrade needs native project changes. When migrations are pending, read the skill and guides returned by that command. Apply them within the user's requested scope, or report the pending work. Do not mark migrations complete until their native changes have been validated.

Use the [nitro-ui skill](.agents/skills/nitro-ui/SKILL.md) to find and read the SDK package documentation relevant to the task.

Use [nitro-ui-migrate-react-native](.agents/skills/nitro-ui-migrate-react-native/SKILL.md) when porting an existing React Native or Expo app from source.

Use [nitro-ui-performance](.agents/skills/nitro-ui-performance/SKILL.md) when adding remote images, reviewing a feature for performance, or profiling the app.

`ios/` and `android/` are permanent, user-owned native projects. Native app settings and delegate customizations belong in those projects. Local Nitro modules live in `Modules/`, with their specs, Swift and Kotlin implementations, and native build manifests. `.nitro/` contains disposable build metadata and links to those sources. Run `bun run nitro-ui prepare` after changing module configuration or specs; do not edit generated files in `.nitro/`.

When NitroUI seems to be missing a feature, prop, or API, start with [nitro-ui-missing-api](.agents/skills/nitro-ui-missing-api/SKILL.md). For app-specific native functionality, use [nitro-ui-native-code](.agents/skills/nitro-ui-native-code/SKILL.md) to create or extend an app-local module or native view. The CLI scaffolds modules with `bun run nitro-ui module FeatureName`.

## Product direction (owner decisions, not yet built)

These are planned in OpenSpec. Read the change before touching the screens they cover.

- **Dark, chat-app look** (`openspec/changes/dark-theme-and-splat-previews`). Near-black neutral background, quiet dark surfaces, off-white text. Keep the glowing blue gradient on the one primary button per screen; other buttons are outlined neutral. No navy gradient backdrop. Tune the values once in `src/theme.ts`.
- **Review screen scrolls.** Today it is a fixed card that clips its buttons on a phone. Make it one scroll view with Done pinned below.
- **Each scan shows a picture of its own splat** as the review header and card thumbnail, rendered by the cloud job after training. The generic star artwork is only for empty and loading states.
- **Scan location** (`openspec/changes/scan-location`): with while-in-use permission, record one fix when a scan starts, reverse-geocode on the device, show the address, coordinates and a map pin on the review screen, sync it with the scan, and let the owner remove it. Privacy first: optional, visible, removable, and never in shared files, previews, logs or errors.
- Features marked "UNTESTED" in `openspec/changes/review-untested-work` still need a device check and a code review.
