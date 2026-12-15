# Section menu: where each piece goes in today's Clubhouse

Read against `main` at 9b8db0f. Today the phone has no tab bar: the **section
strip** (`shell/SectionStrip.tsx`, `docs/clubhouse/phone/section-strip.md`,
approved 2026-10-12) is how a person moves between sections. It opens from the
top bar's title ("Roster ⌄") as a row of pills. The section menu is proposed as
its **replacement** on the phone (OPEN-DECISIONS #3). Desktop keeps the sidebar.

| Piece | Goes in | Uses / replaces | Behaviour with what's built today |
| ------- | --------- | ----------------- | ----------------------------------- |
| Menu button | `shell/TopBar.tsx`, phone tab-root variant, left slot (before the logo disc) | New `MenuButton.tsx`. The title stops being the switcher: its chevron goes. | Pushed screens (`PhoneScreen`, `phonePushedTop`) keep their back button; the menu button shows on tab roots only, as the strip's title button does now. |
| Panel | Rendered once by `shell/ClubhouseShell.tsx` beside `SectionStrip`, portalled like the Bell panel | Replaces `SectionStrip`'s pills. Open state moves from `useSectionSwitch().progress` to a boolean in the same context (`shell/section-switch.tsx`), so the "pull the bar down" gesture can keep opening it if wanted. | `nav-motion.ts` reads the strip's links as the phone's section roots. The panel's links must keep that role (keep them in the document while shut, `inert`), or the route classifier loses the roots. |
| Page draw-back | `#ch-canvas` (the shell canvas, `RouteFrame.tsx` already finds it by id) | Same idea as `PhoneUnderlay` for pushes | Must not run while a `PhoneScreen` is up (the menu button is hidden then, so it cannot open). |
| Up next card | Panel, first | `Surface variant="feature"` look (one green card per view), but written as a link so the whole card is the target | Needs a "next event for me" read. Home already computes up-next (`styles/home.css` `.ch-hm-next`, `.ch-ph-next`): reuse that loader rather than writing a second one. |
| Big tiles | Panel | New `.ch-smenu-tile`; `Icon`, `DigitRoll`, `CoachHelmGlyph` | Live lines read from `menu-data.ts`. Already in the shell: `pendingJoinRequests`, `overdueTasks`, `roundInProgress`, `askAvailable` (`data/shell.ts`) and the polled badge counts. Not in the shell yet: next event, averages, newest CoachHelm insight title, roster size, newest hub author: fetch them when the menu first opens (prefetch on button press-down), hold the last good value, never block the open. |
| List rows | Panel | New `.ch-smenu-row`; items and order from `shell/nav.ts` (`CH_NAV_PRACTICE`, `CH_NAV_TOURNAMENTS`, `CH_SETTINGS_ITEM`) | Badges from `shell/badge-count.ts` exactly as the sidebar and strip use them, so all three agree. |
| Badge | `ui/Badge.tsx` | Add a `menu` tone (the only change to `ui/` the build needs) | `99+` cap as `Bell.tsx`. Failed reads keep the last value (CH-1212). |
| Menu-button dot | `MenuButton.tsx` | — | Shows when any row or tile inside has a badge or a hot line. The Bell keeps its own count. |
| More | Panel list | Expanded state in `shell/shell-memory.ts` for the session | — |
| Dock | Existing `ThumbDock` slot (`shell/Dock.tsx`) | The prototype's dock (one primary action, Search, Account) is the page's dock, not part of the menu | Account opens `AccountSheet.tsx` as the strip's account pill does today. |
| CoachHelm glyph | `shell/nav.ts` icon for `coachhelm` (both roles); TopBar CoachHelm button | Replaces Lucide `BrainCircuit` | `nav.ts` types `icon` as `LucideIcon`; the glyph is a component with the same props shape, so either widen the type to `ComponentType<{ size?: number; className?: string }>` or keep `BrainCircuit` in the sidebar and use the glyph only on the phone (OPEN-DECISIONS #5). |
| Styles | New `src/clubhouse/styles/section-menu.css`; tokens merged into `styles/tokens.css` | `components/section-menu.css`, `components/tokens-proposed.css` | The drag needs `.ch-smenu-tile` and `.ch-smenu-row` added to `PRESSED_TARGET` in `lib/press.ts` for the press wash. |
| Docs to update when built | `docs/clubhouse/phone/section-strip.md` (superseded), `foundation.md`, `shell-gestures.md`, `MOBILE.md`, `STATUS.md` | — | — |

## Build order suggested

1. Tokens and `Badge` `menu` tone (no visible change).
2. `menu-data.ts` with tests for every fallback in SPEC 3.2 and the "waiting
   rows are never folded" rule.
3. Panel and button behind a flag, strip still default; WebKit at 390 px, light
   and dark, all three motion modes.
4. The new reads (next event, averages, insights), prefetched on press-down.
   **Built 14 Dec 2026** (it had shipped without them, so every phone said
   "Calendar couldn't load"): `data/section-menu.ts` (the server action) and
   `data/section-menu-reads.ts` (the reads). Never with the shell: on a phone
   they start once the shell is idle, again on an open or press-down when the
   copy is over a minute old, and each field keeps its last good value when a
   later read of it fails. Where each field comes from is in the reads file's
   header.
5. Swap the strip for the menu on the phone; update the phone docs.
