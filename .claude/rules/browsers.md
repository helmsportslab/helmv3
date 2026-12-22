---
paths:
  - "e2e/**"
  - "playwright*.config.ts"
  - "scripts/clubhouse/**"
  - "scripts/phone/**"
  - "src/clubhouse/**"
---
# Which browser, for what
1. **Build, debug, measure speed: C, Chrome DevTools** (`chrome-devtools` MCP;
   desktop 1440x932). Styles, logpoints, network, traces, Lighthouse, memory.
   Label every number "Chromium".
2. **Before any UI change is called done: W, Playwright WebKit at phone width**
   (`playwright-webkit`, `iPhone 17 Pro` preset, 402 px; 390 px for the
   tap-target and zoom scripts). The iOS app renders with WebKit, so a change
   that was only seen in Chrome is not done.
3. **Third: S or D.** S is real Safari (`safari-native`) or the Simulator:
   fonts, blur, safe areas, keyboard. D is Nick's iPhone, the only proof of
   smoothness and feel. Every finding names its tier (C, W, S or D).
- **A picture for Nick is a pair: the live screen next to this branch's.** `npm run clubhouse:live -- <path>…`
  makes it from two real builds, one of them the commit production serves, and says what differs. Never send one
  from the dev server as "how it looks": it loads some stylesheets twice and in another order, so it can draw
  something else (every toggle was a box there until 22 Dec 2026). Say which parts of the screen are not live yet.
- Two traps of Playwright's WebKit. macOS can end its network process mid-run, and every open window is signed out at
  once: sign in again, it is not the app. And `.ch-canvas` is a size container, so a scroller under it that stands at
  its end can be cut short when its content changes: read `scrollTop` again a frame later.
- Sign in from a minted staging session (`node scripts/clubhouse/audit/session.mjs`); never type a
  password. The Chrome DevTools MCP stays `--isolated`.
- Claude in Chrome drives Nick's own signed-in Chrome (tier C): fine for localhost, staging and previews.
  On production it only looks (no submits, saves, sends or deletes) unless Nick asks.
- Workflows: the `ux-check` skill. Tool details: the `helm-tools` skill.
