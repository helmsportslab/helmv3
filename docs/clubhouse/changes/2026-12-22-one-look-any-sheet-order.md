# Shared pieces — 2026-12-22 — the same look whichever sheet loads last

Two rules of equal weight are settled by the stylesheet that loads last.
`next build` loads `base.css`, `ui.css` and `shell.css` once, first. The dev
server loads them a second time, after the frame's sheets, because
`app/golf/loading.tsx` brings its own copy. So four spots looked different on
the dev server and in the app, and local pictures were not what ships (Nick,
22 Dec 2026). Each now wins on weight, in any order:

- `styles/controls.css`: every toggle's track (`.ch-seg.ch-well`) is a pill.
  The dev server drew it with the well's 16px corner. The app is unchanged.
- `styles/top-bar.css`: the bell in the phone's top bar is a slice of its
  capsule. The dev server drew its older disc. The app is unchanged.
- `styles/shell.css`: the phone bar's left edge is said once, so the menu
  key's inset always applies. The dev server drew the bar 8px to the right.
  The app is unchanged.
- `styles/home.css`: the brief keeps its 4px under the greeting on a phone.
  Here the app was the wrong one: the reset loads later and took it away.

Held by `src/clubhouse/__tests__/sheet-order.test.ts`.
