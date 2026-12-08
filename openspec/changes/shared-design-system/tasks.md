# Tasks

## 1. One scheme

- [x] 1.1 DONE 2026-12-07: owner compared Studio Blue, Graphite Mint, Ember and the stock theme on /design; chose Ember with soft corners. All candidates passed the contrast check except Studio Blue's primary as text (3.54:1).
- [x] 1.2 DONE: `design/tokens.json` + `generate.mjs` (`--check` in `npm test`); contrast test (4 tests). Web on the generated theme; phone `theme.ts` on the tokens; status chips on success/info/error. Web: tsc, 26 tests, build; phone: tsc, Xcode build.
- [x] 1.3 DONE: `StateBadge` shared by the library, detail page and /design; muted state readable (daisyUI's soft neutral was dark on dark).

## 2. Brand art

- [x] 2.1 DONE: `generate_brand.py` draws the icon (opaque 1024), mark @1-3x, splat @1-3x, favicon, and (added 2026-12-07 after the owner spotted the old launch screen) the launch screen's `LaunchMark` and `LaunchBackground` from the tokens; checked at 180/120/60 px and on page and card colours; Xcode compiled the asset catalog. Originals were blue/mint on navy.
- [ ] 2.2 Owner looks at the new icon on the home screen and the art in the app.

## 3. Design system page

- [x] 3.1 DONE: /design shows tokens, shape and type, scan states on both apps, the live web components and the phone components from the same tokens; screenshots at 1920 and 375 px (in a 375 px frame), no overflow.

## 4. Polish (next)

- [ ] 4.1 Agree with the owner what "polish" means for controls on both apps (type scale, spacing, button and input styles, icons, motion), using /design as the place to try it.
- [ ] 4.2 Apply to the phone's components (`Button`, `StatusChip`, cards, Review, Menu) and the web's pages; check on the phone and in a browser.
