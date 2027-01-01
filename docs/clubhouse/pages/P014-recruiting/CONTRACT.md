# P014 — Recruiting: page contract

Popup sizing, native top-layer placement and description association follow the
[popup audit](../../POPUP_AUDIT.md). Long content remains scrollable within the
available viewport; source/browser checks do not grant physical-device
acceptance.

<!-- clubhouse:release-audit:start -->
## Current contract audit — 2026-10-06

The manifest reports complete contract coverage and 9 mapped actions. Existing
Bridge IDs, catalog rows and generated contract tables remain authoritative.
Check keyboard-open forms, long prospect names, stage drag/tap, pending
uploads and refused file recovery.

The [all-page audit](../../ALL_PAGE_AUDIT.md#p014-recruiting) distinguishes
implemented/tested behavior from open runtime acceptance; this pass does not
reserve new IDs or mark manual contracts verified.
<!-- clubhouse:release-audit:end -->

Every behaviour Recruiting promises, by the 25 V2 categories (D-69). A
contract's number is its Bridge ID (D-68: namespace 14, category, item); `Code`
is the catalog code on the element and in the test
(`docs/clubhouse/catalog/recruiting.md`). Every contract on this page has a
catalog code; there are no hand-recorded behaviours without one (the category
map routes the page's rows to their categories,
`config/clubhouse/category-map.json`). The shell's contracts (P001, namespace 1)
apply here too and are named where they carry a category. `clubhouse:check`
holds this file to the registry.

One screen on one route: a coach's prospect tracker. A header and New prospect,
a pipeline of four stages (Watched, Recruiting, Offered, Committed) that filters
the list, a searchable and sortable list, and the open prospect's panel with
contact, notes and private documents. On a phone it is the owner's phone build:
the list, a pushed prospect, and sheets for the edit form, the stage and delete.
It is coach-only (a player is sent Home), and it changes no schema.

## 01 — Default / core UI

Status: DEFINED

Recruiting opens final on first paint, read on the server in one pass: the
header with New prospect and the recruiting calendar line (CH-14808), the
pipeline with every stage's count (the share of the list is no longer drawn,
P014 finding #4), the list by recently updated, and the first prospect's panel
(140101, CH-14904). While the next-step columns exist on golf_recruits
(migration 20261008120000, written and not applied on 2026-10-08), the table
adds a Next step column, the panel a Next step part (CH-14307), the phone rows a
dated plate for a due step (every step while sorted by Next step due, and under
the name on a desktop list too narrow for the column; a step whose day has
passed says "Overdue:" in words), the sort "Next step due" (a step with no day after the
dated ones), and the pipeline head "n visits this month · n decisions due" (a
committed prospect's decision is not counted); until then all of it is hidden
and nothing names the columns in a read or a write. On a phone at 820px and
below it is the phone build (141901, CH-14914). The route draws the Clubhouse
page only for a coach with the Clubhouse on; everyone else keeps the existing
page. From the shell, the frame opens on its own (10102).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 140101 | CH-14904 | `RECRUITING_OPENS` | Recruiting opens |

From the shell (P001): 10101 CH-1904, 10102 SHELL_READY,
10103 TEAM_SWITCH_READS_EVERY_SCREEN_AGAIN.

## 02 — Initial loading / skeleton

Status: DEFINED

The route skeleton (140201, CH-14401) draws the page's own title, the line under
it, the stage names, the table heads and the panel's section headings in their
final slots, at the finished page's heights, and on a phone the search, the timeline and
seven rows; it is `recruiting/loading.tsx`, through `ClubhouseSwitch`, so it
shows only inside the Clubhouse (since 2026-11-14 the loading file draws it
directly; `ClubhouseSwitch` was deleted with Fairway). A prospect's documents
have their own two-row skeleton (140202, CH-14402), marked busy. v2 timing:
nothing for 150ms, then a fade (the shell's 11609).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 140201 | CH-14401 | `THE_PAGE_IS_ON_ITS_WAY` | The page is on its way |
| 140202 | CH-14402 | `A_PROSPECTS_DOCUMENTS_ARE_LOADING` | A prospect's documents are loading |
| 140203 | CH-14407 | `A_FILE_IS_BEING_SENT_TO_STORAGE` | A file is being sent to Storage and the browser reports progress |

From the shell (P001): 10201 CH-1401, 10202 CH-1402.

## 03 — Background loading / refresh

Status: DEFINED

While a write is in flight its button says so and is off, and nothing closes the
dialog or sheet it is in: Saving for an add or a save (140301, CH-14403),
Uploading (140302, CH-14404), Removing (140303, CH-14405) and Deleting (140304,
CH-14406). A save over 5 seconds says it is still saving, once (the shell's
10702). The list does not poll; a fresh list arrives with a write or Try again
(141501).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 140301 | CH-14403 | `AN_ADD_OR_A_SAVE_IS_ON` | An add or a save is on its way |
| 140302 | CH-14404 | `A_DOCUMENT_IS_UPLOADING` | A document is uploading |
| 140303 | CH-14405 | `A_DOCUMENT_IS_BEING_REMOVED` | A document is being removed |
| 140304 | CH-14406 | `A_PROSPECT_IS_BEING_DELETED` | A prospect is being deleted |

From the shell (P001): 10301 BELL_REFRESHES_ON_OPEN.

## 04 — Empty

Status: DEFINED

First run and filtered are distinct, and a failed read is never drawn as empty.
No prospects at all is the page empty state with Add your first prospect, alone
under the head: the pipeline is not drawn, since four empty stages said nothing
it doesn't (140401, CH-14301; states audit, 2026-10-08). A search or a stage
that matches nothing says which, and offers Clear search and Search all stages,
or Show all stages when it is only a stage (140402, CH-14302). A prospect with
no contact details, no notes or no documents has three different rows, each with
its own action (140403 to 140405, CH-14303 to CH-14305). A coach on no team gets
the page that says so and opens Team Settings (140406, CH-14306): only when the
team lookup answered none. A lookup that could not run is the failed list, never
"no team" (CH-14201). A failed list is category 06 and never "your list starts
here" (141501).

CH-1304, 10405 CH-1305, 10406 CH-1306.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 140401 | CH-14301 | `FIRST_RUN_NO_PROSPECTS` | First run: no prospects |
| 140402 | CH-14302 | `A_SEARCH_OR_A_STAGE_MATCHES_NOTHING` | A search or a stage matches nothing |
| 140403 | CH-14303 | `A_PROSPECT_WITH_NO_EMAIL_AND_NO` | A prospect with no email and no phone |
| 140404 | CH-14304 | `A_PROSPECT_WITH_NO_NOTES` | A prospect with no notes |
| 140405 | CH-14305 | `A_PROSPECT_WITH_NO_DOCUMENTS` | A prospect with no documents |
| 140406 | CH-14306 | `A_COACH_ON_NO_TEAM_THE_PAGE` | A coach on no team (the team lookup answered: none; a lookup that failed is CH-14201) |
| 140407 | CH-14307 | `A_PROSPECT_WITH_NO_NEXT_STEP` | A prospect with no next step (only while the next-step columns exist) |

From the shell (P001): 10401 CH-1301, 10402 CH-1302, 10405 CH-1305,
10406 CH-1306, 10407 CH-1307.

## 05 — Validation

Status: DEFINED

The form checks before it sends, with the message beside the field, focus on the
first invalid one, and nothing sent: a first name is required (140501,
CH-14101); a class year is a four-digit year from 2020 to 2040 (140502,
CH-14102); a state is two letters (140503, CH-14103); and a value past the
server's limit (names and hometown 120 characters, email 254, phone 40, notes
5,000) says so instead of being cut (140504, CH-14104). The same limits as the
server's own check, so the server's answer is never the first time a coach hears
of them. A file to upload is screened in the dialog: over 25 MB (140505,
CH-14105) and a type the bucket does not take (140506, CH-14106) are refused
before anything is sent.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 140501 | CH-14101 | `SAVE_WITH_NO_FIRST_NAME` | Save with no first name |
| 140502 | CH-14102 | `A_CLASS_YEAR_THAT_IS_NOT_A` | A class year that is not a four-digit year from 2020 to 2040 |
| 140503 | CH-14103 | `A_STATE_THAT_IS_NOT_TWO_LETTERS` | A state that is not two letters |
| 140504 | CH-14104 | `A_VALUE_PAST_THE_SERVERS_LIMIT_NAMES` | A value past the server's limit: names and hometown 120 characters, email 254, phone 40, notes 5,000 |
| 140505 | CH-14105 | `A_FILE_OVER_25_MB` | A file over its limit: 25 MB for a document or an image, 50 MB for film (MP4, MOV, M4V) |
| 140506 | CH-14106 | `A_FILE_WHOSE_TYPE_THE_BUCKET_DOES` | A file whose type the bucket does not take |
| 140507 | CH-14107 | `STORAGE_TURNS_DOWN_A_FILES_TYPE_AFTER` | Storage turns down a file's type after the page let it through (the bucket not yet updated to take film, or a type it stopped taking) |
| 140508 | CH-14108 | `STORAGE_TURNS_DOWN_A_FILES_SIZE_AFTER` | Storage turns down a file's size after the page let it through (the bucket's cap not yet raised, or a project-wide upload limit below it) |
| 140509 | CH-14109 | `SEVERAL_FILES_ARE_DROPPED_AT_ONCE` | Several files are dropped at once |
| 140510 | CH-14110 | `A_FOLDER_OR_A_FILE_WITH_NOTHING` | A folder, or a file with nothing in it, is dropped or chosen |
| 140511 | CH-14111 | `THE_NEXT_STEPS_DAY_IS_NOT_A` | The next step's day is not a real date |

## 06 — Server / system error

Status: DEFINED

Every write goes through `useAction`, which reports it (Sentry, under
`recruiting.<action>`), buzzes the error haptic and raises a toast with the
reason and a Retry: adding a prospect (140601, CH-14001), saving changes
(140602, CH-14002), a stage change (140603, CH-14003), deleting (140604,
CH-14004), uploading a document (140605, CH-14005), removing one (140606,
CH-14006) and opening one (140607, CH-14007). A refused or thrown write is a
sentence in the coach's words, never a status code. The list that does not load,
or whose team could not be looked up, is the shared failed page with Try again
(140608, CH-14201), never the empty state or the no-team page; a
prospect's documents that do not load are a notice inside the Documents section,
and the rest of the prospect still works (140609, CH-14202). A section that
crashes while drawing is contained and reported with its own Try again (140610,
CH-14203). The shell's frame errors apply too (10603 to 10606).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 140601 | CH-14001 | `ADDING_A_PROSPECT_FAILS` | Adding a prospect fails |
| 140602 | CH-14002 | `SAVING_CHANGES_TO_A_PROSPECT_FAILS` | Saving changes to a prospect fails |
| 140603 | CH-14003 | `A_STAGE_CHANGE_FAILS` | A stage change fails |
| 140604 | CH-14004 | `DELETING_A_PROSPECT_FAILS` | Deleting a prospect fails |
| 140605 | CH-14005 | `UPLOADING_A_DOCUMENT_FAILS` | Uploading a document fails (not because Storage turned the file itself down: that is CH-14107 or CH-14108) |
| 140606 | CH-14006 | `REMOVING_A_DOCUMENT_FAILS` | Removing a document fails |
| 140607 | CH-14007 | `OPENING_A_DOCUMENT_FAILS` | Opening a document fails |
| 140608 | CH-14201 | `THE_PROSPECT_LIST_DOESNT_LOAD` | The prospect list doesn't load, or the coach's team could not be looked up (the team lookup or the coach read failed: never "no team") |
| 140609 | CH-14202 | `A_PROSPECTS_DOCUMENTS_DONT_LOAD` | A prospect's documents don't load |
| 140610 | CH-14203 | `A_SECTION_CRASHES_WHILE_DRAWING` | A section crashes while drawing |

From the shell (P001): 10601 CH-1001, 10602 CH-1201, 10603 CH-1202,
10604 CH-1203, 10605 CH-1204, 10606 CH-1205, 10607 CH-1206, 10609 CH-1208,
10610 CH-1002, 10611 CH-1003, 10612 CH-1209, 10613 CH-1210, 10614 CH-1211,
10615 CH-1270, 10616 CH-1271, 10617 CH-1004, 10618 CH-1005, 10619 CH-1006,
10620 CH-1955, 10621 CH-1212, 10690 CH-1290.

## 07 — Network / offline

Status: DEFINED

Offline, no write is sent: the shell's toast names what did not happen
("Couldn't move Mason Reilly to Committed: you're offline"), the warning haptic
fires, and the page stays as it was, so a stage that was not sent has nothing to
put back (140701, CH-14901, with the shell's 10703). The banner says the device
is offline (10701), a save over 5 seconds says it is still saving (10702), and
Try again on a notice while offline says so instead of failing again (10704).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 140701 | CH-14901 | `ANY_WRITE_WHILE_OFFLINE` | Any write while offline |
| 140702 | CH-14915 | `AN_ADD_IS_REPEATED` | An Add is repeated |
| 140703 | CH-14916 | `AN_UPLOAD_IS_REPEATED` | An upload is repeated |
| 140704 | CH-14917 | `A_FILE_IS_DRAGGED_OVER_A_PROSPECTS` | A file is dragged over a prospect's documents (desktop) |
| 140705 | CH-14918 | `ANOTHER_COACH_CHANGED_THE_SAME_FIELD_WHILE` | Another coach changed the same field while this coach had the edit form open |

From the shell (P001): 10701 CH-1901, 10702 CH-1902, 10703 CH-1903,
10704 CH-1905, 10705 CH-1909, 10706 CH-1910, 10707 CH-1912, 10708 CH-1913,
10709 CH-1915, 10710 CH-1914, 10711 CH-1916, 10790 CH-1990, 10791 CH-1991.

## 08 — Permission / authorization

Status: DEFINED

Recruiting is for coaches. A player who opens it is sent Home before the page
draws, as the existing page does, and the Clubhouse route itself draws nothing
for a session with no coach (140801, CH-14902). The page's own server actions
scope every read and write to the coach's active team, with RLS behind them and
no service role; when one refuses a write because the caller is not the team's
coach, the server's sentence is the toast's reason (140802, CH-14903). The
sidebar lists Recruiting for a coach only (10802), and the Clubhouse gate
decides whether a coach gets the new page at all (10801). The documents bucket
is private: a file is reached only through a link that expires, made when it is
opened.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 140801 | CH-14902 | `A_PLAYER_OPENS_RECRUITING` | A player opens Recruiting |
| 140802 | CH-14903 | `THE_SERVER_REFUSES_A_WRITE_BECAUSE_THE` | The server refuses a write because the caller is not the team's coach |

From the shell (P001): 10801 CLUBHOUSE_GATE, 10802 ROLE_SCOPED_NAV,
10803 TEAM_SWITCH_IS_A_HEAD_COACHS, 10804 CH-1911.

## 09 — Success

Status: DEFINED

A landed write says so, after the answer: "Ellie Morrow added" and the prospect
is in the list and open, even if the search or stage would have hidden them
(140901, CH-14905); "Mason Reilly saved", with the row, the panel and the
pipeline showing the change (140902, CH-14906); "Mason Reilly deleted", and the
next prospect opens (140903, CH-14907); "Fall schedule added" or "Fall
schedule.pdf removed", and the list reads again without losing its rows (140904,
CH-14908). Each lands with the success haptic (the shell's 11702). A stage
change is silent on success beyond the polite announcement (141803).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 140901 | CH-14905 | `A_PROSPECT_IS_ADDED` | A prospect is added |
| 140902 | CH-14906 | `CHANGES_TO_A_PROSPECT_ARE_SAVED` | Changes to a prospect are saved |
| 140903 | CH-14907 | `A_PROSPECT_IS_DELETED` | A prospect is deleted |
| 140904 | CH-14908 | `A_DOCUMENT_IS_ADDED_OR_REMOVED` | A document is added or removed |

From the shell (P001): 10901 CHANGE_LANDED.

## 10 — Warning

Status: N/A — Recruiting warns about nothing before it happens. The one thing

that could go wrong without the coach noticing, losing a prospect or a document,
is a confirmation (category 11), and nothing else on the page needs a caution, a
limit notice or a soft block.

## 11 — Destructive

Status: DEFINED

Deleting a prospect asks first, and says what goes with them: "Delete Mason
Reilly?" with "This removes them from your list, with their notes and documents.
This can't be undone." On desktop Delete prospect is in the panel's overflow
menu beside Edit (P014 finding #3, 2026-10-08) and asks in a dialog with Keep
them and Delete prospect; on the phone it is an action sheet with Delete
prospect in red and Cancel apart below it (141101, CH-14501). The question
opens silently and the warning haptic lands with the delete (141702, CH-14702). Typing the name is not asked. Removing a
document asks too (141102, CH-14502). Nothing is deleted optimistically: the
question stays open, and the prospect stays, until the server has answered.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 141101 | CH-14501 | `DELETE_PROSPECT_FROM_THE_PANEL_OR_THE` | Delete prospect, from the panel (desktop) or the edit sheet (phone) |
| 141102 | CH-14502 | `REMOVE_A_DOCUMENT` | Remove a document |

## 12 — State preservation

Status: DEFINED

A save that fails leaves the dialog or sheet open with every field as it was
typed, so nothing has to be typed again (141201, CH-14910). An upload that fails
keeps the title and the category chosen (140605, CH-14005). The stage filter and
the search come back when the coach returns to the page in the same tab, kept
per team (`useChSessionState`), so one team's stage is never applied to
another's list. The sort is remembered in this browser (`localStorage`). The
open prospect is not kept; a link with `?prospect=` opens one.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 141201 | CH-14910 | `A_SAVE_FAILS` | A save fails |

## 13 — Optimistic UI

Status: DEFINED

A stage is saved the moment it is picked, so the prospect is in the new stage
before the server has answered: the row's chip, the panel's control, the
pipeline's counts and shares (141301, CH-14909). If the save does not land, the
prospect goes back to the stage it was in, the toast says so with a Retry
(140603, CH-14003), and Retry moves them again and, if that fails too, puts them
back again. Each prospect's stage saves by itself, so a second prospect can be
moved while the first is saving. A Retry never puts its stage over a newer one,
picked here or by another coach: it says which stage the prospect is in now.
When a refresh brought a newer stage during a save that then failed, the prospect
goes to that one and no Retry is offered. The move and its undo are both inside the action, so a thrown error
is undone as well. Nothing else on the page is optimistic: an add, an edit, a
delete and every document write wait for the server.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 141301 | CH-14909 | `A_STAGE_IS_PICKED` | A stage is picked |

## 14 — Retry / recovery

Status: DEFINED

Retry on a failure toast runs the same action again with the same arguments,
with everything that follows a write (the move, the undo, the list read, the
closing of the dialog) inside it, so a retry finishes the whole job (141401,
CH-14911). A stage's Retry first checks that no newer stage was picked, and sends
nothing over one. Try again on the list's notice and on the Documents notice read them
again (140608, 140609). The shell's Retry and Try again apply (11401, 11402).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 141401 | CH-14911 | `A_WRITE_FAILS_OR_THE_LIST_DOES` | A write fails, or the list does not load |

From the shell (P001): 11401 ROUTE_TRY_AGAIN, 11402 TOAST_RETRY.

## 15 — Data freshness / sync

Status: DEFINED

The server's list is the page's source: after a write, or Try again, the server
sends a fresh list and it replaces the page's copy, so a retry after a failed
read shows the prospects and never "your list starts here" (141501, CH-14912). A
prospect's documents are read when it opens, and again after an upload or a
removal, keeping their rows on screen while they do (140904). Dates in the list
resolve from the server's clock and the UTC calendar until the browser knows its
own zone, so there is no mismatch at hydration. There is no live feed: the list
belongs to one coach's team and changes when they change it.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 141501 | CH-14912 | `THE_SERVER_SENDS_A_FRESH_LIST` | The server sends a fresh list (after a write, or Try again) |

## 16 — Micro animation

Status: DEFINED

A stage in the pipeline lifts its ring 1px on hover, and while it is the
filter its column is tinted and ringed and its count is brass (on the phone the
ring is the coin's), in the quick duration (141601, CH-14601), and picking or
letting go of a stage settles the list in, never when the kept stage returns or
as a search is typed (141603, CH-14603). A prospect opens on the phone by
sliding in over the list and back out on pop, in the base duration, and settles
at once with reduced motion (141602, CH-14602). On the phone a press lays the
row press tint over a stage's coin (141601, CH-14601), and a prospect row, the
sort, the Stage, Email and Call keys, the Stage row, a document, its remove key
and an empty part's action take the row press tint for the press beat, never a
scale (141604, CH-14604). A key presses in about 6px and springs back through
the shell's press (11606), while a prospect row deepens its tint instead; there
is no first-paint rise; reduced motion and Animations off remove all of it
(11608). A landed move to Committed shows a 1px gilt rule under the stage at
once, with no draw (CH-14806; MOTION-AND-VISUAL 3.1, 3.12); it is at rest on
every committed prospect. This page's own CSS
uses only the v2 tokens (D-64).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 141601 | CH-14601 | `HOVERING_OR_PRESSING_A_STAGE_IN_THE` | Hovering or pressing a stage in the pipeline |
| 141602 | CH-14602 | `A_PROSPECT_OPENS_ON_THE_PHONE` | A prospect opens on the phone |
| 141603 | CH-14603 | `PICKING_A_STAGE_IN_THE_PIPELINE_OR` | Picking a stage in the pipeline, or letting it go |
| 141604 | CH-14604 | `PRESSING_A_ROW_OR_A_KEY_ON` | Pressing a row or a key on the phone |

From the shell (P001): 11601 CH-1601, 11602 CH-1602, 11603 CH-1603,
11604 CH-1604, 11605 CH-1605, 11606 CH-1606, 11607 CH-1607, 11608 CH-1608,
11609 CH-1609, 11610 CH-1610, 11611 CH-1611, 11612 CH-1612, 11613 CH-1613,
11614 CH-1614, 11615 CH-1615, 11616 CH-1616, 11617 CH-1617, 11618 CH-1618,
11619 CH-1619, 11620 CH-1620, 11621 CH-1621, 11622 CH-1622.

## 17 — Haptic

Status: DEFINED

v2 grammar (D-70): selection when a stage is picked as the filter or as a
prospect's stage, when a row is opened and when a sort is chosen (141701,
CH-14701); warning when Delete prospect is tapped, before the question (141702,
CH-14702); success for a landed save or send (11702), except a move to
Committed, whose success lands with its gilt rule, once the save has and the
phone's stage sheet has closed (CH-14806); error when a write fails (11703).
Every other tap is silent.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 141701 | CH-14701 | `A_STAGE_IS_PICKED_AS_THE_FILTER` | A stage is picked, as the filter or as a prospect's stage; a row is opened; a sort is chosen |
| 141702 | CH-14702 | `DELETE_PROSPECT_IS_TAPPED` | Delete prospect is tapped |
| 141703 | CH-14703 | `STORAGE_TURNS_A_FILE_DOWN` | Storage turns a file down (CH-14107, CH-14108) |

From the shell (P001): 11701 CH-1701, 11702 CH-1702, 11703 CH-1703,
11704 CH-1704, 11705 CH-1705, 11706 CH-1706, 11707 CH-1707, 11708 CH-1708,
11709 CH-1709.

## 18 — Accessibility

Status: DEFINED

The pipeline is one group named "Filter by stage", each stage a toggle named
"Offered, 1 prospect" with its pressed state; with no prospects at all the
pipeline is not drawn (141801, CH-14801). The prospects are a real table with a
caption and column headers, each name one button, the open one `aria-current`;
on the phone a list of buttons named with the prospect, class and stage (141802,
CH-14802). The stage control is a radio group that arrow keys move, and the new
stage is announced politely once it has saved (141803, CH-14803). A refused save
puts each message beside its field with `role="alert"`, marks it `aria-invalid`
and moves focus to the first (141804, CH-14804). Email and Call are real links,
`mailto:` and `tel:`, named by what they do (141805, CH-14805). Dialogs and
sheets are native `<dialog>`s that hold focus and return it on close, and the
pushed phone screen is named by its title (the shell's 11809).

CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808, 11809
CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813, 11814
CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822, 11819
CH-1830, 11820 CH-1831, 11821 CH-1832, 11822 CH-1840, 11823 CH-1841, 11824
CH-1842, 11825 CH-1816.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 141801 | CH-14801 | `A_SCREEN_READER_REACHES_THE_PIPELINE` | A screen reader reaches the pipeline |
| 141802 | CH-14802 | `A_SCREEN_READER_MOVES_THROUGH_THE_PROSPECTS` | A screen reader moves through the prospects |
| 141803 | CH-14803 | `A_STAGE_IS_CHANGED` | A stage is changed |
| 141804 | CH-14804 | `A_SAVE_IS_REFUSED` | A save is refused |
| 141805 | CH-14805 | `EMAIL_AND_CALL` | Email and Call |
| 141806 | CH-14806 | `A_PROSPECT_IS_MOVED_TO_COMMITTED_AND` | A prospect is moved to Committed and the save lands |
| 141807 | CH-14807 | `EMAIL_AND_CALL_FOR_A_DIVISION_I` | Email and Call for a Division I prospect before June 15 of their sophomore year |
| 141808 | CH-14808 | `THE_RECRUITING_CALENDAR_LINE` | The recruiting calendar line |

From the shell (P001): 11801 CH-1801, 11802 CH-1802, 11803 CH-1803,
11804 CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808,
11809 CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813,
11814 CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822,
11819 CH-1830, 11820 CH-1831, 11821 CH-1832, 11824 CH-1842, 11825 CH-1816,
11826 CH-1817, 11827 CH-1823, 11828 CH-1824.

## 19 — Responsive layout

Status: DEFINED

At 820px and below Recruiting is the phone build from the owner's boards, never
a shrunken desktop: the top bar reads Recruiting with "‹ More", a prospect is a
pushed screen, and the edit form, the stage picker and delete are bottom sheets
(141901, CH-14914). The desktop list reflows by its own width (container
queries), so a narrow canvas drops columns instead of scrolling the page. The
phone chrome (the tab bar, the safe areas, the top bar) is the shell's (11901).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 141901 | CH-14914 | `THE_PHONE` | The phone |

From the shell (P001): 11901 PHONE_CHROME.

## 20 — Keyboard / input

Status: DEFINED

Enter in a field of the form saves it through the same checks as the button, Esc
closes a dialog or clears the search, and arrow keys move the stage (142001,
CH-14913). Text fields are 16px on the phone so iOS does not zoom, and every
control has a 44px hit area. The shell's edge swipe pops the pushed phone screen
(12001).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 142001 | CH-14913 | `KEYBOARD` | Keyboard |

From the shell (P001): 12001 CH-1906, 12002 CH-1907, 12003 CH-1908.

## 21 — Performance

Status: DEFINED

Recruiting is read once on the server, in one pass, and arrives whole; a
prospect's documents are read only when it opens, so the page never waits for a
file list it may not show. There are no requests after first paint except a
write, Try again and a prospect's documents. A slow click is the shell's
(12101).

From the shell (P001): 12101 CH-1954.

## 22 — Analytics

Status: DEFINED

The shell records rage, dead and slow clicks for every page (12201 to 12203).
Recruiting adds no events of its own; its breadcrumbs are error context, not
analytics.

From the shell (P001): 12201 CH-1951, 12202 CH-1952, 12203 CH-1953.

## 23 — Logging / observability

Status: DEFINED

Failures are reported, server reads logged and intents breadcrumbed. A refused
write is reported at low severity and a thrown one at the default, under surface
`recruiting` and the write's own name (`recruiting.add`, `.save`, `.stage`,
`.delete`, `.upload`, `.removeDocument`, `.openDocument`); a crash is reported
high under its section (`recruiting.pipeline`, `.list`, `.panel`). A failed list
read logs through `chLogServer('recruiting', 'prospects')`, and each intent
leaves a `chTrail` breadcrumb before anything is sent. The shell's failure
reporting applies (12301).

From the shell (P001): 12301 FAILURES_REPORTED.

## 24 — CI / automated test

Status: DEFINED

`src/clubhouse/__tests__/recruiting.test.tsx` names every catalog code of kinds
0 to 5 that is not marked preview, in a test title, and forces it (motion,
CH-14601 and CH-14602, is preview-checked only). The stage save and its
rollback, the delete confirmation, search, filter and sort, the role gate and a
failed upload each fail when the code they guard is broken (VERIFY.md, mutation
checks). The shell's convention applies (12401).

From the shell (P001): 12401 TESTS_NAME_CONTRACTS.

## 25 — Helm Bridge action

Status: DEFINED

What the Bridge does with this page (owner decision D4, plan §6): it opens the
page as a dossier, reads the signals the page sends, and builds the page's
context pack for Claude Duet. The rows below are the Bridge's, not the page's,
so they never count as the page's own contract (B11 drift list 8).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 142501 | — | `OPEN_IN_BRIDGE` | The Bridge opens P014 Recruiting as a dossier (B02): its contract, states, controls, actions and docs, read from the graph this deploy shipped with. |
| 142502 | — | `SIGNAL_THE_BRIDGE_READS` | P014 Recruiting's signals (views, actions, outcomes, failures) reach the Bridge through POST /api/ch/signal and are read against the graph (plan §4). |
| 142503 | — | `CONTEXT_PACK` | The Duet desk (B13) builds P014 Recruiting's context pack: the contract, the code, what to read, how to reproduce and what done means (plan §9.1). |
