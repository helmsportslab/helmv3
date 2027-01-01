# Qualifiers catalog (09xxx)

<!-- clubhouse:release-audit:start -->
## Catalog audit — 2026-10-06

Qualifier list/detail/create/edit, selections and live standings. Check
streamed placeholder geometry, round-course pickers, standings updates and
Back/Forward scroll restoration.

See [current all-page evidence](../ALL_PAGE_AUDIT.md#p009-qualifiers).
Existing checklist ticks and catalog identifiers retain their recorded scope.
Automated browser checks do not replace physical keyboard, gesture or
assistive-technology acceptance.
<!-- clubhouse:release-audit:end -->

Routes:
- `/golf/dashboard/qualifiers` with `/new`, `/[id]`, `/[id]/edit` and
  `/[id]/selection` (Manage selections)
- `/golf/dashboard/my-qualifiers`

Coaches and players share the list and the detail (D-30). Create, edit and
Manage selections are coach-only.

Where things live:
- Code: `src/clubhouse/screens/qualifiers/`
- Loader: `src/clubhouse/data/qualifiers.ts`
- Setup actions: `src/app/golf/actions/qualifier-setup.ts`
- Tests: `src/clubhouse/__tests__/qualifiers.test.tsx`
- Preview:
  - `/clubhouse-preview/qualifiers` (`?state=empty|failed|partial|loading`)
  - `/clubhouse-preview/qualifier`
    (`?q=live|upcoming|selected|completed|spring`, and
    `?state=failed|scores|partial|failwrites|loading`)
  - `/clubhouse-preview/qualifier-new` and `/clubhouse-preview/qualifier-edit`
    (`?state=failed|noroster|courses|failwrites|loading`)
  - `/clubhouse-preview/qualifiers-player`,
    `/clubhouse-preview/qualifier-player` and `/clubhouse-preview/my-qualifiers`

Every save goes through `useAction`, so these belong to the shell:
- offline refusal (CH-1903);
- slow saves (CH-1902);
- the commit and error haptics (CH-1702, CH-1703).

## 090xx Error toasts

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-09001 | Creating a qualifier fails | "Couldn’t create the qualifier" + the server's reason, or "Nothing was created. Check the details and try again." Retry; the form keeps every field. Done: "Qualifier created · 7 players entered", then the new qualifier opens in place of the form (replaced, so Back does not return to a form whose Create would make a second one). When the qualifier was created but its per-round courses did not save, the done toast says so instead: "Qualifier created, but its courses didn’t save. Open Edit to set them." | `useAction('qualifiers.create')` → `createGolfQualifier` | qualifiers.test › CH-09001 |
| CH-09002 | Saving an edit fails | "Couldn’t save the qualifier" + "Check the form and save again." with Retry, only when the request itself failed: a refusal the server explains is told once, by the form's notice (CH-09902), with the error haptic and no toast (lead, 2026-10-08). Done: "Qualifier saved", and the qualifier opens in place of the form (replaced, so Back goes to where the coach came from) | `useAction('qualifiers.save')` → `runEditPlan` (details, rounds and courses, squad, players, in order) | qualifiers.test › CH-09002 |
| CH-09003 | Closing a qualifier fails | "Couldn't close Pinehurst qualifier" + "It is still open, and players can still enter rounds. Try again." Done: "Qualifier closed · no new rounds accepted" | `useAction('qualifiers.close')` → `updateQualifierStatus(id, 'completed')` | qualifiers.test › CH-09003 |
| CH-09004 | Reopening a qualifier fails | "Couldn't reopen Fall invitational qualifier" + "It is still closed. Try again." Done: "Qualifier reopened · players can enter rounds" | `useAction('qualifiers.reopen')` → `updateQualifierStatus(id, 'in_progress')` | qualifiers.test › CH-09004 |
| CH-09005 | Start selecting fails | "Couldn’t start selecting" + the reason, or "Nothing changed. Try again." Done: "Selecting is open · choose your picks" | `useAction('qualifiers.startSelecting')` → `startSelecting` (`advanceSelectionState`, one step at a time to closed) | qualifiers.test › CH-09005 |
| CH-09006 | Saving a coach's pick fails | "Couldn't pick Ava Chen" + the reason (for example "Every pick is taken. Remove one first."), or "Nothing changed. Try again." The dialog keeps the player and the reason. Done: "Ava Chen picked" | `useAction('qualifiers.setPick')` → `setQualifierCoachPick` | qualifiers.test › CH-09006 |
| CH-09007 | Removing a coach's pick fails | "Couldn't remove Ava Chen as a pick" + "They are still a pick. Try again." Done: "Ava Chen removed as a pick" | `useAction('qualifiers.removePick')` → `removeQualifierCoachPick` | qualifiers.test › CH-09007 |
| CH-09008 | Confirming the squad fails | "Couldn’t confirm the squad" + the reason, or "Nothing was confirmed and nobody was told. Try again." Done: "Squad confirmed · 5 players" (Q-116), then the qualifier opens | `useAction('qualifiers.confirmSquad')` → `confirmQualifierSelection` | qualifiers.test › CH-09008 |
| CH-09009 | The squad is confirmed but telling the players failed | An error toast "The players weren’t all told" + "The squad is confirmed. Let the entrants know yourself." (Q-116) | `confirmQualifierSelection` returns `notified: false` | qualifiers.test › CH-09009 |
| CH-09010 | Giving or taking back a place at a tied cut fails | "Couldn’t give {name} the place" / "Couldn’t take the place back from {name}" + "Nothing changed. Try again." Done: "{name} takes the place at the cut" / "{name} is level at the cut again" (Q-114) | `useAction('qualifiers.chooseTie')` → `chooseQualifierTiePlace` | qualifiers.test › CH-09318 |
| CH-09011 | Reopening the squad fails | "Couldn’t reopen the squad" + "The squad is still confirmed. Try again." Done: "Squad reopened · change it, then confirm again" (Q8) | `useAction('qualifiers.reopenSquad')` → `reopenQualifierSelection` | qualifier-adjust-outcomes.test › CH-09011 |
| CH-09012 | The squad is reopened but telling the players failed | An error toast "The squad wasn’t all told" + "The squad is reopened. Let its players know yourself." | `reopenQualifierSelection` returns `notified: false` | qualifier-adjust-outcomes.test › CH-09012 |
| CH-09013 | Correcting a score, withdrawing or disqualifying a player, or putting one back fails | "Couldn’t save Ava Chen’s change" + the reason, or "No answer came back, so it may have saved. Try again to be sure." when the answer was lost. Done: "Round 2 corrected for Ava Chen", "Ava Chen marked withdrew" or "Ava Chen is back in the field" (Q1, Q10). Try again after the form has changed sends nothing: "Ava Chen’s change wasn’t sent" + "You’ve edited it since. Check it, then save.", or "That was an earlier save. Make this change again if it’s still needed." once the sheet is closed or on something else, a newer save has gone out, or the coach has left the page | `useAction('qualifiers.adjustPlayer')` → `correctQualifierScore` or `setQualifierEntryStatus` | qualifier-adjust-outcomes.test › CH-09013 |
| CH-09014 | A score is corrected but the player was not told | An error toast "{name} wasn’t told" + "The score is corrected. Let them know yourself." | `correctQualifierScore` returns `notified: false` | qualifier-adjust-outcomes.test › CH-09014 |
| CH-09015 | Selecting starts, but an exempt player has no pick (F-06) | An error toast "2 exempt players have no place yet" + "Every pick was taken. Change one under Coach’s picks." When the check itself failed: "Check your exempt players" + "We couldn’t give them their picks. Choose them under Coach’s picks." Selecting is open either way | `advanceSelectionState` returns `exempt_not_placed` (a count, or null when it couldn’t be checked) | selection-adjust.test › F-06 |
| CH-09080 | Export standings fails: the browser refused the file (launch readiness F-02) | Error toast “Couldn’t export the standings” + “Your browser didn’t take the file. Try again, or export from a computer.” Done: “Standings exported · 12 players”. Coach only: Round-by-round scores’ Export on desktop, Export standings in the phone’s actions sheet | `ExportStandings` → `ExportButton` (`standingsCsv`, `lib/csv.ts`) | exports.test › CH-09080 |

## 091xx Validation

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-09101 | The name is empty | "Give the qualifier a name." under the field; focus moves to it | `validateForm` | qualifiers.test › CH-09101 |
| CH-09102 | There is no start date | "Add a start date." | `validateForm` | qualifiers.test › CH-09102 |
| CH-09103 | The end date is before the start | "The end date is before the start date." | `validateForm` | qualifiers.test › CH-09103 |
| CH-09104 | (retired 2026-12-23, with the form's hidden entry deadline) The entry deadline is after the start | Retired: the form has no deadline field, so it no longer checks or sends one. A stored deadline stays as it is | none | qualifier-write-parity.test › the retired entry deadline |
| CH-09105 | Rounds isn't 1 to 50, or is below a round that already has scores (edit) | "Rounds must be a whole number from 1 to 50." or "Round 2 already has scores, so the qualifier needs at least 2 rounds." Only a started or finished round counts here (the database's rule); an abandoned round does not hold the count up, though its player still cannot be taken out | `validateForm` | qualifiers.test › CH-09105 |
| CH-09106 | One round, not acknowledged | "Confirm that this qualifier is meant to have one round." under the acknowledgement | `validateForm` | qualifiers.test › CH-09106 |
| CH-09107 | No players chosen | "Choose at least one player." under the players | `validateForm` | qualifiers.test › CH-09107 |
| CH-09108 | Squad size isn't 1 to 12 | "Squad size must be a whole number from 1 to 12." | `validateForm` | qualifiers.test › CH-09108 |
| CH-09109 | More coach's picks than places | "Coach’s picks must be a whole number no bigger than the squad." | `validateForm` | qualifiers.test › CH-09109 |
| CH-09110 | Any of the above on submit | "Couldn’t create the qualifier" (or save) + the one problem, or "Fix the 3 highlighted fields below." Nothing is sent | `InlineNotice` | qualifiers.test › CH-09110 |
| CH-09111 | A coach's pick with no reason | "Say why you picked Ava Chen." under the reason; nothing is sent | `PickDialog` | qualifiers.test › CH-09111 |
| CH-09112 | Save pick with no player chosen | "Choose a player." under the list; nothing is sent | `PickDialog` | qualifiers.test › CH-09112 |
| CH-09180 | The rounds that count would drop no round (best N of N rounds or fewer) (F-06) | "Counting the best 3 needs more than 3 rounds. Add rounds or count every round." under Rounds that count | `validateForm` | qualifier-f06.test › CH-09180 |
| CH-09181 | More players exempt than coach's picks (F-06) | "An exempt player takes a coach’s pick: 2 players exempt, 1 pick. Add picks or exempt fewer." under Exempt players | `validateForm` (`enteredExempt`: a player taken out is no longer exempt) | qualifier-f06.test › CH-09181 |
| CH-09182 | An exempt player has no reason (F-06) | "Give each exempt player a reason." under Exempt players | `validateForm` | qualifier-f06.test › CH-09181 |

## 092xx Didn't load

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-09201 | The qualifiers don't load | "The qualifiers didn't load" + Try again, never "No qualifiers yet". The head stays, New qualifier with it, and its counts read "— active · — concluded" | `InlineNotice` | qualifiers.test › CH-09201 |
| CH-09202 | Entries or rounds don't load on the list | "Standings didn’t load." The cards and the hero stay; leaders and "You're T3" are left out, not zeroed, and neither "You aren’t entered" nor "no rounds in yet" is said | `InlineNotice` | qualifiers.test › CH-09202 |
| CH-09203 | A qualifier's entrants don't load | "The field didn’t load." in the leaderboard; entrants read "—" | `InlineNotice` | qualifiers.test › CH-09203 |
| CH-09204 | A qualifier's rounds don't load | "Scores didn’t load." The field is never shown without its scores; round-by-round is hidden | `InlineNotice` | qualifiers.test › CH-09204 |
| CH-09205 | The scorecards don't load (or the stream that carries them is cut off) | "Scorecards didn’t load." inside an opened row (the phone's sheet); the totals stay | `InlineNotice` | qualifiers.test › CH-09205 |
| CH-09206 | The round courses don't load (detail), or the stream that carries them is cut off | "The round courses didn’t load." in Course per round; par reads nothing rather than a guess | `InlineNotice` | qualifiers.test › CH-09206 |
| CH-09207 | The confirmed squad doesn't load, or the entries it takes its names from don't | "The confirmed squad didn’t load." in Squad, with the reason: the squad list, or the players' names that come with the field. Never a row of "A player" | `InlineNotice` | qualifiers.test › CH-09207 |
| CH-09208 | The roster (or, editing, the entrants or their rounds) doesn't load in the form | "The roster didn't load" over the form, under its head, with Try again: saving is blocked, so nobody is entered or taken out by mistake. The Players section keeps the title alone (covered) and its head carries no "0 of 0 active players entered" | `InlineNotice`, submit disabled | qualifiers.test › CH-09208 |
| CH-09209 | The course list doesn't load in the picker | "Courses didn’t load." + Try again | `InlineNotice` | qualifiers.test › CH-09209 |
| CH-09210 | A course's tees don't load in the picker | "Tees didn’t load." + Try again | `InlineNotice` | qualifiers.test › CH-09210 |
| CH-09211 | The list crashes | "The qualifiers couldn't be shown." The head and filters stay | `SectionBoundary` `qualifiers.list` | qualifiers.test › CH-09211 |
| CH-09212 | The leaderboard crashes | "The leaderboard couldn't be shown." The rest of the page stays | `SectionBoundary` `qualifiers.leaderboard` | qualifiers.test › CH-09212 |
| CH-09213 | Round-by-round crashes | "Round-by-round scores couldn't be shown." | `SectionBoundary` `qualifiers.rounds` | qualifiers.test › CH-09213 |
| CH-09214 | Selections crashes | "Selections couldn't be shown." | `SectionBoundary` `qualifiers.selections` | qualifiers.test › CH-09214 |
| CH-09215 | Course per round crashes | "Course per round couldn't be shown." | `SectionBoundary` `qualifiers.courses` | qualifiers.test › CH-09215 |
| CH-09216 | The form crashes | "The qualifier form couldn't be shown." | `SectionBoundary` `qualifiers.form` | qualifiers.test › CH-09216 |
| CH-09217 | The round courses don't load in the edit form | "The round courses didn’t load." Saving keeps the courses already set | `InlineNotice` | qualifiers.test › CH-09217 |
| CH-09218 | Manage selections doesn't load | "Selections didn’t load." + "They couldn’t be read, so none are shown rather than a wrong list. Anything already saved is still saved." + Try again, never "That qualifier isn’t on your team" and never "Nothing has changed" (this page also follows a pick or a confirm that was saved). The workspace loader fails closed: a failed picks, reasons or rounds read is a failed load, so the page and the actions refuse instead of drawing or writing on a count of zero | `RefreshNotice` in the route; logged `clubhouse.qualifiers.selection`; `loadQualifyingWorkspace` returns null on a failed read | qualifiers.test › CH-09218 |
| CH-09219 | Manage selections crashes | "Selections couldn't be shown." The head and steps stay | `SectionBoundary` `qualifiers.selection` | qualifiers.test › CH-09219 |
| CH-09220 | A refresh of a qualifier's standings fails after they were showing (a live update, a write's re-read, Try again) | "These standings may be out of date." + "The latest scores didn’t load, so this is the last list that did. Try again to bring it up to date." + Try again, in the leaderboard (desktop and phone), above the last good rows (or above "Awaiting first round" when the last good board had no round in). A recovered read clears it; another qualifier never inherits the rows; a first load that fails is CH-09203 or CH-09204 | `InlineNotice` (`StaleStandings`) from `useLastGood(qualifier id, data, board loaded)` | qualifiers.test › CH-09220 |
| CH-09221 | The coach's pick notes don't load (detail, coach, confirmed squad) | "Pick notes didn’t load." + "The squad is right; the coach’s notes on the picks are missing until they load." + Try again, under the squad. The picks stay; the notes are never shown as "no notes" | `InlineNotice` in `Selections`; `reasonsError` from `loadQualifierDetail` | qualifiers.test › CH-09221 |
| CH-09223 | The player's rounds panel crashes (desktop, beside the leaderboard) | "A player’s rounds couldn't be shown." | `SectionBoundary` `qualifiers.player-rounds` | qualifiers.test › CH-09223 |
| CH-09224 | Edit: an entrant whose profile cannot be read (injured, redshirt or inactive: the profile read admits active members only) | The form lists them as "Inactive player" ("Not on the active roster", no class year) and keeps them in the player list it saves, so a save neither removes them silently nor is refused with "N players have a round" and no names. The board and Confirm squad still rank readable entrants only (both from the server loader); naming and ranking them needs a staff-scoped name read, which is a migration | `loadQualifierForm` | qualifiers.test › CH-09224 |
| CH-09226 | Coach: the read of rounds not sent in fails (detail) | "Rounds not sent in didn’t load" + "The standings are right. Try again to see who still has a round to send in." with Try again; nothing else on the page waits for it | `RoundsNotSentIn` | not-sent-in.test; qualifier-unsent.test |
| CH-09227 | The rounds not sent in crash | "Rounds not sent in couldn't be shown." | `SectionBoundary` `qualifiers.unsent` | (boundary, shared test) |
| CH-09228 | The qualifier's highlights crash (last spot, still to come, low round, biggest climb) | "The highlights couldn't be shown." The leaderboard under them stays | `SectionBoundary` `qualifiers.highlights` | qualifiers.test › CH-09212 |
| CH-09229 | How each round played crashes | "How each round played couldn't be shown." | `SectionBoundary` `qualifiers.round-spread` | qualifiers.test › CH-09212 |
| CH-09281 | Create or edit: the qualifier's tie rule doesn't load (launch readiness F-04) | The Ties field shows the rule in force and is locked, with "The tie rule didn’t load, so it can’t be changed here now. The qualifier keeps the rule it has." under it; a save leaves the rule alone, so a guess never overwrites it. Before the rule's store exists (migration 20261115240000 held) the field is locked on "You decide" with "Tied players share a place and you decide a tie at the cut. Choosing another rule arrives with the next update.", with no code | `TieRuleField` (`QualifierForm`); `rulesState` from `loadQualifierForm` (`readQualifierRules`) | qualifier-ties.test › CH-09281 |
| CH-09282 | Edit: the qualifier's exemptions don't load (F-06) | "Exemptions didn’t load, so they can’t be changed here now. The qualifier keeps the ones it has." in place of the field; a save leaves them alone. Before the store exists (migration 20261116100000 held) the field is not offered | `ExemptField` (`QualifierForm`); `exemptState` from `loadQualifierForm` (`readQualifierExemptions`) | qualifier-f06.test › CH-09282 |
| CH-09283 | Next round groups crash (F-06) | "Next round groups couldn't be shown." | `SectionBoundary` `qualifiers.pairings` | (boundary, shared test) |

## 093xx Empty

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-09301 | The team has no qualifiers | The page empty state (v2 medallion): Coach: "No qualifiers yet" + "Set up a qualifier to rank players across counted rounds and pick your lineup." + New qualifier (v2 copy). Player: "No qualifiers yet" + "Your coach’s qualifiers show here once they’re set up." | `EmptyState` | qualifiers.test › CH-09301 |
| CH-09302 | Search or filter matches nothing | "No qualifiers match your filters." + Clear filters | `EmptyState` | qualifiers.test › CH-09302 |
| CH-09303 | Nothing has concluded yet | "No finished qualifiers yet" under Finished (a player: "No past qualifiers yet" under Past) | `EmptyState` | qualifiers.test › CH-09303 |
| CH-09304 | No round is in yet | "Awaiting first round." + "7 players entered. Standings appear once a player submits a round." | `EmptyState` | qualifiers.test › CH-09304 |
| CH-09305 | The roster has no active players (form) | Over the form, before any field: "No active players on the roster." + "A qualifier needs at least one entrant, so Create waits until players join." + Invite players (Roster's invite sheet). Create (and the phone bar's) is off; the Players head reads "Nobody to enter yet", never "0 of 0" | `EmptyState` | qualifiers.test › CH-09305 |
| CH-09308 | A round has no hole-by-hole card | "No hole-by-hole card for this round. Only the total was recorded." | `Scorecard` | qualifiers.test › CH-09308 |
| CH-09309 | Not on a team | The page empty state (v2 medallion): "You aren’t on a team yet" | `EmptyState` (route) | qualifiers.test › CH-09309 |
| CH-09310 | The qualifier isn't on the viewer's team, or doesn't exist | The page empty state (v2 medallion): "This qualifier isn’t here" + "It may have been deleted, or the link is wrong. Everything else is where you left it." (the one not-found line, CH-1306, GAP-S-24) + Back to Qualifiers | `EmptyState` (route) | qualifiers.test › CH-09310 |
| CH-09311 | A player opens /new, /edit or /selection | The page empty state (v2 medallion): "Only coaches create qualifiers" (or edit, or "Only coaches pick the squad") + a way back | `EmptyState` (route) | qualifiers.test › CH-09311 |
| CH-09312 | The course search matches nothing | "No courses match “Pine”." | `EmptyState` | qualifiers.test › CH-09312 |
| CH-09314 | A course has no tee sets | "This course has no tee sets yet." | `EmptyState` | qualifiers.test › CH-09314 |
| CH-09315 | Nobody can be a coach's pick | "Nobody else can be picked yet." + "A player needs a round in, outside the places on score, to be a coach’s pick." in the pick dialog | `EmptyState` in `PickDialog` | qualifiers.test › CH-09315 |
| CH-09316 | No place on score is filled | "Nobody has a score in yet." (or, with no places on score, "Every place is a coach’s pick.") in On score now | `EmptyState` in `QualifierSelection` | qualifiers.test › CH-09316 |
| CH-09318 | Players are level at the last place on score (Q-114) | A "Tie at the cut" panel: "{n} players level for {k} places · {g} given", each row with "Tie at cut" or "Given the place" and Give the place / Take it back in Manage selections; confirm waits and the note says how many places are left. The board shows "Tie at cut" | `tie_at_cut` from `loadQualifyingWorkspace`; `buildBoard` state `tie` | qualifiers.test › CH-09318 |

## 094xx Loading

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-09401 | The list is loading | Its skeleton: head, tools, hero, cards | `QualifiersSkeleton` | qualifiers.test › CH-09401 |
| CH-09402 | A qualifier is loading | Its skeleton: head, facts, leaderboard, side cards | `QualifierDetailSkeleton` | qualifiers.test › CH-09402 |
| CH-09403 | The form is loading | Its skeleton | `QualifierFormSkeleton` | qualifiers.test › CH-09403 |
| CH-09404 | A create or save is in flight | The button reads "Creating…" or "Saving…" and is disabled | `QualifierForm` | qualifiers.test › CH-09404 |
| CH-09405 | A close is in flight | "Closing…", disabled | `QualifierDetail` | qualifiers.test › CH-09405 |
| CH-09406 | A reopen is in flight | "Reopening…", disabled. On the phone the Edit sheet stays up until the server answers and its Reopen button says it (a refusal leaves the sheet and the button as they were; a landed reopen closes it) | `QualifierDetail`, `QualifierDetailPhone` | qualifiers.test › CH-09406 |
| CH-09407 | Courses or tees are loading in the picker | Skeleton rows | `CoursePicker` | qualifiers.test › CH-09407 |
| CH-09409 | Manage selections is loading | Its own skeleton, on the page's own classes: head with the primary slot, the three steps, the note, the two lists and the picks card | `QualifierSelectionSkeleton` through `ClubhouseSwitch` in `[id]/selection/loading.tsx` | qualifiers.test › CH-09409 |
| CH-09410 | A qualifier's courses and scorecards are still streaming in behind its standings | The standings, facts and squad are on screen; the Par line under Course is a one-line placeholder, Course per round is a row per round on the list's own classes, and an opened row's cards are the round's head (round, course, day, total) over a card-sized block (the phone's sheet: the head over two nine-sized blocks). Nothing says "no card", "no courses" or "Par by round" until they land. A live refresh (`router.refresh`) is a transition: the page on screen stays whole, standings, courses and cards, until the new render with its streamed part has landed, and then changes in one commit, so the placeholders are the first load's (and a render that is not a transition); they are never drawn over standings | `Streamed` (`use()` of the loader's `secondary` promise inside its own `Suspense`), `CoursesSkeleton`, `CardBodySkeleton`, `NinesSkeleton`, `ParLineSkeleton` | qualifiers.test › CH-09410 |
| CH-09408 | A selection write is in flight | The dialog's button reads "Starting…", "Saving…", "Removing…" or "Confirming…" and is disabled. Giving or taking back a place at a tied cut waits on that player's row only (its button reads "Saving…"); the other level players stay available, and the places left count the give in flight | `QualifierSelection`, `TieRow` | qualifiers.test › CH-09408 |

## 095xx Confirm

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-09501 | Close qualifier | "Close this qualifier?" + "Players won’t be able to start a round in Pinehurst qualifier until you reopen it. Rounds already started can still be sent in. It moves to Finished." Keep it open / Close qualifier. "What changes" names who gains, loses or ties for a place on score, when anyone does | `Modal` | qualifiers.test › CH-09501 |
| CH-09502 | Cancel or Back with unsaved changes in the form | "Discard your changes?" Keep editing / Discard | `Modal` | qualifiers.test › CH-09502 |
| CH-09503 | Start selecting | "Start selecting?" + "Coach’s picks open. This step can’t be undone. The standings keep updating, and the places on score are set when you confirm the squad." Not yet / Start selecting. "What changes" names who gains, loses or ties for a place on score, when anyone does | `Modal` | qualifiers.test › CH-09503 |
| CH-09504 | Remove a coach's pick | "Remove Ava Chen as a pick?" + "Their reason is removed with them. You can pick them again." Keep them / Remove | `Modal` | qualifiers.test › CH-09504 |
| CH-09505 | Confirm the squad | "Confirm the squad?" + who makes the trip + "Every entrant is told whether they made it, and the squad can’t be changed afterwards." Keep editing / Confirm squad | `Modal` | qualifiers.test › CH-09505 |
| CH-09506 | Reopen the squad | "Reopen the squad?" + "The players on it are told the squad is being reviewed. Change the picks, then confirm again: every entrant is told the outcome then." Keep it confirmed / Reopen squad (Q8) | `Modal` | qualifier-adjust-outcomes.test › CH-09506 |
| CH-09507 | Add or change why a level player got the place (Q-114) | "Why Ava Chen" + "Kept with the place for the coaches. Players see that they qualified, not the reason." Reason, up to 280 characters. Optional. Cancel / Save reason | `Modal` → `chooseQualifierTiePlace` with a reason | selection-adjust.test › Q-114 |

## 096xx Motion

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-09601 | Pressing a card, the hero or a status filter | A deeper tint over the press beat (110ms), easing back over 180ms; nothing scales (the shell's CH-1606). The status filter is ui/Segmented (S6, 10 Dec 2026) and presses as it does everywhere; a Ledger row takes the row press tint and the desktop hero's title deepens to forest. On the phone the live qualifier (the list's one green feature card) darkens under a shade, and a list row, a leaderboard row, a player in the form and a pick's player take the row press tint | `qualifiers.css` `:active`, `--ch-ledger-row-press` | preview |
| CH-09602 | Opening a leaderboard row | The row turns selected (180ms), its chevron turns (260ms) and the scorecards drop 6px into place as they fade in (260ms), at their final values: no count-up, no stagger. Closing takes them away at once. The Live dot is static (D-33). On the phone a row opens the rounds sheet instead. Instant with reduced motion | `Leaderboard`, `.ch-qf-tray`, `.ch-qf-open` | preview |
| CH-09603 | Choosing a round in a player's rounds sheet (phone) | The chosen round's chip takes the raised face, which fades in over 180ms as the old chip's fades out; a press tints a chip for the press beat. Instant with reduced motion | `.ch-qfm-chip::before`, `--ch-dur-quick` | preview |

## 097xx Haptics

| # | When | They feel | How | Test |
| --- | --- | --- | --- | --- |
| CH-09701 | A status pill, a leaderboard row, a player checkbox, a course, a tee, or a player in the pick dialog | select | `haptic('select')` | qualifiers.test › CH-09701 |
| CH-09702 | Close qualifier, Discard | warning before the question or the loss | `Button feel="warning"` | qualifiers.test › CH-09702 |
| CH-09703 | Start selecting, Confirm squad, Remove a pick | warning before the question (D-70: they can't be undone, or lose a reason); success when it lands | `Button feel="warning"` | qualifiers.test › CH-09703 |

## 098xx Accessibility

| # | What | How | Test |
| --- | --- | --- | --- |
| CH-09801 | No axe violations in any preview state, 1280px and 390px | `npm run clubhouse:a11y` | a11y scan |
| CH-09802 | The leaderboard and round-by-round are tables (rows, column headers, a row header per player); each row's scorecards open from a button with aria-expanded, and each scorecard is a table with a caption | ARIA table roles, `<table>` | qualifiers.test › CH-09802 |
| CH-09803 | A live update to the standings is announced | "Standings updated. 14 rounds submitted." in a polite live region | `aria-live` | qualifiers.test › CH-09803 |

## 099xx Network and UX

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-09901 | The qualifier is closed | Coach: "Closed to new rounds. Players can’t start a round in it until you reopen it. Rounds already started can still be sent in." Player: "Closed. Rounds already started can still be sent in, and the coach has not confirmed the team.", then "This qualifier is closed. These are the final standings." once the squad is confirmed (D-31) | `QualifierDetail` | qualifiers.test › CH-09901 |
| CH-09902 | An edit saved only in part, or not at all | "Couldn’t save the qualifier" at the top of the form, with which part did save, for example "Saved the details and the rounds and courses, but not the players. One player has a round … Save again to finish." It is the one place this is said (no toast as well), comes into view when the save was pressed further down, and stays until the next save | `InlineNotice` in `QualifierForm`, from `runEditPlan`'s message | qualifiers.test › CH-09902 |
| CH-09904 | The list's filter and search | They come back when the list is opened again in this tab for the same team (Back from a qualifier, the sidebar, a tab): the shell keeps them in session state (`useChSessionState`, per page and team, never restored while the page hydrates). Another team, and a player's own /my-qualifiers, open on All with nothing typed; going back to All with nothing typed keeps nothing. Nothing is written to the address | `QualifiersList` with the shell's `useChSessionState` | qualifiers.test › CH-09904 |
| CH-09905 | Returning to the list from a qualifier | The list's place comes back from the frame (RouteFrame records the scroll per page and team and restores it on Back or Forward; a new page opens at the top, CH-1904); the list scrolls nothing itself. Back from the qualifier (desktop link, phone top bar, the not-found page) is a step back in history when the list opened that qualifier in this tab (a note in `sessionStorage` carrying the time of the click, read once and spent as the qualifier opens; one older than ten seconds is ignored), and the list's address otherwise (a deep link, Home, a fresh tab, a new-tab click, a later page for the same qualifier such as the edit form's save). A second tap on Back inside a second is the first one's. Manage selections' Back does the same toward the qualifier, and hands the list's note back to it so its Back is still a step to the list | `return-state.ts` (`useStepBack`), `BackToList`, `QualifiersList`, `QualifierDetail`, `QualifierDetailPhone`, `QualifierSelection` | qualifiers.test › CH-09905 |
| CH-09906 | Player: a live qualifier with a round still to play, before its last day | Detail: the first round still to play is a link tile, "Play round 3" over the round's own course (streamed in), to round setup with the qualifier chosen (`/golf/dashboard/rounds/new?qualifier=`), which preselects it when it has a round open. List: "Play round 3 · Hope Valley CC" under the live card, outside the card's own link. Not for a coach, an ended qualifier, or before round setup is rebuilt for players | `PlayerRounds` (`RoundsShowcase`), `PlayNext` in `QualifiersList` | qualifiers.test › CH-09906 |
| CH-09907 | Player: the squad is confirmed | Their line reads "You made the squad · 4th · +6" or "You’re 4th · +6 · not selected", from their own selection row (RLS shows it only once the squad is confirmed); a failed read is the plain standing, never "not selected" (logged `ownSelections`). The live card's standings mark them: their row lighter, with "You" | `Mine`, `Hero` in `QualifiersList`; `readOwnSelections` | qualifiers.test › CH-09907 |
| CH-09908 | Player: their own ranked row on a board that draws a line | "You vs the line" at the top of the leaderboard (desktop and phone): their place, the to-par plate and rounds in, then one line each for the top-score line and the travel cut: "Inside by 3 strokes. Eli is first below it.", "Outside by 2 strokes. Ava holds the last place above it.", level ("total strokes decide"), or, when the two have played a different number of rounds, "…so the gap isn’t comparable yet" with no strokes. When that player has finished every round and the viewer has not, it says the score that passes them or keeps the viewer ahead: "Outside. Shoot −4 or better in your last round to pass Eli, who is finished at +4." Read from the board's order and the line indices only. Nothing for a coach, an unranked viewer, or a board with no line | `ViewerLineCard`, `viewerVsLines`, `lineGapText` (model.ts) | qualifiers.test › CH-09908; board-honesty.test › the score a player needs |
| CH-09909 | Coach: a round number's cards mix 9 and 18 holes | "Round 4 mixes 9- and 18-hole cards" + how many played each, that the standings add them to par as they are, and to check those cards if the round was meant to be one length; several rounds are listed together (owner, 2026-10-31: a 9-hole round counts as its round) | `MixedRounds` | qualifiers.test › CH-09909 |
| CH-09912 | Coach: a round number has a card from another course | “Round 2 has a card from another course” + “Round 2 is set for Finley GC. Mia played Hope Valley CC.” With no course set for the round, two courses under one number read “Round 1 was played at 2 courses” and who played where; several rounds are listed together. The standings count the cards as posted, and the coach checks the round number and course with the player. Not said to a player, nor when the plan didn’t load | `OtherCourses`, `otherCourseRounds` | board-honesty.test › a card from another course |
| CH-09913 | Coach: a player started a round for this qualifier and has not posted it (a score on the card, nothing saved for four hours) | Section "Not sent in": "Started by the player but not posted, so it isn’t in the standings." and one plain row each with the day, the player, "Round 2 · Pines" and "18 of 18 holes"; five rows, then "Show all 7". Above the leaderboard on desktop, under it on the phone. Gone once the qualifier is closed and the squad confirmed; a player who withdrew is left out; players never see it | `RoundsNotSentIn`, `loadQualifierUnsent` | not-sent-in.test; qualifier-unsent.test; qualifier-unsent-route.test |
| CH-09903 | The squad is confirmed (Manage selections) | "The squad is confirmed, and every entrant has been told whether they made it." The page is read-only | `QualifierSelection` | qualifiers.test › CH-09903 |
| CH-09910 | Coach, concluded, board v2: the winner | "Winner", the winner's name and "-3 · 213 · by 3 shots" (the margin is left out on a tie) (Zones + Race) | `BoardV2Head` | board-v2 head.test › concluded |
| CH-09911 | Coach, concluded, board v2: who made the team | Overlapping avatars of the squad, "Made the team" and "5 of 6"; until the squad is confirmed, the places on score, "On score" and "5 of 6 players"  | `BoardV2Head` | board-v2 head.test › concluded |
