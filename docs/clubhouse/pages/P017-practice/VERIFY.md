# P017 — Practice: verification

## Current verification status

```text
Status:    partial. Unit and component tests exist (manifest implementation.tests);
           no real-iPhone pass; no print from Safari to paper or PDF
Commit/PR: registered in the docs PR that added this page
Date:      2026-11-17 (registration); the build was captured 10 to 13 Nov 2026
```

## Automated tests

The page's tests are listed in its manifest. The ones that force the catalog
rows: `src/clubhouse/__tests__/practice-screens.test.tsx` (CH-13080 to CH-13084,
CH-13180, CH-13181, CH-13395 to CH-13397, CH-13580 to CH-13582, CH-13895,
CH-13896), `practice-part-failed.test.tsx` (CH-13286) and the screens'
`section-boundaries.test.tsx` (CH-13204). This registration changed no code and
ran none of them.

## Screenshots

Evidence log. The images stay in `.helm/screenshots/clubhouse/` (never
committed) and travel in the PR description; this table is the committed record
of them. One row per file; the label is the file's basename, named by
`npm run clubhouse:shots -- name` (convention: `.claude/rules/clubhouse.md`).
Phase is before, after, baseline or evidence.

| Label | Phase | Commit | What it shows |
| --- | --- | --- | --- |
| `P017__block-sheet__coach__1440__new-stations-split__after__c46ad91.png` | after | c46ad91 | block-sheet (coach), 1440px, new-stations-split |
| `P017__block-sheet__coach__390__new-team-block__after__c46ad91.png` | after | c46ad91 | block-sheet (coach), 390px, new-team-block |
| `P017__builder__coach__1440__review-delete-draft__after__c46ad91.png` | after | c46ad91 | builder (coach), 1440px, review-delete-draft |
| `P017__builder__coach__390__blank__after__c46ad91.png` | after | c46ad91 | builder (coach), 390px, blank |
| `P017__new-plan__coach__390__repeat-default__after__c46ad91.png` | after | c46ad91 | new-plan (coach), 390px, repeat-default |

## RD-001 call sheet: acceptance checks

Branch `claude/rd-001-practice-plan`, 17 Dec 2026. Screenshots are WebKit
(Playwright 1.63) from
`/clubhouse-preview/coachhelm-practice-builder?state=`, at 390×844 and 1440×900,
one pass at 402×874, and
dark mode at 390; they travel in the PR beside the package pictures. Tier W
only: no real Safari or iPhone pass.

| Id | Check | Proved by |
| --- | --- | --- |
| A-1 | Phone bar: only Back "Practice" on the left (44 pt tall, full label); no section menu or dot, on the builder only | WebKit 390, `state=loaded`: `.ch-menubtn` display none, Back 90×44; screenshot |
| A-2 | Phone title is a large title, wraps, never truncated | `session-header.test.tsx`; WebKit 390 `state=long` (four lines, whole) |
| A-3 | Tap the title to edit in place (80 characters); empty reverts with the line | `session-header.test.tsx`, `call-sheet.test.tsx` |
| A-4 | Focus and Place rows open their sheets and save through autosave | `session-header.test.tsx` |
| A-5 | No step control; every save sends `step: 'blocks'` | `builder-model.test.ts`, `useAutosave-audit.test.tsx` |
| A-6 | Phone bar right: More, then Publish, the only filled button; Print is in More | `publish-bar.test.tsx`; WebKit 390 `state=more` |
| A-7 | One tap starts the 5 s hold (`PUBLISH_HOLD_MS`) with Undo; no confirm; Undo sends nothing | `publish-bar.test.tsx`, `practice-screens.test.tsx` (CH-13081) |
| A-8 | After the hold the coach stays; Published, then Republish after an edit | `publish-bar.test.tsx`; WebKit `state=sent` at 390 and 1440 |
| A-9 | Republish notice lists the changes with Tell players what changed; wording-only says so | `builder-notice.test.tsx`, `builder-republish.test.ts`; WebKit `state=republish` |
| A-10 | Save state is one caption; at 390×844 `state=loaded` the call sheet card's top is 296 and its first block row's top is 389 | Measured 17 Dec 2026 in WebKit and Chromium (same numbers): card 296 (limit 300), first row 389 |
| A-11 | One block opens one editor: sheet on a phone, inspector on a desk | `block-editor.test.tsx`, `block-sheet.test.tsx` |
| A-12 | Stations groups are one switch row, the split written out under it ("Split from saved groups", A_p_edit); with no groups it is off and turning it on splits 9 players into 3 groups | `block-editor.test.tsx`, `block-sheet.test.tsx` |
| A-12b | Stations Length chips (30 min to 1 h 30 min, Other) set the length and the turns that fit follow ("3 turns fill the hour"); a length the turns can't fill comes back shorter and says so; Turns are 15, 20, 30 min; Who goes where is a row a turn, a column a group | `block-editor.test.tsx`, `builder-model.test.ts` |
| A-12c | Day and time: "Move the calendar event too" switch, on by default; off saves the plan's own time and leaves the calendar event (O-2); before 20261217200000 is applied, off holds Save with one line | `time-sheet.test.tsx`, `golf_practice_plan_own_time.sql` |
| A-12d | "Ask CoachHelm to change it" under the plan opens the CoachHelm box (phone sheet, desk tab) | WebKit 390 and 1440 `state=loaded` |
| A-13 | A drill picked from a block's Drill row lands on that block; CH-13180 can't appear | `block-sheet.test.tsx`, `practice-screens.test.tsx` |
| A-14 | Problems on their rows (icon and words); "Fix N things before publishing" with Show | `call-sheet.test.tsx`, `builder-notice.test.tsx`; WebKit `state=errors` at 390 and 1440 |
| A-15 | The rain layout is checked too and counts in the notice | `call-sheet-model.test.ts` (validateBoth), `rain-plan-control.test.tsx` |
| A-16 | Sheet fields: one inset style, rings fully visible, no shadow under controls; scoped `.ch-prb-` | WebKit 390 `state=course`, `stations`, `team`; `npm run clubhouse:sheets-audit` |
| A-17 | Labels footnote in the secondary ink; values body in the primary ink | `craft-pass.test.tsx`, `group-tones-css.test.ts`; screenshots |
| A-18 | Team sheet fits its content; Stations grows to 92% and scrolls inside | `block-sheet.test.tsx`; WebKit 390 `state=team`, `stations` |
| A-19 | Length chips from `lengthChipsFor`; Other gives 5 to 360 in 5s | `call-sheet-model.test.ts`, `block-editor.test.tsx` |
| A-20 | Reorder: long press and drag (phone), grip (desk), Move up and Move down, Alt+Arrow; FLIP | `call-sheet.test.tsx`, `practice-plan-keyboards.test.tsx` |
| A-21 | Day and time: one sheet; Save moves the calendar event once, with the line | `time-sheet.test.tsx`, `time-popover.test.tsx` |
| A-22 | Session bar: On time, N min left, N min over, with Ends; tone segments; over draws past the marker | `call-sheet-model.test.ts` (barState), `call-sheet.test.tsx`; WebKit `state=many` |
| A-23 | One notice at a time, by priority | `call-sheet-model.test.ts` (pickNotice), `practice-states.test.tsx` |
| A-24 | Empty plan: Add a warm-up, Start from last `<weekday>`, CoachHelm link | `call-sheet.test.tsx`; WebKit `state=empty` at 390 and 1440 |
| A-25 | Desk: one frame (rail, call sheet, inspector), Plan details when nothing is selected | `call-sheet.test.tsx`, `chrome.tsx` harness; WebKit 1440 every state |
| A-26 | Desk header: large editable title; Publish the one filled button; Preview as a player opens the player view | `publish-bar.test.tsx`, `player-preview.test.tsx`; WebKit 1440 `state=loaded` |
| A-27 | Dark mode and Increase Contrast on tokens; text 4.5:1, controls 3:1 | `npm run clubhouse:raw-values`, `npm run clubhouse:token-refs`; contrast pass in the PR; WebKit 390 dark |
| A-28 | XXL Text Size: nothing truncates; rows stack at 1.6 and up | `call-sheet.test.tsx`; WebKit 390 `state=bigtype` (XXL, scale 1.353) |
| A-29 | Loading: static skeleton after 150 ms, at least 300 ms, matching the call sheet | `skeleton-mirror.test.tsx`; WebKit `state=loading` at 390 and 1440 |
| A-30 | Didn't load, offline, didn't save and stale each show their notice with a way out | `autosave-failure.test.tsx`, `practice-states.test.tsx`; WebKit `state=notloaded`, `offline`, `failed`, `stale` |
| A-31 | Rain plan: on copies with new ids; edits stay apart; off blocked while active | `rain-plan-control.test.tsx`, `call-sheet-model.test.ts`; WebKit `state=rain` |
| A-32 | Motion on the Clubhouse scale; Reduce Motion is a 180 ms fade; the hold reads "Undo (N)" | `call-sheet.test.tsx`, `builder-notice.test.tsx`. Not done: a screen recording at Nick's phone size |
| A-33 | Leaving with unsaved changes or suggestions asks first; otherwise Back goes to Practice | `leave-guard.test.tsx` |
| A-34 | Practice tabs untouched | `git diff --stat main` shows no change to `PracticeTabs.tsx` |

## Open verification gaps

- 1 Dec 2026 home and library pass: before and after captures (Playwright
  WebKit, 390 and 1440, preview fixtures)
  are in `~/helm-audit-runs/2026-12-01-practice-home-library/` and travel in the
  PR; they were not filed with
  `clubhouse:shots`, so they have no rows above. Not done: real Safari, the
  iPhone, a signed-in staging pass.

- The 10 to 11 Nov captures (GAP.md) were never filed with `clubhouse:shots`, so
  this log has no rows; none are invented.
- Not captured or not done: a print from Safari to paper or its own PDF; "Save
  as PDF" file never opened; a real-iPhone pass; the owner's review.
