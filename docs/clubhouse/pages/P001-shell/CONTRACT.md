# P001 — Shell: page contract

Popup sizing, native top-layer placement and description association follow the
[popup audit](../../POPUP_AUDIT.md). Long content remains scrollable within the
available viewport; source/browser checks do not grant physical-device
acceptance.

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

Shared Menu, TeamSwitch, OfflineBanner and Toast now use zero-duration
transitions when motion is disabled.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current contract audit — 2026-10-06

The manifest reports complete contract coverage and 8 mapped actions. Existing
Bridge IDs, catalog rows and generated contract tables remain authoritative.
Nested overlays must retain scroll and restore focus; check keyboard dismissal
and VoiceOver isolation.

The [all-page audit](../../ALL_PAGE_AUDIT.md#p001-shell) distinguishes
implemented/tested behavior from open runtime acceptance; this pass does not
reserve new IDs or mark manual contracts verified.
<!-- clubhouse:release-audit:end -->

Everything the Clubhouse frame promises on every page, by the 25 V2 categories
(D-69): the sidebar, the top bar and bell, the phone section strip and account
sheet (which replaced the tab bar and the More sheet on 2026-10-13; contracts
written for those keep their IDs and now hold for their replacements), the
offline banner, the toasts, the route error views and the not-rebuilt notice. A
contract's number is its Bridge ID (D-68: namespace 1, category, item); `Code`
is the catalog code on the element and in the test
(`docs/clubhouse/catalog/shell.md`). Rows without a code are behaviours with no
single element, recorded in `config/clubhouse/bridge-contracts.json` by hand.
Every other page inherits these and names them where they carry a category.
`clubhouse:check` holds this file to the registry.

## 01 — Default / core UI

Status: DEFINED

The frame around every page (10102), a page change that opens the new page at
the top (10101), and a team switch that reads every screen again for the new
team (10103).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 10101 | CH-1904 | `MOVING_TO_ANOTHER_PAGE_2` | Moving to another page |
| 10102 | — | `SHELL_READY` | Every Clubhouse page opens in the frame: on wide screens the sidebar, the top bar with the bell and the page; on a phone the page with the role's tab bar and More sheet. |
| 10103 | — | `TEAM_SWITCH_READS_EVERY_SCREEN_AGAIN` | Switching teams sets the active team on the server (the same action Fairway uses), then refreshes the page so the layout, the sidebar's next event and Roster badge, and the page itself read for the new team; the route remounts for the new team, so a search, an open panel or a live feed the old team's screen held does not carry over, while a refresh for the same team keeps its state. |

## 02 — Initial loading / skeleton

Status: DEFINED

The bell's own skeleton rows (10201). Each page owns its route skeleton, built
from the shared shapes (`Skeleton`, `SkelLine`, `SkelRows`, `SkelRule`); the
shell fades it in over base as it mounts (11609; the 150ms hold ended with
F-37), and on desktop Ledger pages draws a block placeholder as a rule with two
lines of type, never a filled card. On the phone the shell draws a pushed page's
bar from its address while the page loads and in the server's first paint
(10202, since 2026-10-08): the back link and title stand where the page's own
bar puts them, so nothing in the bar moves when it arrives. The query decides a
Settings section's bar and a coach's player's on Stats, a form's back is its
Cancel, and a full-screen flow hides the phone chrome (the section switch and
the dock) from its first frame.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 10201 | CH-1401 | `THE_BELL_IS_LOADING_ITS_LIST` | The bell is loading its list |
| 10202 | CH-1402 | `A_PHONE_PAGE_OPENED_FROM_MORE_OR` | A phone page opened from More, a page below another (a qualifier, its selections, a round, recovery), or a coach's full-page form (a new or edited qualifier) is loading or still arriving from the server |

## 03 — Background loading / refresh

Status: DEFINED

The bell reads its list again on every open, and a list already shown stays
while it does (10301), and stays too when that read fails; any failed
notifications read, or no session, is the bell's didn't-load notice (10602),
never "You’re all caught up" (placeholders 2026-12-03 #2). A player's polled
badge counts (Team Hub, Messages, the bell's count) hold the value they last
showed when a count's read fails, never 0 (CH-1212, #14). The Roster badge, a player's round in progress and a
coach's role are read on the server with each page load; a failed round or role
read keeps what the shell last knew in this session (GAP-S-14). The sidebar's
next event was cut on 2026-11-07, with its read. A stored link (a bell row, a
universal link, a tapped push) to the screen already open that names another
item through its query (`?conversation=`, `?event=`) mounts that screen again
once the new address arrives, so the item opens as it does from any other
screen; the screen's own address changes (a week, a tab) keep its state
(`shell/relink.ts`). Join, staff invite, sign-up and demo links stay in Safari,
since the app never shows those pages: the exclusions in
`public/.well-known/apple-app-site-association` come from the same list the app
refuses by (`src/lib/native/account-creation-routes.ts`), and a test holds the
two together.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 10301 | — | `BELL_REFRESHES_ON_OPEN` | The bell reads its list again every time it opens; a list already shown stays on screen while the new one loads. |

## 04 — Empty

Status: DEFINED

A page not rebuilt yet (10401), an empty bell (10402), a bell filter with
nothing (10403), no next event (10404; since 2026-11-07 the sidebar has no
next-event card, so this state is never drawn; the week's events are on Home),
and a team that is a plain label because there is nothing to switch to (10405).
Each page's own first-run and filtered empties are in its contract.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 10401 | CH-1301 | `A_PAGE_THAT_HASNT_BEEN_REBUILT_IN` | A page that hasn't been rebuilt in Clubhouse |
| 10402 | CH-1302 | `THE_BELL_HAS_NOTHING` | The bell has nothing |
| 10405 | CH-1305 | `A_COACH_WITH_ONE_TEAM_A_COACH` | A coach with one team, a coach who cannot switch (an assistant on several teams), or a player |
| 10406 | CH-1306 | `A_DASHBOARD_URL_THAT_MATCHES_NOTHING_OR` | A dashboard URL that matches nothing, or an id that answered with no row (a deleted round, player, plan or drill, or a malformed id), inside the Clubhouse shell |
| 10407 | CH-1307 | `MORE_UNREAD_THAN_THE_BELL_LISTS` | More unread than the bell lists |

## 05 — Validation

Status: N/A — the shell takes no typed input. Fields and their validation belong

to the pages (for example Settings and Messages).

## 06 — Server / system error

Status: DEFINED

Mark all read fails (10601); a team switch fails (10611); the bell's list
doesn't load (10602); the five route error views (10603 to 10607), each with its
own words and recovery, drawn as the page empty in the danger tone; the two
sidebar reads that hide rather than show something wrong (10608, 10609); and,
for every page, one notice with one Try again when two or more of its parts fail
(10612, `PageNotice`) or two or more of its sections crash in the browser
(10613, `SectionGroup` and `SectionGroupNotice`), and the danger page when its
one read fails (10614, `EmptyState size="page" tone="danger"`).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 10601 | CH-1001 | `MARK_ALL_READ_IN_THE_BELL_FAILS` | "Mark all read" in the bell fails |
| 10602 | CH-1201 | `THE_BELLS_LIST_DOESNT_LOAD` | The bell's list doesn't load |
| 10603 | CH-1202 | `THE_PAGE_WAS_BUILT_FOR_AN_OLDER` | The page was built for an older version |
| 10604 | CH-1203 | `GOLFHELM_UPDATED_WHILE_THE_PAGE_WAS_OPEN` | GolfHelm updated while the page was open |
| 10605 | CH-1204 | `THE_SERVER_IS_BUSY` | The server is busy |
| 10606 | CH-1205 | `THE_CONNECTION_DROPPED_MID_LOAD` | The connection dropped mid-load |
| 10607 | CH-1206 | `ANYTHING_ELSE_CRASHED_THE_PAGE` | Anything else crashed the page |
| 10609 | CH-1208 | `THE_ROSTER_BADGES_JOIN_REQUESTS_DONT_LOAD` | The Roster badge's join requests don't load |
| 10610 | CH-1002 | `SIGNING_OUT_FROM_THE_PHONES_MORE_SHEET` | Signing out from the phone's account sheet fails |
| 10611 | CH-1003 | `SWITCHING_TEAM_FAILS` | Switching team fails (a head coach on more than one team) |
| 10612 | CH-1209 | `TWO_OR_MORE_PARTS_OF_A_PAGE` | Two or more parts of a page don't load |
| 10613 | CH-1210 | `TWO_OR_MORE_SECTIONS_OF_A_PAGE` | Two or more sections of a page crash in the browser |
| 10614 | CH-1211 | `A_PAGES_ONE_READ_DOESNT_LOAD_SO` | A page's one read doesn't load, so nothing can show under its head |
| 10615 | CH-1270 | `DELIVER_NOW_IN_THE_BELL_IS_REFUSED` | Deliver now in the bell is refused (P-10) |
| 10616 | CH-1271 | `A_PLAYERS_PUSHES_ARE_HELD_FOR_CLASS` | A player's pushes are held for class (P-10) |
| 10617 | CH-1004 | `OPENING_OR_CLEARING_A_NOTIFICATION_THE_SERVER` | Opening or clearing a notification: the server did not keep the read (it answered `success: false`, or the call failed) |
| 10618 | CH-1005 | `REPORT_A_PROBLEM_DIDNT_SEND_SENTRY_REFUSED` | Report a problem (CH-1912) didn't send: neither Sentry nor the owners' email took it (refused, not answered in 12 seconds, or not set up), or the device is offline |
| 10619 | CH-1006 | `SEND_A_SUGGESTION_DIDNT_SEND_THE_SERVER` | Send a suggestion (CH-1913) didn't send: the server refused it (signed out, empty, too long), the ops mail isn't configured or Resend refused it, the request failed, the person sent five in the last hour, or the device is offline |
| 10620 | CH-1955 | `SOMETHING_ON_THE_PAGE_FAILS_AND_NOTHING` | Something on the page fails and nothing catches it (an error in a tap handler, a timer or a promise), while the page stays on screen |
| 10621 | CH-1212 | `A_PLAYERS_BADGE_COUNT_DOESNT_READ` | A badge count doesn't read (a player's announcements, tasks, travel, messages or calendar notifications; a coach's calendar notifications) |
| 10690 | CH-1290 | `A_ROUTE_FAILS_TO_LOAD_WHILE_THE` | A route fails to load (a transient or load error) while the device is offline (GAP-S-05, GAP-S-30, GAP-S-35) |

## 07 — Network / offline

Status: DEFINED

The banner under the top bar (10701), a save over five seconds says so once
(10702), a save while offline is refused before anything is sent (10703; the one
exception is a Messages text, which waits on the device and sends itself when the
signal returns, P007 70702, owner pick MSG-1 of 3 Dec 2026), and
Try again while offline says so instead of failing again (10704). Every page
inherits all four.

In the iPhone app a pull from the top of a phone page reads the page again
(10705, owner-approved 2026-10-08), with its own motion (11622) and haptic
(11709). It starts only at the very top, with no screen pushed, no sheet open
and no full-screen flow. Mobile Safari keeps its own pull.

Slow feedback belongs to its request. Completion, replacement or unmount ends
its notice, including one already displayed; it cannot remove a newer notice.
This cancels feedback only. Pending writes, recovery identities and save guards
continue to follow their existing action contracts. Ordinary confirmations
remain four seconds and errors eight seconds.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 10701 | CH-1901 | `THE_DEVICE_GOES_OFFLINE` | The device goes offline |
| 10702 | CH-1902 | `A_SAVE_TAKES_LONGER_THAN_5_SECONDS` | A save takes longer than 5 seconds (forms, switches and CoachHelm settings) |
| 10703 | CH-1903 | `SOMEONE_SAVES_WHILE_OFFLINE` | Someone saves while offline |
| 10704 | CH-1905 | `SOMEONE_PRESSES_TRY_AGAIN_ON_A_NOTICE` | Someone presses Try again on a notice, or on a page that didn't load, while offline |
| 10705 | CH-1909 | `IN_THE_IPHONE_APP_PULLING_A_PHONE` | In the iPhone app, pulling a phone page down from its top |
| 10706 | CH-1910 | `TWO_NOTICES_ABOUT_THE_SAME_THING_IN` | Two notices about the same thing in a row (Conversation muted, then Notifications back on) |
| 10707 | CH-1912 | `SOMEONE_PICKS_REPORT_A_PROBLEM_THE_DESKS` | Someone picks Report a problem: the desk's account menu (beside Help), the phone's account sheet (under Help) or the command palette (an action, found by "report", "bug", "wrong", "broken") |
| 10708 | CH-1913 | `SOMEONE_PICKS_SEND_A_SUGGESTION_THE_DESKS` | Someone picks Send a suggestion: the desk's account menu (under Report a problem), the phone's account sheet (under Report a problem) or the command palette (an action, found by "suggest", "idea", "feedback", "feature") |
| 10709 | CH-1915 | `A_VISITOR_ARRIVES_IN_THE_DEMO_ONCE` | A visitor arrives in the demo (`/golf/dashboard?demo=1`), once per visit |
| 10710 | CH-1914 | `THE_PHONE_REPORTS_NO_NETWORK_AND_SOMEONE` | The phone reports no network and someone opens another page that isn’t held on the phone yet: a link, a row, a tab or a move the app makes itself |
| 10711 | CH-1916 | `A_PAGES_LOADING_SCREEN_HAS_STOOD_FOR` | A page's loading screen has stood for 4 seconds |
| 10790 | CH-1990 | `A_SAVE_STILL_HASNT_ANSWERED_AFTER_20` | A save still hasn’t answered after 20 seconds (GAP-S-31) |
| 10791 | CH-1991 | `SOMEONE_PRESSED_CANCEL_ON_CH_1990_OR` | Someone pressed Cancel on CH-1990, or presses Save again while that stopped save is still out |

## 08 — Permission / authorization

Status: DEFINED

Clubhouse renders only for a coach or a player with the flag on (10801); the
same check guards the held server actions. Each role sees only its own
navigation, and an address not rebuilt for that role shows the not-rebuilt
notice, never another role's page (10802). Only a head coach staffed on more
than one team is offered the team switch, and the server refuses anyone else
(10803). Who may read or change what is decided by the server actions and RLS,
never by the frame; the pages name their own gates.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 10801 | — | `CLUBHOUSE_GATE` | Clubhouse renders for a coach or a player (isClubhouseFor); it is the only coach and player UI since Fairway's retirement (owner, 2026-11-14). Anyone with no dashboard role gets no Clubhouse screen, and held server actions refuse them through the same check. |
| 10802 | — | `ROLE_SCOPED_NAV` | Each role sees only its own navigation (D-66), and an address not rebuilt for the viewer's role shows the not-rebuilt notice inside the Clubhouse frame, never another role's page or a Fairway page. |
| 10803 | — | `TEAM_SWITCH_IS_A_HEAD_COACHS` | Only a head coach staffed on more than one team is offered the team switch (canSwitchTeams and two or more teams), the same gate setActiveTeam enforces: a coach on one team, an assistant on several, and a player see the team as a plain label, and a forged or unstaffed team id is refused by the server, so the switch can never be wider than the server's answer. |
| 10804 | CH-1911 | `IN_THE_IPHONE_APP_ONCE_A_LAUNCH` | In the iPhone app, once a launch at most, while iOS has not asked about push and the person has not answered this ask in either UI (the stored answer is shared with the current app's ask): a page has held for 4 seconds, nothing else is open or focused, and it is not round entry, onboarding or Settings |

## 09 — Success

Status: DEFINED

A change that lands fires the success haptic and names itself in a toast; an
instant switch shows no toast (10901, D-70). Every page's saves go through this.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 10901 | — | `CHANGE_LANDED` | A change made through useAction that lands fires the success haptic and names itself in a toast; an action with no done line (an instant switch) shows no toast, its new position being the confirmation. |

## 10 — Warning

Status: N/A — the shell raises no warnings of its own. A slow save is a network

state (10702), and the pages own their partial-success warnings.

## 11 — Destructive

Status: N/A — the frame has none of its own. It hosts one question that is Messages'

(CH-7036, P007): when a sign out would lose something, "Sign out and lose them"

(CTL-P001-101) stands beside Stay signed in, which has the focus. Every other

destructive action is a page's and asks first there.

## 12 — State preservation

Status: N/A — the frame holds nothing the user typed. A refused offline save

changes nothing (10703), and the pages keep their own drafts (for example
Messages 71202). Since 2026-10-17 the frame keeps one choice of the user's: the
sidebar folded to its icon rail (RailToggle), in the `ch_rail` cookie, read by
the layout so a reload draws the same layout first.

## 13 — Optimistic UI

Status: DEFINED

Mark all read and opening a notification update the bell at once; a failed Mark
all read puts the rows back (11301).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 11301 | — | `BELL_MARK_ALL_OPTIMISTIC` | Mark all read clears the unread rows at once and puts them back when the write fails (with CH-1001); opening an unread notification marks it read at once. |

## 14 — Retry / recovery

Status: DEFINED

A crashed page offers Try again, or Reload after an update, with the number of
tries (11401). Every error toast carries Retry, which runs the same action again
(11402). The route boundary also retries a transient failure once by itself
after two seconds when the tab is visible (at most twice per route per session);
that part is the shared `RouteErrorBoundary`'s and is not tested here.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 11401 | — | `ROUTE_TRY_AGAIN` | A page that crashes shows its error view with Try again (Reload after an update), locked while it retries, the number of tries, and Back to Home. |
| 11402 | — | `TOAST_RETRY` | Every error toast from useAction carries Retry, which runs the same action with the same arguments again. |

## 15 — Data freshness / sync

Status: N/A — the shell keeps no data that can go stale on screen: the bell

re-reads on open (10301) and the sidebar reads come with each page. The one
exception is a player's held-pushes row (P-10), which reads the shared class-day
cache (refreshed on focus and every five minutes) and re-reads it after Deliver
now; a payload older than 15 minutes is not trusted. A page built for an older
version, or one open across an update, is caught as a route error (10603,
10604).

The iPhone app's pull to refresh (10705) reads a page again on demand; the
shell keeps nothing of its own that it refreshes.

## 16 — Micro animation

Status: DEFINED

v2 motion (D-64) for every page: the route reveal, the account sheet and the
section strip, menus and the bell, toasts, the offline banner, the press, the
focus ring, reduced motion, the skeleton delay, pushed screens, sheet drags, the
phone bell, the sidebar's gliding plate, a toast held or thrown, the segmented
pill, content swaps, and the press on a choice or the feature card, which tints
or shades and never scales (11601 to 11617). Since 2026-10-08 (a D-64 extension,
a lead decision under the owner's full-auto brief, owner-confirmed), what moves
and can be interrupted or thrown rides the D-64 springs (`CH_SPRINGS`, bounce 0
to 0.1): the More and bell sheets, pushed screens, the plate, the pill and a
swap's incoming copy. Sheets rubber-band past their open position, spring back
from the finger's speed, drag from their body at the top, and carry a throw into
the close (11611).

Approved by the owner on 2026-10-08: the page beneath a pushed screen draws
back about a quarter of the width and dims, on the screen's own curves, frame
by frame (11618); a page that arrives in place of its route skeleton fades in
over the press beat, never on a first paint (11619); a held switch's thumb
stretches toward its travel (11620); a Mac trackpad scrolls the desktop canvas
natively while a notched wheel still eases (11621); and the iPhone app's pull
to refresh rubber-bands, holds at its spinner and springs home (11622). Reduced
motion and Animations off keep each still or instant.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 11601 | CH-1601 | `MOVING_TO_ANOTHER_PAGE` | Moving to another page, or its first load |
| 11602 | CH-1602 | `OPENING_MORE_ON_A_PHONE` | Opening the account sheet on a phone (the strip's Account pill; once More) |
| 11603 | CH-1603 | `OPENING_THE_BELL_OR_ANY_MENU` | Opening the bell or any menu |
| 11604 | CH-1604 | `A_TOAST_ARRIVES_OR_LEAVES` | A toast arrives or leaves |
| 11605 | CH-1605 | `GOING_OFFLINE_OR_BACK_ONLINE` | Going offline or back online |
| 11606 | CH-1606 | `PRESSING_ANY_BUTTON_ROW_OR_TAB` | Pressing a key (a `.ch-btn`, or anything marked `data-ch-press`, up to 240px wide) |
| 11607 | CH-1607 | `THE_FIRST_TAB_ON_A_PAGE` | The first Tab on a page |
| 11608 | CH-1608 | `ANIMATIONS_OFF_IN_SETTINGS_OR_THE_OS` | Animations off in Settings, or the OS asks for reduced motion |
| 11609 | CH-1609 | `A_PAGE_OR_SECTION_IS_LOADING` | A page or section is loading |
| 11610 | CH-1610 | `A_PHONE_SCREEN_IS_PUSHED_OR_POPPED` | A phone screen is pushed (a thread, details, a new message) or popped |
| 11611 | CH-1611 | `SOMEONE_DRAGS_A_PHONE_SHEET_DOWN_BY` | Someone drags a phone sheet (More, the bell, any `Modal`, and the pages' own sheets) by its grab or header, or by its body once that is scrolled to the top |
| 11612 | CH-1612 | `OPENING_THE_BELL_ON_A_PHONE` | Opening the bell on a phone |
| 11613 | CH-1613 | `CHANGING_PAGES_FROM_THE_SIDEBAR` | Changing pages from the sidebar |
| 11614 | CH-1614 | `A_FINGER_HOLDS_A_TOAST_OR_THROWS` | A finger holds a toast, or throws it |
| 11615 | CH-1615 | `A_SEGMENTED_CONTROLS_CHOICE_CHANGES` | A segmented control's choice changes |
| 11616 | CH-1616 | `CONTENT_SWAPS_INSIDE_A_FIXED_FRAME` | Content swaps inside a fixed frame (a tab's panel, a chart's mode, a window's figures, a pager) |
| 11617 | CH-1617 | `PRESSING_A_SEGMENTED_CONTROLS_OPTION_OR_A` | Pressing a segmented control's option or a pill that isn't on, or the kit's feature card as a link or a button |
| 11618 | CH-1618 | `THE_PAGE_BENEATH_A_PHONE_SCREEN_AS` | The page beneath a phone screen as the screen is pushed or popped (a thread, details, a profile, a prospect, a read) |
| 11619 | CH-1619 | `A_PAGE_ARRIVES_IN_PLACE_OF_ITS` | A page arrives in place of its route skeleton after a navigation |
| 11620 | CH-1620 | `A_FINGER_OR_THE_POINTER_HOLDS_A` | A finger or the pointer holds a switch |
| 11621 | CH-1621 | `SCROLLING_THE_DESKTOP_CANVAS_WITH_A_MAC` | Scrolling the desktop canvas with a Mac trackpad |
| 11622 | CH-1622 | `PULLING_A_PHONE_PAGE_DOWN_FROM_ITS` | Pulling a phone page down from its top, in the iPhone app (CH-1909) |

## 17 — Haptic

Status: DEFINED

v2 haptics (D-70) for every page: a tab change, a save that lands, a failure,
the account sheet, the bell and menus, the connection dropping, picking another
team, and a finger scrubbing a slider, with the Taptic Engine warmed as it lands
(11701 to 11708). In the iPhone app a pull to refresh taps once, medium, as it
passes its trigger (11709, owner-approved 2026-10-08).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 11701 | CH-1701 | `CHANGING_TABS` | Changing section (a strip pill or a committed swipe on the bar; not the section they're on) |
| 11702 | CH-1702 | `ANY_SAVE_OR_SEND_LANDS` | Any save or send lands |
| 11703 | CH-1703 | `ANY_SAVE_OR_SEND_FAILS` | Any save or send fails |
| 11704 | CH-1704 | `OPENING_MORE_SWIPING_THE_SHEET_AWAY` | Opening the account sheet; swiping it away |
| 11705 | CH-1705 | `OPENING_THE_BELL_A_NOTIFICATION_OR_A` | Opening the bell, a notification, or a menu item |
| 11706 | CH-1706 | `THE_CONNECTION_DROPS` | The connection drops |
| 11707 | CH-1707 | `PICKING_ANOTHER_TEAM_IN_THE_SWITCHER` | Picking another team in the switcher |
| 11708 | CH-1708 | `A_FINGER_SCRUBS_A_SLIDER` | A finger scrubs a slider |
| 11709 | CH-1709 | `A_PULL_TO_REFRESH_PASSES_ITS_TRIGGER` | A pull to refresh passes its trigger (the iPhone app, CH-1909) |

## 18 — Accessibility

Status: DEFINED

Skip to content, the modal account sheet (was More), the current page and named
landmarks, announced toasts, the bell as a dialog, focus rings, axe clean, the
phone section strip (was the tab bar), pushed screens named and focused, the
phone top bar, the phone bell as a modal sheet, the team switcher on desktop and
on the phone, and every phone key reaching 44 by 44, the search field included
(11801 to 11815).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 11801 | CH-1801 | `THE_FIRST_TAB_ON_ANY_PAGE_OFFERS` | The first Tab on any page offers "Skip to content", which jumps past the navigation to the page |
| 11802 | CH-1802 | `THE_PHONE_MORE_SHEET_IS_MODAL_FOCUS` | The phone account sheet (the section strip's last pill; once the More sheet) is modal: focus moves in without scrolling, Tab stays inside, Esc closes it and focus returns to the section title without scrolling. It holds who you are, the coach's team switch, Help, Report a problem (CH-1912), Send a suggestion (CH-1913) and Sign out. The underlying page stays stationary until the full exit completes |
| 11803 | CH-1803 | `THE_CURRENT_PAGE_IS_MARKED_IN_THE` | The current page is marked in the sidebar and tab bar; the sidebar and its navigation are named landmarks; breadcrumbs mark the current page |
| 11804 | CH-1804 | `TOASTS_ARE_ANNOUNCED_CONFIRMATIONS_POLITELY_ERRORS_RIGHT` | Toasts are announced: confirmations politely, errors right away |
| 11805 | CH-1805 | `THE_BELL_PANEL_IS_A_DIALOG_IT` | The bell panel is a dialog: it takes focus on open, Esc closes it, and the filter menu works by keyboard |
| 11806 | CH-1806 | `EVERY_CONTROL_SHOWS_A_FOCUS_RING_ON` | Every control shows a focus ring on keyboard focus; text fields show their own green or ink ring instead, never two |
| 11807 | CH-1807 | `NO_AXE_VIOLATIONS_WITH_THE_BELL_OPEN` | No axe violations (WCAG 2.2 AA, contrast included) with the bell open (a sheet on the phone) and the More sheet open |
| 11808 | CH-1808 | `THE_PHONE_TAB_BAR_LISTS_THE_ROLES` | The phone section strip (section-strip.md) lists the role's sections, the old tabs first (coach: Home, CoachHelm, Calendar, Stats; player: Home, CoachHelm, Rounds, Team Hub; D-66), then the sidebar's order, then Settings and the Account pill; the current one is `aria-current`; a pill with a count is named with it ("Messages 3 new"). Shut, it is hidden and inert |
| 11809 | CH-1809 | `A_PUSHED_PHONE_SCREEN_IS_NAMED_BY` | A pushed phone screen is named by its title, and focus moves to that title; while it is up, the shell's top bar and tab bar are inert, so VoiceOver can't wander behind it |
| 11810 | CH-1810 | `ON_THE_PHONE_THE_TOP_BAR_NAMES` | On the phone the top bar names the page; a page with its own top (`PhoneTop`) gets a back link named for where it goes ("Back to More") in place of the bell |
| 11811 | CH-1811 | `ON_THE_PHONE_THE_BELL_OPENS_AS` | On the phone the bell drops the feed as lock-screen stacks under a green veil (`BellStacks`, notification-stacks.ts) instead of a popover: a modal dialog; focus moves in, Tab stays inside, Esc, a tap on the open space, the bell or a drag up closes it and focus returns to the bell; the edge swipe is off while it is up |
| 11812 | CH-1812 | `A_TOAST_RAISED_WHILE_A_DIALOG_OR` | A toast raised while a dialog or sheet is open shows inside it (on the phone, from the top), so it is seen, announced and its Retry can be tapped; a modal dialog makes everything outside it inert, which had hidden them. When the dialog closes, open toasts move back to the page |
| 11813 | CH-1813 | `ON_A_DESKTOP_A_HEAD_COACH_ON` | On a desktop a head coach on more than one team sees the sidebar's Team group heading (the team's name) as a menu button (the boards' up-down chevrons): it opens a listbox of the teams with the current one `aria-selected`; arrows, Home and End move, Enter or Space picks, Esc or Tab closes and focus returns to the button; a pick switches at once and every screen re-reads for the new team. Each other team shows its own unread messages beside its name ("Women's Golf, 2 unread messages"), read as the list opens; no number for 0 or a failed read. The account menu's teams show the same |
| 11814 | CH-1814 | `ON_THE_PHONE_THE_SAME_COACH_SEES` | On the phone the same coach sees their teams in the account sheet, under who they are, the current one marked (`aria-current`); a switch closes the sheet on the new team, a refused one leaves it open with the reason. Each other team shows its own unread messages, as CH-1813 |
| 11815 | CH-1815 | `ON_THE_PHONE_EVERY_KEY_A_FINGER` | On the phone every key a finger uses reaches at least 44 by 44: the bar's back link and text action (a pushed screen's bar has the shell bar's 44px row, with no hairline), the hero bell (its 40px disc drawn inside a 44px key, where it was), a sheet's Close (its reach leans up into the header's padding, so a title-only header no longer clips it to 43), and the search field (36px drawn, 44px to the finger; its input and clear key take their own taps, and its 16px text keeps iOS from zooming the page on focus). Measured in WebKit at 390 on 2026-10-08 |
| 11816 | CH-1820 | `ON_THE_PHONE_THE_DOCK_THE_BAND` | On the phone the dock, the band just above the tab bar, carries a page's primary controls (`ThumbDock`) and the Resume round accessory; it hides with the tab bar (a pushed screen, a full-page form) and while a field has focus (the keyboard), and the canvas grows by its height so the last row clears it. Empty, it is not drawn |
| 11817 | CH-1821 | `ON_THE_PHONE_WHILE_THE_PLAYER_HAS` | On the phone, while the player has a round in progress (touched in the last 12 hours), a parchment accessory above the tab bar reads “Round in progress, Oakmont CC · Hole 7”; one tap opens the shot screen. Not shown on the round's own screens or for a round whose screen isn't rebuilt |
| 11818 | CH-1822 | `ON_A_DESKTOP_THE_SIDEBARS_CARD_SLOT` | On a desktop the sidebar's card slot resumes the player's round in progress in place of the next event |
| 11819 | CH-1830 | `ON_A_TOUCH_SCREEN_HOLDING_A_PEEKABLE` | On a touch screen, holding a peekable object (a player's name) for about 450ms ticks once and raises its card over the dimmed, softened page where the row was, its actions listed under it (the native context menu's anatomy); the tap the hold ends with does not open the row, a scroll or drag past 8px cancels the hold, and iOS's link callout stays out of it. Esc, a tap outside or an action closes it, but not the lift that ends the hold; focus returns to the row |
| 11820 | CH-1831 | `ON_A_DESKTOP_RESTING_THE_POINTER_ON` | On a desktop, resting the pointer on it for 400ms (or focusing it from the keyboard for 600ms) opens a hover card beside it with the same actions as small keys; leaving the target and the card, Esc, or a scroll that moves the target closes it |
| 11821 | CH-1832 | `THE_PLAYER_PEEK_NAME_AND_CLASS_WHY` | The player peek: name and class, why they need a look (ink, the amber on its icon), the last round, the average and a word-sized line of the last scores; Message opens Messages with the player as the recipient (never sends), View stats and Plan 1:1 open their pages, and CoachHelm the player's deep dive (`coachhelm?view=deep-dive&player=`, not drawn until CoachHelm is rebuilt for coaches). Wired on Home's leaderboard; other pages wrap their names in `PlayerPeek` |
| 11824 | CH-1842 | `THE_SHEET_NAMES_WHAT_THE_COACH_IS` | The sheet names what the coach is looking at (“Looking at: Stats · Jonah Okafor”, from the page's trail or the navigation); a page about one player (`?player=`) also hands the chat that player as its context chip |
| 11825 | CH-1816 | `ON_THE_PHONE_THE_SECTIONS_NAME_IN` | On the phone the section's name in the top bar is the section switcher: a button with a chevron (`aria-expanded`, `aria-controls="ch-strip"`) that opens the section strip, with a dot and a spoken note while another section has something new; on a section's own page a pull down on the bar draws the strip and a sideways swipe steps to the next section |
| 11826 | CH-1817 | `A_TOAST_IS_CLOSED_WITHOUT_A_FINGER` | A toast is closed without a finger: on a device with a mouse (`hover: hover`) it has a ghost Dismiss X ("Dismiss notification"), and Esc closes it while focus is inside it. Focus goes back where it was before it came into the toast; inside an open dialog (CH-1812) Esc closes only the toast. Closing it counts as letting it run out: held work (a calendar move, CH-6015) is written |
| 11827 | CH-1823 | `THE_RESUME_ROUND_ACCESSORY_CARRIES_A_DISCARD` | The Resume round accessory carries a discard control (×) beside Resume (owner, 2026-10-31: “let me discard it”). It opens CH-1824; nothing is deleted on the tap |
| 11828 | CH-1824 | `DISCARDING_FROM_THE_ACCESSORY_ASKS_THE_SCORECARDS` | Discarding from the accessory asks the scorecard's question (CH-11515, “Discard this round?”, with the round's course and hole). Confirmed, it deletes the round on the server, then clears this device's copy, marks it discarded and drops its queued submit, and the shell reads again so the accessory goes; a refusal keeps everything and says why (CH-11009) |

## 19 — Responsive layout

Status: DEFINED

On a phone the sidebar gives way to the role's section strip and the account
sheet (11901, D-66; the strip replaced the tab bar and the More sheet's rows on
2026-10-13). The phone specs are `docs/clubhouse/phone/foundation.md` and
`docs/clubhouse/phone/section-strip.md`.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 11901 | — | `PHONE_CHROME` | On a phone the sidebar gives way to the section menu (docs/clubhouse/section-menu): the top bar's menu button opens the role's four tiles, then the rest as rows, then Account. There is no bottom tab bar. |

## 20 — Keyboard / input

Status: DEFINED

On the phone the edge swipe and the browser's back pop a pushed screen, as its
back link would (12001); a Back that iOS already animated itself pops once, with
no second slide or crossfade (12003). Tapping the tab already open pops back to
its root, then scrolls it to the top, silently (12002). Esc closes the More
sheet and the bell (11802, 11805).

One-key shortcuts (G then a letter, `/`, `?`, and a page's own letters: Home N,
Calendar N and T, Live R, a CoachHelm read's J and K) can be turned off on the
device (WCAG 2.1.4, #2874): a switch at the top of the Keyboard shortcuts sheet
and a row in Settings › Preferences › This device, one preference
(`shell/command/one-key.ts`). Off, no bare letter or symbol does anything; the
shortcuts with Cmd or Ctrl and Esc keep working, as does J and K on a focused
list row (`lib/roving.ts`). Every page letter goes through `usePageKeys`
(`shell/command/page-keys.ts`): one guard (not in a field, a dialog, menu or
list, nor with a modal open) and the command layer's desk gate
(`CH_COMMAND_DESKTOP`), so no page letter fires where the sheet that lists it
cannot open.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 12001 | CH-1906 | `ON_THE_PHONE_THE_EDGE_SWIPE_OR` | On the phone, the edge swipe or the browser's back while a screen is pushed |
| 12002 | CH-1907 | `ON_THE_PHONE_TAPPING_THE_TAB_THAT` | On the phone, tapping the strip's pill for the section already open |
| 12003 | CH-1908 | `ON_IOS_A_BACK_THAT_SAFARI_OR` | On iOS, a Back that Safari or the app's WebView animated itself (the edge swipe; `PopStateEvent.hasUAVisualTransition`, Safari 18 and later) |

## 21 — Performance

Status: DEFINED

Web vitals (INP, CLS, LCP) come from Sentry browser tracing, sampled at 20% of
sessions (12101); nothing Clubhouse-side measures them yet. The animation
features load in their own chunk after first paint (D-25); the shell's server
reads run in parallel in one pass and never take a page down.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 12101 | CH-1954 | `THE_PAGE_IS_SLOW_TO_RESPOND_OR` | The page is slow to respond or shifts after loading (INP, CLS, LCP) |

## 22 — Analytics

Status: DEFINED

Rage, dead and slow clicks are seen only through Sentry Replay (10% of sessions
plus every session with an error), with nothing on screen (12201 to 12203).
There is no Clubhouse-side detector, so most are not seen; the Bridge is where
they will be counted.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 12201 | CH-1951 | `SOMEONE_CLICKS_THE_SAME_THING_OVER_AND` | Someone clicks the same thing over and over (rage click) |
| 12202 | CH-1952 | `A_CLICK_THAT_DOES_NOTHING` | A click that does nothing (dead click) |
| 12203 | CH-1953 | `A_SLOW_RESPONSE_TO_A_CLICK` | A slow response to a click (slow click) |

## 23 — Logging / observability

Status: DEFINED

Every client failure goes through chReport with its surface and action, a
refused action at low severity; every event carries ui=clubhouse; server reads
log through chLogServer; each intent leaves a breadcrumb (12301).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 12301 | — | `FAILURES_REPORTED` | A thrown action is reported through chReport with its surface and action; a refused one at low severity; every event is tagged ui=clubhouse, and server reads log through chLogServer as clubhouse.<surface>.{read}. |

## 24 — CI / automated test

Status: DEFINED

`clubhouse:check` fails a catalog code that no test names (12401);
`shell.test.tsx`, `gate.test.ts`, `native.test.tsx` and `motion.test.tsx` force
the shell's states by their codes and Bridge IDs.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 12401 | — | `TESTS_NAME_CONTRACTS` | Every catalog code is used in code and forced by a test that names it; clubhouse:check fails a row of kinds 0 to 5 that no test names. |

## 25 — Helm Bridge action

Status: DEFINED

What the Bridge does with this page (owner decision D4, plan §6): it opens the
page as a dossier, reads the signals the page sends, and builds the page's
context pack for Claude Duet. The rows below are the Bridge's, not the page's,
so they never count as the page's own contract (B11 drift list 8).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 12501 | — | `OPEN_IN_BRIDGE` | The Bridge opens P001 Shell as a dossier (B02): its contract, states, controls, actions and docs, read from the graph this deploy shipped with. |
| 12502 | — | `SIGNAL_THE_BRIDGE_READS` | P001 Shell's signals (views, actions, outcomes, failures) reach the Bridge through POST /api/ch/signal and are read against the graph (plan §4). |
| 12503 | — | `CONTEXT_PACK` | The Duet desk (B13) builds P001 Shell's context pack: the contract, the code, what to read, how to reproduce and what done means (plan §9.1). |
