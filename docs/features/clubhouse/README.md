# Clubhouse (GolfHelm UI)
Status: current. Behavior lives in the Clubhouse page docs linked below; this hub only routes. Owner: Nick.

## Purpose and roles
Every GolfHelm coach and player screen: shell, navigation, sign-in room, phone and desktop layouts.

## Observable behavior
Written down and approved in the Clubhouse page docs. Read these, not this file:

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P001 — Shell | [page docs](../../../docs/clubhouse/pages/P001-shell/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/shell.md) | [manifest](../../../config/clubhouse/pages/P001-shell.json) (8 actions) |
| P002 — Home | [page docs](../../../docs/clubhouse/pages/P002-home/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/home.md) | [manifest](../../../config/clubhouse/pages/P002-home.json) (22 actions) |
| P003 — Roster | [page docs](../../../docs/clubhouse/pages/P003-roster/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/roster.md) | [manifest](../../../config/clubhouse/pages/P003-roster.json) (18 actions) |
| P004 — Stats (team) | [page docs](../../../docs/clubhouse/pages/P004-stats-team/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/stats-team.md) | [manifest](../../../config/clubhouse/pages/P004-stats-team.json) (5 actions) |
| P005 — Stats (player) | [page docs](../../../docs/clubhouse/pages/P005-stats-player/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/stats-player.md) | [manifest](../../../config/clubhouse/pages/P005-stats-player.json) (9 actions) |
| P006 — Calendar | [page docs](../../../docs/clubhouse/pages/P006-calendar/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/calendar.md) | [manifest](../../../config/clubhouse/pages/P006-calendar.json) (28 actions) |
| P007 — Messages | [page docs](../../../docs/clubhouse/pages/P007-messages/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/messages.md) | [manifest](../../../config/clubhouse/pages/P007-messages.json) (20 actions) |
| P008 — Settings | [page docs](../../../docs/clubhouse/pages/P008-settings/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/settings.md) | [manifest](../../../config/clubhouse/pages/P008-settings.json) (29 actions) |
| P009 — Qualifiers | [page docs](../../../docs/clubhouse/pages/P009-qualifiers/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/qualifiers.md) | [manifest](../../../config/clubhouse/pages/P009-qualifiers.json) (17 actions) |
| P010 — Team Hub | [page docs](../../../docs/clubhouse/pages/P010-hub/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/hub.md) | [manifest](../../../config/clubhouse/pages/P010-hub.json) (14 actions) |
| P011 — Rounds | [page docs](../../../docs/clubhouse/pages/P011-rounds/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/rounds.md) | [manifest](../../../config/clubhouse/pages/P011-rounds.json) (11 actions) |
| P012 — Classes | [page docs](../../../docs/clubhouse/pages/P012-classes/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/classes.md) | [manifest](../../../config/clubhouse/pages/P012-classes.json) (6 actions) |
| P013 — CoachHelm | [page docs](../../../docs/clubhouse/pages/P013-coachhelm/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/coachhelm.md) | [manifest](../../../config/clubhouse/pages/P013-coachhelm.json) (5 actions) |
| P014 — Recruiting | [page docs](../../../docs/clubhouse/pages/P014-recruiting/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/recruiting.md) | [manifest](../../../config/clubhouse/pages/P014-recruiting.json) (9 actions) |
| P015 — Auth | [page docs](../../../docs/clubhouse/pages/P015-auth/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/auth.md) | [manifest](../../../config/clubhouse/pages/P015-auth.json) (3 actions) |
| P016 — Tournaments | [page docs](../../../docs/clubhouse/pages/P016-tournaments/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/tournaments.md) | [manifest](../../../config/clubhouse/pages/P016-tournaments.json) (16 actions) |
| P017 — Practice | [page docs](../../../docs/clubhouse/pages/P017-practice/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/practice.md) | [manifest](../../../config/clubhouse/pages/P017-practice.json) (13 actions) |

## Implementation pointers
- Tree guide: `src/clubhouse/AGENTS.md`. Who gets Clubhouse: `src/clubhouse/gate.ts`.
- Routes `src/clubhouse/routes/*.tsx`, mounted by `src/app/golf/(dashboard)/dashboard/**/page.tsx`.
- Screens `src/clubhouse/screens/<feature>/`, primitives `src/clubhouse/ui/`, shell `src/clubhouse/shell/`.
- Tokens `src/clubhouse/styles/tokens.css`; preview fixtures `src/app/clubhouse-preview/`.

## Shared references
- Design language `design/refresh/DESIGN_LANGUAGE.md`; per page `docs/clubhouse/pages/P001-shell` … `P017-practice`.
- State and open decisions `docs/clubhouse/STATUS.md`; phone `docs/clubhouse/MOBILE.md`.

## Verification
`npm run clubhouse:check`; the `ux-check` skill; Playwright suites in `playwright.clubhouse.config.ts`.
In the iPhone app, signed in on staging: `tools/ios/bin/helm-ios signed-in` (screenshots of the main player screens in
light, dark, the largest text size, Bold Text, Increase Contrast and Reduce Transparency, and the XCUITest accessibility
audit; `tools/ios/README.md`).

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
- 12 Dec 2026, first signed-in iPhone pass: under Reduce Transparency iOS 26's scroll edge effect painted the canvas over
  the green bar behind the status bar (now off in `GolfBridgeViewController`); the skip link's landmark is hidden on a
  phone (VoiceOver read it first on every page); the toast region is "Notifications" on a phone, not "Notifications
  alt+T"; the offline page (`public/offline.html`) moved from the Fairway palette to Clubhouse's.
- 12 Dec 2026, second iPhone pass (every switcher screen, player and coach): Calendar's List with only earlier days says
  "Nothing coming up" under its fold instead of a blank page (F22 kept); Messages' Acknowledge and Open reach 44 to a
  finger, the acknowledgement body follows Text Size with its title (NA-9), and a pinned face's bubble keeps the XXL cap;
  "Add to calendar app" is a calendar-sync glyph, not RSS; the CoachHelm hole's scenery is hidden from VoiceOver (seven
  unnamed images); the Qualifiers filter sizes its options from their labels so "Concluded 2" fits at AX sizes. Open,
  for the owner: past XXL, reading text outgrows the titles capped at XXL (NA-9); the bell's badge sits on the key's
  corner, not the glyph's (R-4, finding 29); page heads differ between screens.
