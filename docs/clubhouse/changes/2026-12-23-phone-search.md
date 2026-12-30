# Shared pieces — 2026-12-23 — search on a phone and a tablet

A coach could search from a desktop and nowhere else: the whole command layer
drew nothing without a mouse and a wide window (SET-C32).

What a coach notices:

- A search key in the phone's top bar, and a Search Clubhouse row at the top of
  the section menu. Both open the same search as a full sheet, with the keyboard
  up and Cancel beside the field.
- Before typing: the last five players they opened, the next event, then the
  sections.
- On an iPad the field in the bar works, and opens the same panel as a desktop.
- No key names on a touch screen, and nothing looks picked before typing.

How it is built:

- `shell/command/palette-open.ts` `useSearchPlace()` says which of the three
  screens it is: `desk`, `wide` (a tablet) or `sheet` (a phone). Finding, ranking
  and data are the one set; only the frame differs.
- `shell/command/recent.ts` keeps the ids of the players opened, never names, for
  one person on one team, until the tab closes.
- The next event is the section menu's own read.
- The bar drops its key under 390px wide and beside a page's own action, where
  the page's name needs the room. The menu's row is always there.
- A player's phone has neither: the players it finds are a coach's.

Held by `shell/command/__tests__/phone-search.test.tsx`. Not yet seen on a real
iPhone.
