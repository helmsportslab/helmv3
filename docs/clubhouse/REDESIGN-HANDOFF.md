# GolfHelm redesign: hand-off for the other screens

Written 30 December 2026. Branch `agent/golfhelm-premium-ui` (Codex's redesign at `16c5dbec`, current `main`, and the fixes on top).

## How to start

- Branch from `agent/golfhelm-premium-ui`, not from `main`. Do not push to that branch: it is still being worked on.
- No merge, no deploy and no preview deploy without Nick's yes.
- Do not change the database, auth, permissions, business logic, billing or settings as part of this redesign.

## Who holds which files

Held by the current redesign work (Home, player statistics, Practice, the Messages cards). Ask before editing:

- `src/clubhouse/screens/home/**`, `styles/home.css`
- `src/clubhouse/screens/practice/**`, `styles/practice*.css`
- The player statistics files in `src/clubhouse/screens/stats/` and `data/stats-player.ts`
- `styles/stats.css` and `styles/stats-redesign.css`. Team Stats uses them too.
- `styles/messages.css` and `screens/messages/**` (rail card fix)

Shared by every screen. Ask before editing, so two builders do not change one file at once:

- Stylesheets: `styles/tokens.css`, `base.css`, `ui.css`, `controls.css`, `shell.css`, `top-bar.css`, `section-menu.css`, `bell-focus.css`, `motion.css`
- `src/clubhouse/ui/**`, `src/clubhouse/shell/**`, `src/clubhouse/lib/**`

Put a page's own rules in that page's stylesheet. A page stylesheet owns the classes it starts a selector with (`scripts/clubhouse/css-owners.mjs`).

## What to reuse

- **Colour, type, radius, shadow:** the `--ch-*` tokens. Never write a hex value in a page stylesheet.
  - Page and card: `--ch-workspace`, `--ch-card-bg`, `--ch-card-ring`
  - Text: `--ch-text-primary`, `--ch-text-secondary`, `--ch-text-tertiary`, `--ch-accent-ink`
  - Green feature card: `--ch-feature-bg` with `--ch-on-green-2` and `--ch-on-green-3`. Faded raw ivory fails contrast there.
  - Brass: `--ch-champagne-*`, for hairlines and attention only
  - Depth: `--ch-elevation-card`, `--ch-elevation-card-feature`, `--ch-selection-edge`
- **Cards and headings:** `ui/Surface` (`Surface`, `Inset`), `ui/Section`, `ui/Header` (`PageHeader`, `SectionHeader`, `EntityHeader`), `ui/PageHero`
- **Controls:** `ui/Button` (`Button`, `IconButton`), `ui/Segmented` (`Segmented`, `PillGroup`), `ui/DataTable`, `ui/Modal`, `ui/FormSheet`
- **States and lists:** `ui/States` (`EmptyState`, `Skeleton`, `SkelRows`), `ui/NoData`, `ui/ListPresence`
- **Charts:** `ui/charts/` (`Line`, `ChartTable`, `ChartText`, `ChartValues`)
- **Navigation:** `shell/` (`ClubhouseFrame`, `Sidebar`, `TopBar`, `SectionMenu`, `PhoneScreen`). No bottom tab bar.

## Look and behaviour

- Forest green and brass on near-neutral surfaces. Coach pages currently sit on a slightly warmer canvas than player pages (set in `tokens.css`), so always use the token.
- Fine 1px edges and a short contact shadow. No thick left border on any card.
- Page titles and section labels sit on the canvas, not in boxes.
- One primary action per view. Blur and glass only on floating things.
- Under par is a gain (green). Comparisons are against the Tour, never a college division.
- Motion uses the existing tokens and `lib/motion.ts`. See `DESIGN_RULES.md`. Do not add new durations.
- Show only data the app has. A missing value reads as unavailable, never as zero.

## Mistakes already found, so they are not repeated

- A card with `overflow: hidden` inside a scrolling column shrinks and cuts its content. Give it `flex: none`.
- A segmented control must wrap its labels at large text sizes (see `styles/live.css`).

## Checks

```
npm run typecheck
npm run clubhouse:css
npm run clubhouse:check            # regenerates docs/clubhouse/generated: do not commit those
npx vitest run src/clubhouse       # long: more than ten minutes
```

Screenshots come from the `clubhouse-quality.yml` workflow (`screens=true`), which uses sample data. A new run on the same branch cancels the one in progress.

Do not weaken, skip or delete a test. If a design change makes a test wrong, update it on purpose and say so.

## Where Codex got to

Codex started these (partly done, not yet checked by eye): shell, coach page headers, Home, Roster, Team Stats, player statistics, Calendar, Messages, Settings, Qualifiers, Team Hub, Rounds, CoachHelm, Recruiting, Tournaments, Practice.

Its notes for each are in `docs/clubhouse/pages/P0*/changes/2026-12-24-*.md`.

Codex never reached: sign-in and auth, Classes, live round entry, onboarding, What's New.

Some of these are very light: Calendar (date controls only), Settings (value wrapping), Team Stats (period labels and value tables), Recruiting (stage counts and selection).

## Small fixes already made outside the held screens

A shared pass removed thick left edges, fixed contrast and cut-off content, and evened out card depth on Calendar, CoachHelm, Qualifiers, Recruiting, Roster, Rounds, Team Stats and live round entry. Start from these files as they are on this branch.
