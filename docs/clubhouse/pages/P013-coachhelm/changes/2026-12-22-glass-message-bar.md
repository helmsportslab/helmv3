# CoachHelm — 2026-12-22 — the phone's message bar is glass

The chat runs on behind the message bar, which is clear glass with a fine lit
rim (`--ch-lg-*`), and ends clear above it. It has no green outline; a soft
green glow shows while typing. The Latest key is the same glass. Reduce
Transparency and Increase Contrast keep the bar solid. The desktop is
unchanged.

In the iOS app the glass is Apple's own (`UIGlassEffect`), drawn by the app in
a layer under the page's words (`src/clubhouse/ui/NativeGlass.tsx`,
`src/lib/native/helm-glass.ts`). It needs iOS 26 and the first build after 16;
the CSS glass stays everywhere else.
