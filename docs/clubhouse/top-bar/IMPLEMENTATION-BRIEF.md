# Top bar: implementation brief

For the session that builds Nick's top bar picks of 2026-12-13. Read
[README.md](README.md) first, then this, then
SPEC, MOTION and PLACEMENT as each part needs them. The prototype is the source
of truth for look and feel; SPEC is
the source of truth for numbers. Where they differ, SPEC wins and the difference
is a bug to report.

## What Nick decided

- Desktop: option 2, Team switcher. Brass Glyph and team name at the top of the
  sidebar. "Keep it in the sidebar"
  (2026-12-13) settles where the team name lives.
- iPhone: Two groups top bar. Tabs and the section menu stay exactly as they are
  on `main`.
- Desktop search and notifications open over a blurred app as glass panels.
- Logo: the brass Glyph (the ball-wheel mark only),
  [components/HelmGlyph.tsx](components/HelmGlyph.tsx).

## Visual language

- The Dec 12 brief says "no gloss, glass or sheen". **The desktop search and
  Bell panels are Nick's explicit
  exception**, for those two overlays and desktop only. Even there: no sheen, no
  moving highlight, no gradient
  shine. Everything else, phone included, stays flat.
- Accessibility floors still hold inside the glass: text contrast per SPEC
  section 6 (measured worst case, glass over
  the dark green frame), 44pt targets, nothing under 11pt, visible focus rings.
- Use the tokens in
  [components/tokens-proposed.css](components/tokens-proposed.css) by name. Add
  them to
  `src/clubhouse/tokens.css` once; no one-off hex values in components.

## Build order

One PR per part, in this order. Each part ships behind its own flag, off.

| Part | What | Flag | Main files (see PLACEMENT.md) |
| --- | --- | --- | --- |
| A | Desktop Team switcher and brass Glyph | `clubhouse_topbar_team_switcher` | `HelmGlyph.tsx` (new), `Sidebar.tsx` brand slot, Team group head, `top-bar.css` rules |
| B | iPhone Two groups top bar | `clubhouse_topbar_phone_groups` | `TopBar.tsx` phone branch, `section-menu.css` ~487-512, `phone-top-bar.css` rules |
| C0 | Blur layer shared by C and D | (comes with C or D) | `ClubhouseShell.tsx` app root class, `glass.css` scrim and `.chg-blurred` |
| C | Glass search | `clubhouse_glass_search` | `SearchPill.tsx`, `CommandLayer.tsx`, `Palette.tsx`, `glass.css` |
| D | Glass Bell (desktop) | `clubhouse_glass_bell` | `Bell.tsx` desktop popover, `BellFocus.tsx`, `BellCards.tsx`, `glass.css` |

Build C0 with whichever of C or D lands first; the second reuses it. Phone
search and the phone Bell sheet do not
change in any part.

## Flags

- Add each flag to `config/feature-flags.yml`, then run `npm run flags:generate`
  and commit
  `src/lib/flags/registry.generated.ts`. `npm run flags:check` must pass.
- Fields for each: `type: release`, `status: active`, `default: false`,
  `environment` false in production, preview
  and development, `kill_switch_behavior: null`, `owner: nick`, `created_at` the
  day you add it, `expires_at` 60
  days later, and a `cleanup_plan` that says: remove the flag and the old code
  path once Nick has had it on in
  production for two weeks.
- `isFlagEnabled()` is server-only. Read it in the server layout and pass a
  boolean prop down. With the flag off,
  the shell must render exactly what `main` renders today (check with the before
  frames).
- **Never turn a flag on in any environment.** The registry header lets agents
  flip flags under an ADR; Nick's rule
  for Clubhouse is stricter: he turns them on. Preview checks use a local
  override, not the registry.

## Data contract

The screens use sample content. The build shows only real data. When a value is
missing, hide the row or the stat;
never show a placeholder, a zero that means "unknown", or an invented number.

- **Team switcher:** team and school name from the session's team. The switch
  lists only teams the user belongs to.
  One team: no chevron, not a button.
- **Search, empty state:** Jump to tiles are real pages for the role
  (`commands.ts`). Recent comes from
  `recent.ts` (per device). Ask CoachHelm opens the existing Ask sheet with the
  typed text.
- **Search, results:** people from `people.ts`, pages and actions from
  `commands.ts`, ranked by `rank.ts`. Keep
  today's ranking; only the look changes.
- **Top hit card:** a person's averages and "Last 5" only from existing reads
  (`player-figures.ts`
  `loadPlayersFigures`, `round-history.ts`). If the read is slow, show the card
  without stats rather than wait. If
  there is no read for a stat, leave it off the card. Do not add new database
  queries in this work; list any read you
  wished you had in the PR body.
- **Rounds group:** only if an existing rounds read (`rounds.ts`,
  `team-rounds.ts`) can answer by name within the
  search budget. Otherwise leave the group out.
- **Bell:** the existing queue and words (`bell-briefing.ts`, `bell-preview.ts`,
  unified notifications). Clear and
  Keep until tomorrow use today's actions. No new kinds, no migration. The held
  migration
  `20261212150000_golf_bell_card_data_and_keep.sql` stays held.
- **CoachHelm card in the Bell:** only real CoachHelm notifications. No card
  when there are none.

## Keyboard and focus

- ⌘K (Ctrl+K off Mac) opens search from anywhere; the field click opens it too.
  Esc closes. Arrows move, Enter
  opens, Tab stays inside the panel.
- Bell, one at a time: ← clear, → keep until tomorrow, Space more, Enter opens
  the item (the prototype's Enter
  clears; the build opens). Esc closes.
- Focus is trapped in the open panel and goes back to the button that opened it
  on close. The blurred app is
  `inert` while a panel is open.

## Tests

Add with each part:

- Flag off renders today's markup; flag on renders the new one (unit, per part).
- Keyboard map above, including Esc, Tab trap and focus return (component tests
  next to `command/__tests__`).
- Reduce Motion: 150ms fade, no slide or scale. Reduce Transparency: solid
  panels, no blur.
- Missing data hides rows and stats (top hit with no figures, Bell with no
  CoachHelm items).
- Contrast: a test that reads the glass tokens and asserts the ratios in SPEC
  section 6.
- Hit areas: every control in the top bar and panels is at least 44 x 44.
- `npm run flags:check`, typecheck, lint and the existing Clubhouse suites stay
  green.

## Frame checklist

Before asking for review on each part, shoot these from the preview routes with
the flag on locally and compare
side by side with the matching file in `screens/` and with the prototype. Put
the pairs in the PR body.

| Part | Frames |
| --- | --- |
| A | `d-rest`, `d-rest-dark` (1440), `d-home-1280`; folded rail; one-team account |
| B | `i-home`, `i-home-dark`, `i-roster`, `i-menu` (390 x 844); `i-before` with the flag off |
| C | `s-open`, `s-open-dark`, `s-typing`, `s-results`, `s-results-dark`, `s-none`, `s-loading` |
| D | `b-focus`, `b-focus-dark`, `b-more`, `b-list`, `b-list-dark`, `b-done`, `b-loading`, `b-empty` |

Also shoot each panel with Reduce Motion and Reduce Transparency on. Check blur
on a real Mac in Safari and Chrome:
the frames here come from WebKitGTK, where `backdrop-filter` does not paint,
which is why SPEC blurs the app root.

## How to work

- Branch per part from the latest `main`. Draft PR first; mark ready only when
  the frame pairs and tests are in.
- Do not merge, deploy, apply migrations or turn on flags. Nick does those.
- If something in SPEC cannot be built as written, build the closest thing, and
  list the difference in the PR body
  with a frame.

## Report to Nick

Per part: what was built, the frame pairs, what differs from the prototype and
why, and what needs his yes (turning
the flag on, any data read that is missing).
