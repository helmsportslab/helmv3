TITLE: Clubhouse · Settings Team and Join team (both, phone and desk): the free-text season ("2025-26") is still shown
LABELS: clubhouse, kind:bug, product:golfhelm, role:coach, role:player, severity:p2, source:claude

## Where

- Production routes: `/golf/dashboard/settings` (Team section, coach) and the join-team confirm screen (`/golf/join`, `/golf/join/[code]`, player)
- Preview fixture: `/clubhouse-preview/settings?section=team` (coach). The fixture's team season is not known to hold a stale value; a fixture with `team.season: '2025-26'` is part of acceptance. The join card has no fixture named in `e2e/clubhouse-ui-check/screens.ts`.
- Role: coach (Settings field), player (join card)
- Viewport: phone 402 × 874 (WebKit) and desk 1440 × 900 (Chromium)
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: Settings → Team with the Season field reading "2025-26" (from the new fixture), outlined, beside the eyebrow that reads the computed season
- player-phone-light: the join confirm card's line "<program> · <place> · 2025-26", outlined

## Steps to reproduce

1. On a team whose `golf_teams.season` was typed as "2025-26", open Settings → Team as the coach.
2. Read the eyebrow and the Season field.
3. As a player, open that team's join link and read the confirm card.

## Actual

The Settings eyebrow shows the computed season (fixed in #2827), but the Team form's Season field still shows the stored free text, and the join card shows it too. On 12 Dec 2026 the computed season is 2026-27.

## Expected

Every place that shows the season shows the computed label (`currentSeasonLabel`, which turns over on 1 August in the team's zone), as Roster, Team Hub, Stats and the Settings eyebrow already do. `season.ts:101-104` states the rule: "Computed, never the free-text `golf_teams.season`."

## Measurements

- Places still reading `golf_teams.season`: 2 (Settings Team field, join card).

## Code

- `src/clubhouse/screens/settings/Team.tsx:89`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/Team.tsx#L89
- `src/clubhouse/data/settings.ts:237-244` (loads `t.season`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/settings.ts#L237-L244
- `src/clubhouse/screens/auth/join-team-state.ts:10-15` (`teamPlace`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/auth/join-team-state.ts#L10-L15
- The rule and the computed label: `src/clubhouse/data/season.ts:94-107`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/season.ts#L94-L107
- The fixed eyebrow, for reference: `src/clubhouse/screens/settings/SettingsView.tsx:167`, `src/clubhouse/data/settings.ts:230`
- Tests: `src/clubhouse/__tests__/settings.test.tsx`, `src/clubhouse/__tests__/auth-join.test.tsx`.

## Cause

#2827 moved the eyebrow to `currentSeasonLabel` but left the editable field and the join card on the stored column.

## Proposed fix

Proposal:
- Drop the free-text Season field, or make it read-only and show the computed label.
- Use `currentSeasonLabel` (with the team zone where it is known) in `teamPlace`.
- Later, a cleanup so `golf_teams.season` is not shown anywhere. Dropping the editable field changes what a coach can set; say so in the PR for Nick (the 12-10 audit notes owner sign-off is still pending for DB4).

## Acceptance criteria

- [ ] A Settings fixture with `team.season: '2025-26'` shows the computed season, not "2025-26", in the Team section.
- [ ] `teamPlace` returns the computed season for a team whose stored season is "2025-26" (unit test in `auth-join.test.tsx`).
- [ ] No screen in `src/clubhouse` renders `golf_teams.season` directly (grep in the PR).

## Verify

- `npm run test:file -- src/clubhouse/__tests__/settings.test.tsx src/clubhouse/__tests__/auth-join.test.tsx`
- `/clubhouse-preview/settings?section=team` at 402 × 874 (WebKit) and 1440 × 900 (Chromium).

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` data bug DB4 (eyebrow closed in code by the P008 season-and-placeholders note; these two leftovers were not covered).
- Tracking: ISSUE_TRACKING
