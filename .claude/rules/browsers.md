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
- A picture shown as "this is what ships" comes from a build (`npm run build`, then `next start`), not the dev
  server. The dev server loads some stylesheets twice and in another order, so where two rules weigh the same it
  can draw something else (every toggle was a box there until 22 Dec 2026).
- Sign in from a minted staging session (`node scripts/clubhouse/audit/session.mjs`); never type a
  password. The Chrome DevTools MCP stays `--isolated`.
- Claude in Chrome drives Nick's own signed-in Chrome (tier C): fine for localhost, staging and previews.
  On production it only looks (no submits, saves, sends or deletes) unless Nick asks.
- Workflows: the `ux-check` skill. Tool details: the `helm-tools` skill.
