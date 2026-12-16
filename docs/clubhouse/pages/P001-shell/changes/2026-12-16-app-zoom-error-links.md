# P001 — Changelog

## 2026-12-16 — No pinch-zoom in the app, a native error page, GolfHelm-only app links

Three web-wrapper tells from the App Store readiness audit (2026-12-16,
Guideline 4.2), all fixed on the web side so they reach the app build already
shipped.

```text
Design package: none
PR/commit: agent/appstore-polish
Contract IDs: none new
Actions: none new
Data impact: none
Held items: none
```

### Changed

- **No pinch-zoom inside the app.** The root <head> boot script (SkyScript's
  native stamp, on the `HelmSportsLabsApp` user agent) adds a viewport tag with
  Next's content plus `maximum-scale=1, user-scalable=no`
  (`src/lib/native/native-viewport.ts`) and keeps it the last viewport tag, the
  one WebKit applies: React moves Next's hoisted tag at hydration, and
  global-error brings its own, so a watch on the head's children re-appends the
  lock. Next's tag is never edited (React matches it by content). The root
  layout stays static and the website keeps zoom (WCAG 1.4.4); the app's size
  control is Dynamic Type. The lock also stops iOS zooming into a focused field
  (fields are already 16px on a phone). Works because the shell leaves
  `ignoresViewportScaleLimits` false.
- **The last-resort error page** (`src/app/global-error.tsx`) looks like
  Clubhouse's route error instead of a web page's "Critical Error, please
  refresh the page": the canvas colour by day and night (prefers-color-scheme),
  safe-area padding, a brick medallion, "Something went wrong" / "This screen
  couldn’t open. Nothing you saved is lost. Try again.", one primary Try again
  (reset), a secondary Go to Home (`/golf/dashboard`; BaseballHelm's and Lift
  Lab's own start on their pages) and "Reference <digest>" small underneath. It
  draws itself with an inline <style>, since it replaces the root layout and
  its CSS. Sentry capture (`logError`, critical) is unchanged.
- **App links.** `public/.well-known/apple-app-site-association` sends only
  `/golf/*` into the app; `/baseball/*` is gone (the app is GolfHelm only,
  `ios/appstore/SUBMISSION.md` §12). The native sign-up refusal still covers
  BaseballHelm's paths, which the web view can reach by navigating.

### Verification

- Unit: `src/lib/native/__tests__/native-viewport.test.ts` (app: locked tag
  last, survives React's move and a new head's tag, on the sign in too where
  the sky part of the boot runs; web: untouched; layout static),
  `src/app/global-error.test.tsx`,
  `src/lib/native/__tests__/apple-app-site-association.test.ts`.
- Playwright WebKit, 390 × 844, app and Safari user agents: the viewport tags
  after hydration, after a soft navigation and on the error page; the error
  page in light and dark, rendered by a temporary uncommitted throw in the root
  layout. Pictures in
  `~/helm-audit-runs/2026-12-16-appstore-polish/global-error-*.png`.
- Needs a device pass: that WKWebView refuses the pinch, and the error page
  under the notch.
