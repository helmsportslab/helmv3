# Notifications panel: build hand-off

> The pictures this page names left the repo on December 22, 2026.
> On Nick's Mac: `~/helm-archive/design-screenshots/`, at the same path.
> In the repo's history: `git show fd5605c0a:<path>`.

What opens when you tap the bell on the phone, as Nick chose on 2026-12-13 ("I
like the one at a time and you can swipe to dismiss or you can click more and
the whole thing will pop up"): **one card at a time**. Swipe left to clear,
right to keep until tomorrow, or tap **More** and the card grows into the full
view with every detail and action; drag it down to shrink it back. "All" shows
the list with the briefing. Same drop from under the top bar as today. Solid
cards, no glass, no gloss.

- Visual source of truth: [`prototype.html`](prototype.html) (open it locally;
  it loads its screenshots and font from `prototype-assets/`). The lead design
  is the first chip, **★ One at a time**; options 1 to 10 sit after it under
  "Earlier options" for reference only. On a phone-width window (560px or less)
  it opens full-bleed on the bell, with the prototype switches behind an
  **Options** button. Owner-only live copy: <https://claude.ai/artifact/SLaRJgYabimvKpPtu6G6Za>
  (version 1797127155-0077).
- Pictures: [`SCREENS.md`](SCREENS.md) indexes `screens/`: every state and every
  card kind, compact and expanded, coach and player, light and dark, at iPhone
  390 x 844.
- Status: **proposal, not built.** Nothing under `src/` changed. Facts about
  today's bell were read from `main` at 9b8db0f (`shell/Bell.tsx`,
  `shell/BellStacks.tsx`, `shell/BellHeldRow.tsx`,
  `shell/notification-stacks.ts`, `shell/notification-team.ts`,
  `app/golf/actions/unified-notifications*.ts`,
  `contexts/notification-badge-context.tsx`, `lib/motion.ts`,
  `styles/tokens.css`).
- Scope: the **phone** sheet only. The desktop popover (Today / Yesterday /
  Earlier with a kind filter) stays as it is.

## Read in this order

| File | What it settles |
| ------ | ----------------- |
| [SPEC.md](SPEC.md) | The two views (list and focus), every line of copy, the label and button word per kind, when items show and clear, the focus queue, badge counting, errors, held updates, other-team items, accessibility. |
| SPEC.md §11 | Card anatomy per kind and the data contract the server needs before rich cards show. |
| [MOTION.md](MOTION.md) | Every motion as existing `--ch-*` tokens and `lib/motion.ts` springs. No new curves. Reduce Motion and Animations off. |
| [PLACEMENT.md](PLACEMENT.md) | Which files change, which kit components to reuse (SwipeRow, ListPresence, Button, Toast, InlineNotice, EmptyState), and what gets deleted. |
| [components/](components/) | `bell-briefing.ts` (the rules as pure code: kind words, briefing line, button words, focus queue), `bell-preview.ts` (per-kind preview types and the data-to-preview mapping), `BellCards.tsx` (avatar and the preview modules), `BellBriefing.tsx`, `BellFocus.tsx`, `bell-briefing.css`, `bell-cards.css` (reference values from the prototype), `tokens-proposed.css`. |
| [DATA-CONTRACT.md](DATA-CONTRACT.md) | The new `data` keys per kind the server writes, so the rich modules can show. Ships kind by kind; cards fall back to one line. |
| [SCREENS.md](SCREENS.md) | Every screen as a PNG, by state. |
| [OPEN-DECISIONS.md](OPEN-DECISIONS.md) | Calls already settled (Dec 13), each marked with who decided it. |

## What was checked and what was not

- Checked: the prototype runs without errors (coach and player, light and dark,
  every button and the full focus run to "You're all caught up", in a DOM test).
  Text colours pass 7:1 (numbers in SPEC.md). The prototype's lead option
  follows the kit's motion rules: no staggers, no overshoot, no count-up.
- Not checked: the prototype has not been run in WebKit or on a real iPhone from
  this side (Chromium with an iPhone viewport and simulated touch only). The
  files in `components/` have not been type-checked or run
  (`npm run clubhouse:check` does not see them), and `BellFocus.tsx` predates
  the More / full view: build that part from SPEC.md §3a, MOTION.md and
  `prototype.html` (search `expand(` and `collapse(`).
