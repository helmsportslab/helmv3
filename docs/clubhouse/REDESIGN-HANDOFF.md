# GolfHelm redesign: hand-off for the other screens

Written 30 December 2026. Branch `agent/golfhelm-premium-ui` (Codex's redesign
at `16c5dbec`, current `main`, and the fixes on top).

## How to start

- Branch from `agent/golfhelm-premium-ui`, not from `main`. Do not push to that
  branch: it is still being worked on.
- No merge, no deploy and no preview deploy without Nick's yes.
- Do not change the database, auth, permissions, business logic, billing or
  settings as part of this redesign.

## The design guide

Follow `docs/design/DESIGN_GUIDE.md` (in PR #3309 until it merges). It is the
one design guide for Clubhouse: the must-meets come first, then Nick's newest
decision, then the guide, then today's tokens and tests. Older design documents
are history and do not limit a design.

## Who holds which files

Held by the current redesign work (Home, player statistics, Practice, the
Messages cards). Ask before editing:

- `src/clubhouse/screens/home/**`, `styles/home.css`
- `src/clubhouse/screens/practice/**`, `styles/practice*.css`
- The player statistics files in `src/clubhouse/screens/stats/` and
  `data/stats-player.ts`
- `styles/stats.css` and `styles/stats-redesign.css`. Team Stats uses them too.
- `styles/messages.css` and `screens/messages/**` (rail card fix)

Shared by every screen. Ask before editing, so two builders do not change one
file at once:

- Stylesheets: `styles/tokens.css`, `base.css`, `ui.css`, `controls.css`,
  `shell.css`, `top-bar.css`, `section-menu.css`, `bell-focus.css`, `motion.css`
- `src/clubhouse/ui/**`, `src/clubhouse/shell/**`, `src/clubhouse/lib/**`

Put a page's own rules in that page's stylesheet. A page stylesheet owns the
classes it starts a selector with (`scripts/clubhouse/css-owners.mjs`).

## What to reuse

- **Colour, type, radius, shadow, motion time:** start from today's `--ch-*`
  tokens. An approved design may change them or add to them, as tokens in
  `styles/tokens.css` so every screen moves together. Keep raw values out of
  page stylesheets. The shared page colour, card edge, corner and motion time
  values are waiting for Nick's Calendar pick, so leave those as they are until
  then.
  - Page and card: `--ch-workspace`, `--ch-card-bg`, `--ch-card-ring`
  - Text: `--ch-text-primary`, `--ch-text-secondary`, `--ch-text-tertiary`,
    `--ch-accent-ink`
  - Green feature card: `--ch-feature-bg` with `--ch-on-green-2` and
    `--ch-on-green-3`. Faded raw ivory fails contrast there.
  - Brass: `--ch-champagne-*`
  - Depth: `--ch-elevation-card`, `--ch-elevation-card-feature`,
    `--ch-selection-edge`
- **Cards and headings:** `ui/Surface` (`Surface`, `Inset`), `ui/Section`,
  `ui/Header` (`PageHeader`, `SectionHeader`, `EntityHeader`), `ui/PageHero`
- **Controls:** `ui/Button` (`Button`, `IconButton`), `ui/Segmented`
  (`Segmented`, `PillGroup`), `ui/DataTable`, `ui/Modal`, `ui/FormSheet`
- **States and lists:** `ui/States` (`EmptyState`, `Skeleton`, `SkelRows`),
  `ui/NoData`, `ui/ListPresence`
- **Charts:** `ui/charts/` (`Line`, `ChartTable`, `ChartText`, `ChartValues`)
- **Navigation:** `shell/` (`ClubhouseFrame`, `Sidebar`, `TopBar`,
  `SectionMenu`, `PhoneScreen`). No bottom tab bar.

## Look and behaviour

The guide decides. These are Nick's standing decisions and the guide's
must-meets that are easiest to miss.

- Forest green and brass. Today coach pages sit on a slightly warmer canvas than
  player pages (set in `tokens.css`), so always use the token.
- No thick left border on any card. No bottom tab bar on the phone.
- Text may sit straight on the page when it contrasts clearly with it (4.5:1, or
  3:1 for large text).
- Pop-ups show the screen with a blur behind. Glass only on floating parts.
- No feature flag on a redesign: it replaces the old page. Build only from what
  is really in the app.
- Under par is a gain (green). Comparisons are against the Tour, never a college
  division.
- Motion goes through tokens and `lib/motion.ts`. An approved design may change
  or add durations as tokens. Reduce Motion turns movement into a fade or stops
  it.
- Show only data the app has. A missing value reads as unavailable, never as
  zero.

## Mistakes already found, so they are not repeated

- A card with `overflow: hidden` inside a scrolling column shrinks and cuts its
  content. Give it `flex: none`.
- A segmented control must wrap its labels at large text sizes (see
  `styles/live.css`).

## Checks

```text
npm run typecheck
npm run clubhouse:css
npm run clubhouse:check            # regenerates docs/clubhouse/generated: do not commit those
npx vitest run src/clubhouse       # long: more than ten minutes
```

Screenshots come from the `clubhouse-quality.yml` workflow (`screens=true`),
which uses sample data. A new run on the same branch cancels the one in
progress.

Do not weaken, skip or delete a test. If a design change makes a test wrong,
update it on purpose and say so.

## Where Codex got to

Codex started these (partly done, not yet checked by eye): shell, coach page
headers, Home, Roster, Team Stats, player statistics, Calendar, Messages,
Settings, Qualifiers, Team Hub, Rounds, CoachHelm, Recruiting, Tournaments,
Practice.

Its notes for each are in `docs/clubhouse/pages/P0*/changes/2026-12-24-*.md`.

Codex never reached: sign-in and auth, Classes, live round entry, onboarding,
What's New.

Some of these are very light: Calendar (date controls only), Settings (value
wrapping), Team Stats (period labels and value tables), Recruiting (stage counts
and selection).

## Small fixes already made outside the held screens

A shared pass removed thick left edges, fixed contrast and cut-off content, and
evened out card depth on Calendar, CoachHelm, Qualifiers, Recruiting, Roster,
Rounds, Team Stats and live round entry. Start from these files as they are on
this branch.
