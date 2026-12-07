# Tasks

FUTURE PLAN, not scheduled. When the owner picks it up, start only after review-untested-work tasks 1.1 and 1.1a are confirmed on their phone.

## 1. General API inside Splat Studio

- [ ] 1.1 Add view properties for background colour, up axis, start camera (yaw, pitch, distance as a fraction of the radius), `opensInLandscape` and `disablesBackSwipe`, defaulting to neutral; the app's viewer sets today's values. Verify the app's viewer looks and behaves as before.
- [ ] 1.2 Accept local file URLs in `load`, and replace the `<scanId>_` eviction with an optional `cacheGroup`. Verify a second open reuses the cache, a new version in the same group replaces the old one, and a file URL loads.
- [ ] 1.3 Remove app names from the module (queue labels, comments, the Splat Studio palette). Verify with a search for `splatstudio` and `Splat Studio` in the module.
- [ ] 1.4 Test with a splat from another tool (a different up axis) and a 500k-Gaussian scan on the phone. Record frame rate and memory in the README draft.

## 2. Public package

- [ ] 2.1 Create the public repo `project-owner/nitro-ui-splat` with `package/` and `example/`, the MIT licence, and a README (install, usage, options, limits, tested devices). Owner approves before it is made public.
- [ ] 2.2 CI that builds the example for the iOS simulator. Verify it passes on a clean checkout.
- [ ] 2.3 Publish `nitro-ui-splat@0.1.0` to npm from the owner's account. Verify `bun add nitro-ui-splat` in a fresh NitroUI app shows a splat.
- [ ] 2.4 Open a PR to `simek/nitro-directory` adding `{ githubUrl: 'https://github.com/project-owner/nitro-ui-splat/tree/main/package', npmPkg: 'nitro-ui-splat', ios: true }`, after `bun data:validate` passes.

## 3. Use it in the app

- [ ] 3.1 Replace `app-splatview` with `nitro-ui-splat` in Splat Studio. Verify the viewer on the phone.
