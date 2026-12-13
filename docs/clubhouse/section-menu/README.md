# Section menu: build hand-off

The phone's section menu for Clubhouse, as Nick approved it in the prototype on
2026-12-12: the three-line button in the top bar opens a panel that slides in
from the left with an **Up next** card, four **big tiles**, a short **list** of
the other sections, and the dock. No gloss, no sheen, no glass sweeps.

- Live prototype (owner-only link): <https://claude.ai/artifact/XPXAPYDpUfZSdjLk7becP9>
  (version 1797119087-eaf6). A copy of its HTML is in `prototype/index.html`;
  the screenshots and font it loads live with the artifact, not here.
- Motion: the card cascade and the figure count-up on open are kept by Nick's
  decision on 2026-12-12, although the kit's motion rules ban both; MOTION.md
  says how to add them as named exceptions. Reduce Motion still fades only.
- Status: **proposal, not built.** Nothing under `src/` changed. The components
  in `components/` are written against the Clubhouse kit (`src/clubhouse/ui`,
  `styles/tokens.css`, `lib/motion.ts`) so they can be moved in as they are,
  once the open decisions are settled.

## Read in this order

| File | What it settles |
| ------ | ----------------- |
| [SPEC.md](SPEC.md) | Every line of copy, which sections are tiles and which are rows and why, the rule behind each live line (data source, when it shows, fallback, coach vs player), and when a badge shows and clears. |
| [MOTION.md](MOTION.md) | Every motion as `--ch-*` tokens: open, close, drag, press, badge arrival, countdown tick, Reduce Motion and Animations off. |
| [components/](components/) | `section-menu.css` (light and dark, tokens only), `SectionMenu.tsx`, `MenuButton.tsx`, `CoachHelmGlyph.tsx`, `menu-data.ts` (the live-line rules as code), and `tokens-proposed.css` (the few new tokens). |
| [PLACEMENT.md](PLACEMENT.md) | Where each piece goes in today's shell (TopBar, SectionStrip, Dock, Bell, nav.ts, badge-count.ts) and what it replaces. |
| [OPEN-DECISIONS.md](OPEN-DECISIONS.md) | The calls that are Nick's before this is built, mostly where the prototype goes past today's motion doctrine. |

## What was checked and what was not

- Checked: every colour pair below against WCAG (numbers in SPEC.md), every
  motion mapped to an existing token where one fits, the nav and badge sources
  read from `shell/nav.ts`, `shell/badge-count.ts`, `data/shell.ts` and
  `shell/Bell.tsx` on `main` at 9b8db0f.
- Not checked: the components parse as TypeScript but have not been type-checked
  or run (they are not under `src/`, so `npm run clubhouse:check` does not see
  them), and the prototype's motion has not been seen in WebKit or on an iPhone
  from this side.
