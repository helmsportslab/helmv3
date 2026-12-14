TITLE: Clubhouse · Team Hub (both, phone and desk): "Latest post" says "No announcements yet" while the Updates tile lists announcement updates
LABELS: clubhouse, kind:bug, product:golfhelm, role:player, role:coach, severity:p1, source:claude

## Where

- Production route: `/golf/dashboard/team-hub` (Home tab)
- Preview fixtures: `/clubhouse-preview/hub-player` and `/clubhouse-preview/hub`. **They do not reproduce this state**: the fixtures' announcements and updates agree (`src/clubhouse/preview/fixtures-hub.ts:116, 141`). Adding a fixture state is part of acceptance.
- Role: both (seen on the player's Hub in the 12-10 audit; the coach path has the same split)
- Viewport: phone 402 × 874 (WebKit, iPhone 17 Pro) and desk 1440 × 900 (Chromium)
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- player-desk-light: from the new fixture state, the Latest post tile reading "No announcements yet" beside the Updates tile listing announcement items, both outlined
- player-phone-light: the same two tiles stacked on the phone
No screenshot can be taken from the current fixtures; the 12-10 audit saw it on the staging demo team (evidence kept outside the repo).

## Steps to reproduce

1. On a team whose announcements are all marked `is_test = true` but whose notifications include those announcements (the 12-10 audit saw this on the staging demo team), open `/golf/dashboard/team-hub`.
2. Or, once added, open `/clubhouse-preview/hub-player?state=hiddenposts`.
3. Compare the Latest post tile with the Updates tile.

## Actual

The 12-10 audit reports: "Latest post: No announcements yet" sits above four announcements. Latest post shows "No announcements yet" and "Posts from your coaches show here." (player) while Updates lists announcement notifications.

## Expected

The two tiles agree. If Updates lists an announcement, Latest post shows a post (or says it did not load), never "No announcements yet". A coach or player told there are no posts while the next tile lists them cannot trust either tile.

## Measurements

- Updates rows shown: up to 6 (`hub.ts:366`).
- Test rows hidden from Latest post: up to 200 per table (`hub.ts:298`).

## Code

- Empty copy: `src/clubhouse/screens/hub/widgets.tsx:709-714`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/hub/widgets.tsx#L709-L714
- Featured post: `src/clubhouse/screens/hub/TeamHub.tsx:442`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/hub/TeamHub.tsx#L442
- Test rows read: `src/clubhouse/data/hub.ts:296-305`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/hub.ts#L296-L305
- Updates read unfiltered: `src/clubhouse/data/hub.ts:340` and `:364-377`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/hub.ts#L340 and https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/hub.ts#L364-L377
- Announcements filtered: player `hub.ts:396` (https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/hub.ts#L396), coach `hub.ts:482` (https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/hub.ts#L482)
- Tests to extend: `src/clubhouse/data/__tests__/hub-updates-team.test.ts`.

## Cause

Probable, not proven against the demo team's rows. Latest post reads the announcements table and removes every `golf_announcements.is_test = true` row (`without(…, hidden.announcements)`, `hub.ts:396` and `:482`). The Updates tile reads the bell's notifications (`getUnifiedNotifications`, `hub.ts:340`) and filters them only by team (`forTeam`, `:366`), never by `is_test` or by deleted announcements. On a team whose seeded posts are test rows, Latest post is empty while Updates lists their notifications.

## Proposed fix

Proposal:
- Filter Updates rows whose source is an announcement, task, document or trip against the same `hidden` sets, and drop notifications whose row no longer exists.
- Or, at least, derive the empty copy from both: if Updates holds announcement items and Latest post has none, show "Latest post didn't load" rather than "No announcements yet".
- First confirm on staging that the demo team's announcements are `is_test`.

## Acceptance criteria

- [ ] A fixture state (for example `hub-player?state=hiddenposts`) has `announcements.rows = []` and announcement-sourced `updates`, and draws the contradiction before the fix.
- [ ] After the fix, in that state, the two tiles agree (both empty, or Latest post says it did not load).
- [ ] A data test feeds `is_test` announcements plus their notifications and asserts Updates does not list them.
- [ ] Checked on the staging demo team at phone and desk.

## Verify

- `npm run test:file -- src/clubhouse/data/__tests__/hub-updates-team.test.ts`
- `npx playwright test -c playwright.clubhouse.config.ts`
- The new fixture state at 402 × 874 (WebKit) and 1440 × 900 (Chromium).

## Links

- `docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md` data bug DB2 (`widgets.tsx:711-712`), open.
- Tracking: ISSUE_TRACKING
