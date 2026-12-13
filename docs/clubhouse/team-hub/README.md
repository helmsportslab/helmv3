# Team Hub "Next up": hand-off package

**Status: proposal, not built.** Owner pick 2026-12-13 (option 1 of three, "Next
up"). Docs only: nothing under `src/` changes with this package. It sits beside
`docs/clubhouse/section-menu/` on the draft PR #2980 branch.

- Prototype: `prototype.html` in this folder (open it in a browser). Published
  copy: <https://claude.ai/artifact/4GeRF6Ph4UuPyKYYc85sv8> (version
  1797124268-1c63, private to the owner).
- Readable spec: Claude Doc "Team Hub: Next up, hand-off spec" (owner's
  account), the same content as SPEC.md §1–8.

## Read in this order

| # | File | What it holds |
| --- | ------ | --------------- |
| 1 | `SPEC.md` | Look, tabs, every tab for coach and player, every state with its exact words and CH- codes, and §9 the implementation map: routes, today's files it replaces, data per tab, build order |
| 2 | `MOTION.md` | Tab thumb, panel slide, cascade, count-ups, list changes, menus, skeletons; full / fade / off for each; the owner's motion exceptions |
| 3 | `PLACEMENT.md` | Where each piece goes in today's Clubhouse, and the data it needs |
| 4 | `OPEN-DECISIONS.md` | Ten decisions for the owner, each with a recommendation |
| 5 | `SCREENS.md` | Every screen and state to capture, desktop 1440 and iPhone 390, plus interactions and modes |
| 6 | `components/` | Proposed code on the repo kit (below) |
| 7 | `prototype.html` | The visual source of truth |

## Components

| File | Would live at | What |
| ------ | --------------- | ------ |
| `hub-tab-logic.ts` | `src/clubhouse/lib/` | Pure rules: tab direction, badges, main action, failed reads, first run |
| `use-count-up.ts` | `src/clubhouse/lib/` | The count-up hook and its cubic-bezier solver |
| `TeamHubTabs.tsx` | `src/clubhouse/screens/hub/` | Tab bar on `Segmented`, panel on `Swap` slide, scroll memory; `HubStep` (cascade), `HubCount` |
| `hub-states.tsx` | `src/clubhouse/screens/hub/` | Icon square, empties, quiet line, failed card, fail banner, skeletons |
| `hub-copy.ts` | `src/clubhouse/screens/hub/` | Every line with its CH- code, new lines marked |
| `team-hub.css` | `src/clubhouse/styles/` | Styles, tokens only |
| `tokens-proposed.css` | merge into `styles/tokens.css` | New tokens, light and dark |

The tab bodies (Home cards, Announcements, Travel, Documents, Tasks) are
specified in SPEC.md and drawn in the prototype, but not written as TSX here:
they are rebuilds of today's `widgets.tsx` and `parts.tsx`, which keep their
data and writes (SPEC §9.2).

## What was checked and what was not

| Checked | How |
| --------- | ----- |
| Prototype runs every state | A jsdom script cycled every data state × trip / no trip × desktop / phone × coach / player × every tab, plus every interaction: no errors |
| Components against the kit | Imports and props written against the real exports (`Segmented`, `Swap`, `Badge`, `Button`, `Icon`, `lib/motion`, `lib/reduced-motion`, `data/hub`) |
| Components compile | See the type-check line in the PR comment / commit: they are outside `src/`, so `npm run clubhouse:check` does not see them |
| Contrast | Brass ink 7.92:1 and chip ink 7.51:1 on light surfaces; dark values are first picks |
| Copy | Every line traced to today's code (CH- codes) or marked New; the drop-zone hint corrected to match `upload-rules.ts` |

| Not checked | Why |
| ------------- | ----- |
| Seen rendered | No browser could run here; layout was checked by script only. SCREENS.md lists what to capture |
| Real iPhone / Safari | Same |
| Dark mode | Tokens proposed, not measured in the build |
| Plan a trip, Assign a task sheets | Not redesigned (OPEN-DECISIONS #2) |
| Remind / Remind them | No server action yet (OPEN-DECISIONS #1) |
