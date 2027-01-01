# P009 — Qualifiers: wiring map

<!-- clubhouse:release-audit:start -->
## Current ownership audit — 2026-10-06

Root: `src/clubhouse/screens/qualifiers`. The AST inventory found 15 source
files, 10 overlay/control sites and 0 motion nodes. Qualifier
list/detail/create/edit, selections and live standings.

Exact call sites, direct package imports, responsive styles and mapped tests
are in the [all-page audit](../../ALL_PAGE_AUDIT.md#p009-qualifiers). Shared
Modal/Menu/PhoneScreen owners and shell behavior are audited once there;
counts include wrappers rather than unique popups.
<!-- clubhouse:release-audit:end -->

## Entry point

```text
Routes:                  /golf/dashboard/qualifiers, /qualifiers/new, /qualifiers/[id], /qualifiers/[id]/edit,
                         /qualifiers/[id]/selection; /golf/dashboard/my-qualifiers redirects to
                         /golf/dashboard/qualifiers (retired 2026-11-11; since 2026-11-14 a redirect in
                         next.config.mjs, and my-qualifiers/page.tsx is deleted)
Pages:                   src/app/golf/(dashboard)/dashboard/qualifiers/**/page.tsx (session -> ClubhouseQualifiersRoute;
                         the flag, the Fairway branch and the selection page's hand-off to the CoachHelm qualifying
                         workspace were removed on 2026-11-14, #2527)
Clubhouse route adapter: src/clubhouse/routes/qualifiers.tsx ClubhouseQualifiersRoute({ view, id })
                         (views: list, detail, new, edit, selection; no session -> nothing;
                         no team -> QualifiersNoTeam, CH-09309; a player on new/edit/selection -> CoachOnly, CH-09311;
                         a bad or other-team id -> NotFound, CH-09310; a failed selection read -> CH-09218)
Server loaders:          src/clubhouse/data/qualifiers.ts loadQualifierList, loadQualifierDetail, loadQualifierForm,
                         loadQualifierSelection (each read that fails logs through chLogServer('qualifiers', …)).
                         loadQualifierDetail returns the core (the qualifier, its entries, rounds, squad and pick notes: what the
                         standings, facts and squad need) and `secondary`, a promise that never rejects (the round courses with
                         their tees and pars, and the scorecards; each has its own failure flag). The route passes the core as
                         `data` and the promise as `secondary`; the sections read it through `Streamed` (streamed.tsx).
Screens:                 src/clubhouse/screens/qualifiers/ QualifiersList, QualifierDetail (+ QualifierSections,
                         QualifierDetailPhone, streamed.tsx), QualifierForm (+ CoursePicker), QualifierSelection
Skeletons:               QualifiersSkeleton.tsx: QualifiersSkeleton (CH-09401), QualifierDetailSkeleton (CH-09402),
                         QualifierFormSkeleton (CH-09403), each loading.tsx rendering its own (ClubhouseSwitch was
                         deleted).
                         QualifierSelectionSkeleton (CH-09409) for [id]/selection.
                         qualifiers, [id], new, [id]/edit and [id]/selection each have a loading.tsx.
                         The role's own parts come from the shell's role (useClubhouseRole): SkeletonCoachActions.tsx
                         (a qualifier's coach actions) and SkeletonListParts.tsx (the list's Create action, its lede
                         sentence from model.ts listLede, by role, and a player's Mine lines).
                         (my-qualifiers/loading.tsx, which held the list's skeleton while the address redirected, went
                         with the page on 2026-11-14.)
                         The phone skeletons draw the pages' own sentences from model.ts: listLede, FORM_LEDE,
                         FORM_HELP and stageNoteText, which QualifiersList, QualifierForm and QualifierSelection
                         render too.
                         SkeletonWords.tsx (2026-12-30) draws a word still being read as the loaded markup with a
                         bar over it, so each height is the finished page's. The steps come from model.ts STAGES.
State words:             model.ts stateOf, over lib/event-state.ts: Upcoming, Today, Live, Needs closing (a player:
                         Not final yet), Finished. What it waits on ("Waiting on 11 rounds") stands beside the word.
Widgets (2027-01-01):    QualifierWidgets.tsx, off `brief` (brief.ts briefOf, built per qualifier in loadQualifierList and by
                         DetailWidgets.tsx from the core's own board). Coach only: who owes rounds, whose low round, the
                         confirmed squads (data/qualifiers.ts readSquads). A player: their own gap, rounds and finishes.
                         Styles: styles/qualifier-widgets.css. Crash codes CH-09228 (highlights), CH-09229 (rounds).
Course list length:      model.ts COURSES_READ (50), read by writes.ts; the picker says when a list may be cut short.
```

## End-to-end graph

```text
UI (QualifiersList, QualifierDetail / QualifierDetailPhone, QualifierForm, QualifierSelection with PickDialog, CoursePicker)
↓
Action: useAction(name, run, copy) in the screen (offline refusal CH-1903, slow notice CH-1902, chReport, toast + haptic,
        Retry re-runs the same action, so each action holds its own follow-up: state, router.push, router.refresh)
↓
Client writes: src/clubhouse/screens/qualifiers/writes.ts (LIVE_WRITES, LIVE_SELECTION_WRITES; one interface,
               faked whole in tests)
↓
Server actions: src/app/golf/actions/qualifier-actions.ts (split out of golf.ts on 2026-10-08, #2176), qualifier-setup.ts
                (HELD gate), qualifier-rules.ts, qualifier-exemptions.ts, v3/qualifying.ts, course-library.ts
↓
Data: golf_qualifiers, golf_qualifier_entries, golf_qualifier_round_courses, golf_qualifier_selections,
      golf_rounds, golf_holes, golf_team_members, golf_courses, golf_course_tees, golf_team_saved_courses
      (the detail reads them in two waves: the qualifier, then entries, rounds, round courses and squad together; the tees start
      when the round courses are in and the scorecards when the rounds are, and stream behind the first paint)
↓
Realtime: ch-qualifier-<id> (golf_rounds for the qualifier; live qualifiers only) -> router.refresh() after 800ms of quiet
          A player's feed carries only their own rounds, so their page also refreshes every 60s while on screen
↓
Contract outcomes: CONTRACT.md (Bridge IDs 9ccii, catalog CH-09xxx)
↓
Bridge: recorded, not wired (D-68)
↓
Tests: src/clubhouse/__tests__/qualifiers.test.tsx (104 cases), qualifying-coach-gate.test.ts (6),
       qualifier-setup.test.ts (17), golf-qualifier-manual-close.test.ts (3)
```

## Actions

Each action's record is in `config/clubhouse/pages/P009-qualifiers.json`
(`actions`), and the whole list is readable in
`docs/clubhouse/generated/CLUBHOUSE_ACTION_MAP.md`. Offline, every write is
refused before anything is sent (the shell's 10703, CH-1903), and none of the
eight writes is optimistic (91301). A landed write re-reads the page (91501) and
a failed one reports through `chReport` (92301).

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P009-CREATE | Create qualifier | `create.run` | `createGolfQualifier` | golf_qualifiers, golf_qualifier_entries, golf_qualifier_round_courses | invalid 90510 · lands 90901 · opens 90902 · fails 90601 · fields kept 91202 · Retry 91401 |
| ACT-P009-SAVE-EDIT | Save (Edit qualifier) | `save.run` | `runEditPlan` in `writes.ts`, which calls `updateGolfQualifierDetails`, `setQualifierRoundCourses`, `setQualifierSquadSize`, `setQualifierEntrants` in that order | golf_qualifiers, golf_qualifier_round_courses, golf_qualifier_entries | locked entrants 90513 · squad fixed 90514 · lands 90901 · returns 90902 · fails 90602 · partial 90622 · kept 91202 · refused 90811, 92302 |
| ACT-P009-CLOSE | Close qualifier › Close | `close.run` | `updateQualifierStatus` (`'completed'`) | golf_qualifiers | confirm 91101 · in flight 90302 · lands 90901 · fails 90603 · Retry 91401 · re-read 91501 · gate 90812 |
| ACT-P009-REOPEN | Reopen | `reopen.run` | `updateQualifierStatus` (`'in_progress'`) | golf_qualifiers | in flight 90303 · lands 90901 · fails 90604 · Retry 91401 · re-read 91501 · gate 90812 |
| ACT-P009-START-SELECTING | Start selecting | `start.run` | `advanceSelectionState`, called by `startSelecting` one state at a time from where the selection is up to `closed` (open → scoring → closed), stopping at the first refusal | golf_qualifiers | confirm 91102 · in flight 90205 · lands 90901 · fails 90623 · refusal 90809 · gate 90810 |
| ACT-P009-SET-PICK | Pick dialog › Save pick | `act.run` (PickDialog) | `setQualifierCoachPick` | golf_qualifier_selections | needs reason 90511 · needs player 90512 · none to pick 90411 · lands 90901 · fails 90624 · refusal 90809 · dialog kept 91203 · gate 90810 |
| ACT-P009-REMOVE-PICK | Remove (a pick) | `remove.run` | `removeQualifierCoachPick` | golf_qualifier_selections | confirm 91103 · lands 90901 · fails 90625 · gate 90810 |
| ACT-P009-CONFIRM-SQUAD | Confirm squad | `confirm.run` | `confirmQualifierSelection` | golf_qualifier_selections, golf_qualifiers | confirm 91104 · lands 90901 · opens 90902 · fails 90626 · confirmed 90701 · refusal 90809 · gate 90810 |
| ACT-P009-SEARCH-COURSES | Course picker (opening, typing) | `writes.courses` | `listCoursesStrict`, plus `getTeamSavedCourses` (the team's saved courses first) when the query is empty | golf_courses, golf_team_saved_courses | loading 90204 · none 90409 · fails 90613 · debounce 92102 |
| ACT-P009-LIST-TEES | Course picker › a course | `writes.tees` | `getCourseDetail` | golf_courses, golf_course_tees | loading 90204 · none 90410 · fails 90614 |
| ACT-P009-OPEN-SCORECARDS | A leaderboard row | `toggle` (Leaderboard) | none: the holes arrived with the page; a player opens only their own | golf_holes | no card 90407 · fails 90609 · player scope 90806 · keyboard 92003 · kept 91204 |
| ACT-P009-LIVE-STANDINGS | (automatic on a live qualifier) | `useLiveStandings` | `live.ts`: a realtime channel that ends in `router.refresh()` | golf_rounds | 90304 · announced 91803 |
| ACT-P009-EXPORT-STANDINGS | Export on a qualifier (coach; F-02, 2026-11-15) | `ExportButton` in `ExportStandings` | `saveCsv` (`src/clubhouse/lib/csv.ts`), built from the board on screen (`export.ts`) | a CSV file on the device | lands 90980 · fails 90680 |
| ACT-P009-TIE-RULE | The form's tie rule and count best (coach; F-04, F-06) | create then `saveRules`; Edit's `runEditPlan` step "the tie rule" in `QualifierForm` | `saveQualifierRules` (`actions/qualifier-rules.ts`) | golf_qualifier_rules | lands 90981 · fails 90681 |
| ACT-P009-EXEMPT | The form's exempt players (coach; F-06) | create then `saveExemptions`; `runEditPlan` step "the exemptions" in `QualifierForm#ExemptField` | `saveQualifierExemptions` (`actions/qualifier-exemptions.ts`) | golf_qualifier_exemptions, golf_qualifier_selections (coach_pick written at close) | lands 90982 · fails 90602 |

Retry (91401) re-runs the same action with the same arguments and finishes what
the button would have done, for all eight writes. Until 2026-09-30 it re-sent
only the write (CHANGELOG).

## Components

| Path | Purpose | States |
| --- | --- | --- |
| `screens/qualifiers/QualifiersList.tsx` | The list: pills, search (filter and search kept by the shell's `useChSessionState`), hero, Active and Finished cards (a player: Past), the player's own first | 90101, 90401 to 90403, 90605, 90606, 90615, 91904 |
| `screens/qualifiers/QualifierDetail.tsx` | One qualifier: head, facts, `Leaderboard` (scorecard tray), round-by-round, Close and Reopen, the live listener | 90102, 90302, 90303, 90404, 90407, 90603, 90604, 90607, 90608, 90609, 90616 to 90619, 91001, 91101, 91803 |
| `screens/qualifiers/QualifierSections.tsx` | Selections, Course per round (streamed) and the stale-standings notice | 90610, 90611 |
| `screens/qualifiers/streamed.tsx` | `Streamed` (`use()` of the loader's `secondary` inside its own `Suspense`), `SecondaryProvider`, the placeholders `CoursesSkeleton`, `CardBodySkeleton`, `NinesSkeleton`, `ParLineSkeleton` | CH-09410 |
| `screens/qualifiers/QualifierDetailPhone.tsx` | The phone qualifier: three facts, leaderboard cards, `PlayerRounds` sheet, Edit sheet | 91901, 91001, 90404, 90407, 90607 to 90609, 90616, 90618, 90619, 90806, 90808, 91803 |
| `screens/qualifiers/QualifierForm.tsx` | Create and edit, validation, dirty-leave guard, phone top bar | 90103, 90301, 90405, 90501 to 90514, 90601, 90602, 90612, 90620, 90621, 90622, 91201, 91202, 91902, 92001, 92002 |
| `screens/qualifiers/CoursePicker.tsx` | Course and tee lookup for a round | 90204, 90409, 90410, 90613, 90614, 92102 |
| `screens/qualifiers/QualifierSelection.tsx` | Manage selections: steps, lists, picks, `PickDialog`, the foot | 90104, 90205, 90411, 90412, 90511, 90512, 90623 to 90626, 90628, 90701, 91102 to 91104, 91203, 91903 |
| `screens/qualifiers/return-state.ts`, `BackToList.tsx` | The Back notes (`sessionStorage`, this tab, read once and spent as the screen mounts) and `useStepBack`: a qualifier opened from the list, and Manage selections opened from the qualifier, step back in history on Back; with no note Back goes to the address. `BackToList` is the not-found page's Back | CH-09904, CH-09905, CH-09310 |
| `screens/qualifiers/QualifiersSkeleton.tsx` | The three route skeletons | 90201, 90202, 90203 |
| `screens/qualifiers/model.ts` | Pure: ranking, ties, cut lines, form rules | (unit-level, through the screens' tests) |
| `screens/qualifiers/writes.ts` | Every write and lookup behind `ChQWrites` and `ChQSelectionWrites`; `selectionReason` | 90809, 92303, 92304 |
| `screens/qualifiers/live.ts` | `useLiveStandings` | 90304 |
| `screens/qualifiers/parts.tsx` | `StatusPill`, `StateBadge`, `ToPar`, `Meta` | (shared inside the page) |
| `screens/qualifiers/ExportStandings.tsx`, `export.ts` | Export: the standings in the board's order as a spreadsheet (F-02) | 90980, 90680 |
| `screens/qualifiers/LiveOnCourse.tsx`, `on-course.ts` | Who is on the course above a live qualifier's board (P-6 4.7) | CH-16621 |
| `screens/qualifiers/RoundsShowcase.tsx` | A player's rounds in this qualifier beside the leaderboard | — |
| `screens/qualifiers/StandingsSpread.tsx` | The field's spread on one line, with the top-score cut | — |
| `screens/qualifiers/RulesText.tsx` | The scoring rules, said once and folded when long | — |
| `screens/qualifiers/RankSlot.tsx`, `rank-slide.ts` | The board's row slides, held while the reader scrolls | — |
| `screens/qualifiers/PrintHead.tsx` | The printed sheet's head | — |
| `routes/qualifiers.tsx` | The adapter, `QualifiersNoTeam`, `CoachOnly`, `NotFound`, `SelectionDidNotLoad` | 90105, 90408, 90627, 90801 to 90804 |

## Hooks

| Path | Type | Used by |
| --- | --- | --- |
| `screens/qualifiers/live.ts` (`useLiveStandings`) | Clubhouse, realtime (browser Supabase client) | QualifierDetail |
| `src/clubhouse/lib/use-action.ts` (`useAction`, `normalise`) | Clubhouse | QualifierDetail, QualifierForm, QualifierSelection (`TieRow` has its own) |
| `src/clubhouse/lib/use-refresh.ts` (`useRefresh`) | Clubhouse | every Try again on these pages |
| `src/clubhouse/lib/use-last-good.ts` (`useLastGood`) | Clubhouse | QualifierDetail: the last good standings of a qualifier while a refresh of them fails (CH-09220) |
| `src/clubhouse/lib/session-state.ts` (`useChSessionState`) | Clubhouse shell | QualifiersList: the filter and the search, per page and team (CH-09904) |
| `src/clubhouse/shell/RouteFrame.tsx` (scroll per page and team, restored on Back or Forward) | Clubhouse shell | every page, so the list's place (CH-09905); these screens keep no scroll of their own |
| `src/clubhouse/lib/use-phone.ts` (`useChPhone`, 820px) | Clubhouse | the screens |
| `src/clubhouse/shell/phone-chrome.tsx` (`PhoneTop`, `usePhoneTabsHidden`, `useBackFromMore`) | Clubhouse | the phone screens |
| `src/clubhouse/lib/haptics.ts`, `track.ts` (`chReport`, `chTrail`), `press.ts` | Clubhouse | throughout |

## Services / server actions

| Name | Path | Existing/New/Held | Purpose |
| --- | --- | --- | --- |
| createGolfQualifier | actions/qualifier-actions.ts | Existing (shared with Fairway until 2026-11-14) | create, with entrants and round courses |
| updateGolfQualifierDetails, setQualifierRoundCourses | actions/qualifier-actions.ts | Existing (shared with Fairway until 2026-11-14) | edit |
| updateQualifierStatus | actions/qualifier-actions.ts | Existing (shared with Fairway until 2026-11-14) | close and reopen (organisation compare) |
| setQualifierSquadSize, setQualifierEntrants | actions/qualifier-setup.ts | **Held** (D-61; refuses unless `isClubhouseFor('coach')`, which since 2026-11-14 is a role check only) | Edit's squad and players |
| saveQualifierRules | actions/qualifier-rules.ts | Existing (golf_qualifier_rules, 20261115240000, applied 2026-11-16) | the tie rule and count best (F-04, F-06) |
| saveQualifierExemptions | actions/qualifier-exemptions.ts | Existing (golf_qualifier_exemptions, 20261116100000, applied 2026-11-16) | exempt players (F-06) |
| advanceSelectionState, setQualifierCoachPick, removeQualifierCoachPick, confirmQualifierSelection | actions/v3/qualifying.ts | Existing (shared with the CoachHelm qualifying workspace) | Manage selections; `getAuthedCoachContext` and `verifyPlayersOnTeam` gate them |
| listCoursesStrict, getTeamSavedCourses, getCourseDetail | actions/course-library.ts | Existing | the course picker |
| loadQualifyingWorkspace | lib/coachhelm/v3/qualifying/loader.ts | Existing (same loader the confirm and the tie places use) | Manage selections' read. A failed qualifier, picks, reasons or rounds read returns null (callers: the Fairway workspace page, the Clubhouse loader, `chooseTiePlace`, `confirmSelection`), never a workspace that looks empty |
| readQualifierSelectionReasons | lib/golf/qualifier-selection-reasons.ts | Existing | pick reasons for a coach, working before and after the D-35 apply |

## Data resources

### DATA-QUALIFIERS

```text
Tables:   golf_qualifiers, golf_qualifier_entries, golf_qualifier_round_courses, golf_qualifier_selections,
          golf_rounds, golf_holes, golf_team_members, golf_courses, golf_course_tees, golf_team_saved_courses
RPCs:     golf_qualifier_selection_reasons (via readQualifierSelectionReasons; the column read is the fallback
          until the D-35 migration is applied)
Storage:  none
Realtime: ch-qualifier-<id>: golf_rounds filtered to the qualifier, live qualifiers only
          (a player: own rounds only, plus a re-read every 60s while on screen, `PLAYER_REREAD_MS`; both roles: one when back online)
Cache:    none on the Clubhouse side. qualifiers/page.tsx sets revalidate 300 (once the Fairway page's); the Clubhouse route
          is a server render.
Refresh:  a live `router.refresh()` is a transition: the page on screen (standings, courses, cards) stays until the new render,
          including its streamed part, has landed, and then changes in one commit. Where a refresh is not a transition (a
          test), the streamed places show their placeholders and the standings are the new ones at once. A refresh whose
          rounds or entries read fails keeps the last good standings of the same qualifier with CH-09220.
RLS:      team coaches and active team players read; coaches write (checklist "Role permissions", read 2026-09-29,
          not read again for this pass). The server actions check first and RLS is the second gate.
Read path:  the four loaders (server); the course picker (server actions on demand); the live channel (client)
Write path: the server actions above, from writes.ts
Ownership:  the list reads `team_id = the viewer's team`; the detail, form and selection loaders compare the
            qualifier's team_id with the viewer's and answer "not found" otherwise (90805)
```

### Standings parity (2026-10-17)

The board's rounds are `golf_rounds` linked by `qualifier_id` (never by date),
`status = 'completed'`, `is_test = false`, with a total and a to-par, for
entered players only; a second round in one numbered slot counts once (the first
by id), a round with no number always counts. `model.ts` `countsOnBoard` and
`roundOfRow` hold the rule; `readRounds` filters the query on it and again after
it. Order is `ranking.ts` `rankStandings`, the one order (owner, 2026-10-28: the
server decides tie order once): a card a round short below every full card
(owner decision 10), then to par, strokes, more rounds, name; ties on to par and
strokes share a T position, inside one group only; players level across the last
place on score are "Tie at cut" (Q-114); Manage selections, the tie choice and
Confirm squad, on Clubhouse and (until 2026-11-14) Fairway alike, read the
workspace in that order with no caller-chosen order (owner decision A: "Match
the board"), so the squad confirmed is the one shown above the line; the Bubble
is the places below the line on score down to the squad size, with at least
⌈rounds ÷ 2⌉ rounds in (P009-C2). Status is the stored column; only the first
round moves upcoming to live, and only the coach closes.

Against production
(`src/components/fairway/pages/qualifiers/__tests__/standings-parity.test.tsx`
ran all three; Fairway's live leaderboard followed the rule from 2026-10-17. The
test and the Fairway leaderboard were deleted on 2026-11-14 and are kept in the
tag `archive/fairway-2026-11-15`; the table is the record as of then):

| Behaviour | Selection workspace (confirm) | Fairway live leaderboard | Clubhouse |
| --- | --- | --- | --- |
| Rounds counted | completed, not test, total and to-par | as the workspace | as the workspace |
| No completed round | unscored | unscored | unscored |
| Same slot twice / no number | first by id / counts | as the workspace | as the workspace |
| Order | `rankStandings`: full cards first, then to par, strokes, rounds, name | as the workspace | as the workspace |
| Tie label | rank 1..n, plus position and tie | T2, T2 on to par and strokes, one group | as Fairway |
| Level at the cut | tie, the coach gives the place (same position, one group) | as the workspace | as the workspace |
| Bubble | none | below the line, inside the squad | below the line, inside the squad, ⌈rounds ÷ 2⌉ rounds in |
| Average | none | every round | 18-hole rounds only |
| A pick saved before confirm | the pick leaves the places on score; the next player takes one | not read until confirm | not read until confirm (a player cannot read selections before it) |

`get_qualifier_leaderboard` and the `getQualifierLeaderboard` action have no
caller in the app; the function orders by strokes, not to par, and counts test
rounds.

## Held dependencies

- `docs/clubhouse/held/features/qualifier-squad-and-entrants.md` (built, held
  behind the Clubhouse gate, D-61)
- `docs/clubhouse/held/data/qualifier-db-hardening.md` (written, not applied,
  D-35)

## Impact notes

- The server actions in `qualifier-actions.ts` (once `golf.ts`) and the four in
  `v3/qualifying.ts` are shared. The CoachHelm qualifying workspace calls them
  too (as Fairway's Qualifiers did until 2026-11-14), so a change to their
  wording or result shape changes both; `selectionReason` maps their refusal
  strings to sentences and falls back to the toast's own hint for a string it
  does not know. Its cases are written from
  `lib/coachhelm/v3/qualifying/service.ts`'s exact sentences
  (`qualifier-write-parity.test.tsx`), the specific ones before the general
  "cannot confirm" and "could not verify"; a reworded service refusal falls back
  to the hint until a case follows it.
- Edit sends `entryDeadline` back from the stored value (`keptDeadline`):
  unchanged while it is on or before the start date, null once a new start date
  passes it (the form has no deadline field).
- Manage selections reads through `loadQualifyingWorkspace`, the loader the
  confirm itself uses, so the squad shown is the squad committed. It reads
  `golf_qualifiers` twice (ownership, then the workspace).
- `createGolfQualifier` is not atomic: it inserts the qualifier, then the round
  courses, then the entries. If the entries insert fails, the qualifier exists,
  the form's toast says "Nothing was created", and Retry creates a second one.
  If the round-courses insert fails, the action still reports success and only
  logs it, so a coach can land on a new qualifier with no courses and no
  message. It is a shared server action, so it is not changed here (VERIFY.md,
  open).
- The confirm toast's count (`Squad confirmed · N players told`) is the squad's
  size. The server (`player-notify.ts`) tells each candidate one of three
  outcomes (selected, not selected, not scored) when anyone is selected,
  respects notification preferences, and logs a failed notification without
  returning it.
- The live channel listens to `golf_rounds` only (any change to a round of this
  qualifier). A change to an entry, a pick or a hole does not refresh the page
  until a round changes or the coach acts.
- The Retry on a failure toast re-runs the action, so any follow-up must live
  inside the action passed to `useAction`, not in the button's handler. A new
  write added here has to follow that.
