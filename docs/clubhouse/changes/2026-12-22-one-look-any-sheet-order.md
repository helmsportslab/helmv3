# Shared pieces — 2026-12-22 — one look, whichever sheet loads last and whichever screen came first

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

## A screen's sheet restyles only its own part

A stylesheet stays on the page once it has arrived, and Next brings the other
screens' sheets by itself, a few seconds after a page opens. So a rule for a
shared piece in one screen's sheet changed that piece everywhere, seconds later
or once that screen had been opened, and one screen could look two ways in the
app itself.

- The switch a form draws by hand (`.ch-switch__t`) had its look only in
  `calendar.css`. New message on a computer ("Urgent", "Ask players to
  acknowledge") and the tournament form ("Same course every round") drew the
  words and no switch until that sheet arrived: about 5 seconds after the page
  opened on a fast line, and never where the browser fetches nothing ahead. It
  is in `controls.css` now, so every page has it from the start.
- On the live build any page re-laid itself out like this over its first 9
  seconds. Each shared piece now has, from the start, the look the app settled
  on: switch labels are 14px medium, an off menu item is dimmed, an empty
  state's buttons stack on a phone, and a card's head may wrap
  where its container is under 560px.
  These rules are in `controls.css`, `shell.css` and `ui.css`.
- One exception. `stats.css` gave the shared change chip (Practice, Compare)
  its own type size and an invisible 8px of padding. That was an accident, so
  the rule now reaches only the Stats chip.
- `messages.css` coloured an icon in any dialog's title. No dialog has one, so
  the rule is gone.

Held by `src/clubhouse/__tests__/sheet-reach.test.ts`, which fails when a
screen's sheet restyles anything `ui/` or `shell/` draws.
