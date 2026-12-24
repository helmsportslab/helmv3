# Roster catalog (3xxx)

<!-- clubhouse:release-audit:start -->
## Catalog audit — 2026-10-06

Roster cards/list, player peek, invite, requests and read-only player view.
Check profile push/pop, note blur save, approve/decline feedback and roster
refresh without losing scroll.

See [current all-page evidence](../ALL_PAGE_AUDIT.md#p003-roster). Existing
checklist ticks and catalog identifiers retain their recorded scope. Automated
browser checks do not replace physical keyboard, gesture or
assistive-technology acceptance.
<!-- clubhouse:release-audit:end -->

Route `/golf/dashboard/roster` (coach) · code `src/clubhouse/screens/roster/`,
loader `src/clubhouse/data/roster.ts` · tests
`src/clubhouse/__tests__/roster.test.tsx` · preview `/clubhouse-preview/roster`
(`?state=empty|failed|partial|loading`).

The player's roster (owner, 2026-10-01: "the same thing as coach except they
can't click") is the same route for a player: `TeamRoster` and
`TeamRosterPhone`, loader `src/clubhouse/data/roster-player.ts`, tests
`src/clubhouse/__tests__/roster-player.test.tsx`, preview
`/clubhouse-preview/roster-player` (`?state=empty|failed|noteam|loading`).
CH-3210, CH-3211, CH-3307, CH-3308, CH-3309, CH-3807 and CH-3808 are its own;
CH-3302 is shared.

Success toasts sit next to their error. Every save goes through `useAction`, so
offline refusal (CH-1903), slow saves (CH-1902) and the commit/error haptics
(CH-1702, CH-1703) are the shell's.

## 30xx Error toasts

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-3001 | Removing a player fails | "Couldn’t remove Theo Marchetti" + "Nothing changed on the roster. Try again, or refresh if it keeps failing." Retry; the dialog stays open. Done: "Theo Marchetti removed from Varsity" | `useAction('roster.removePlayer')` | roster.test › CH-3001 |
| CH-3002 | Approving a join request fails | "Couldn’t approve Grace Liu" + "The request may have been withdrawn. Refresh to see the latest." The request comes back to the list. Done: "Grace Liu added to Varsity" | `useAction('roster.approveRequest')`, optimistic | roster.test › CH-3002 |
| CH-3003 | Declining a join request fails | "Couldn’t decline Grace Liu’s request"; the request comes back. Done: "Request from Grace Liu declined" | `useAction('roster.declineRequest')`, optimistic | roster.test › CH-3003 |
| CH-3004 | The coach's note doesn't save (on leaving the field) | "Couldn’t save your note about Theo" + "Your text is still in the field. Try again in a moment." Done: "Note saved for Theo" | `useAction('roster.coachNote')` | roster.test › CH-3004 |
| CH-3005 | The browser blocks the CSV download | "Couldn’t export the roster" + "Your browser blocked the download. Try again, or use a desktop browser." Done: "Roster exported · 7 players" | `exportCsv` | roster.test › CH-3005 |
| CH-3006 | Copying the team code or invite link fails | "Couldn’t copy the team code" + "Select it and copy it by hand." Done: "Team code copied" | `useCopyText` (Invite sheet, phone requests sheet) | roster.test › CH-3006 |
| CH-3007 | Approve all (phone requests sheet, D-55) leaves some requests unapproved | "Couldn’t approve Owen Park and Sam Reyes" + "1 of 3 added to Varsity. Those requests may have been withdrawn. Try again, or refresh to see the latest." Those requests stay listed, and Retry re-tries only them. Done: "3 players added to Varsity" | `useJoinRequests` → `useAction('roster.approveAll')`, one request at a time | roster.test › CH-3007 |
| CH-3008 | Changing a player's status (Active or Inactive) fails | "Couldn’t mark Theo Marchetti inactive" + "Nothing changed on the roster. Try again, or refresh if it keeps failing." Retry; the confirm stays open and the row keeps its status. Done: "Theo Marchetti marked inactive" (or "marked active"), and the player moves to that filter. Offline, nothing is sent (CH-1903). `updatePlayerStatus` resolves the coach's active team with the same resolver and cookie as the roster route | `useAction('roster.changeStatus')` → `updatePlayerStatus` | roster.test › CH-3008 |
| CH-3009 | Marking a player available, injured, away or a redshirt fails (row menu, the panel's or phone profile's Availability control) | "Couldn’t mark Jonah Okafor injured" + "Nothing changed on the roster. Try again, or refresh if it keeps failing." Retry. The word shows at once and goes back on failure; Retry applies it again and finishes the job. Done: "Jonah Okafor marked injured" (success haptic), with no action on the toast. No confirm: availability is display only and never changes team access (Mark inactive does). Offline, nothing is sent (CH-1903) | `useAction('roster.setAvailability')` → `setPlayerAvailability`, optimistic | roster.test › CH-3009 |
| CH-3010 | Retired 2026-10-21, never shipped: the availability note | There is no note. golf_team_members_select_v5 lets every teammate read every column of their team’s rows, so `availability_note` stays unused until a coach-only store exists (a held migration, docs/clubhouse/held/data/roster-availability.md). The number stays unused | — | retired |
| CH-3011 | The coach-only reason for an injured or away player doesn’t save (Why field, on leaving it) | "Couldn’t save the note about Ava" + "Your text is still in the field. Try again in a moment." + Retry; the text stays | — | defined |
| CH-3012 | Adding a new player to the coming events fails (Add all) | "Couldn’t add Sam to your events" + "Nothing was changed. Try again." Retry; the question stays open | `addPlayerToComingEvents`, `NewPlayerEvents` via `useAction` | new-player-events.test › CH-3012 |
| CH-3013 | Removing a waiting invite fails (Invite players › Waiting to join › Remove) | "Couldn’t remove the invite" with Retry; the row stays. Done: "Invite removed". It emails nobody, and the team’s link and code still work | `useAction('roster.removePlayerInvite')` → `removePlayerInvite` (`team-management.ts`), `InvitesWaiting` | roster-redshirt-invites.test; email-player-invites.test |
| CH-3080 | Emailing the invite to players fails (Invite players › Email them): the request fails, the coach has sent a lot of invites this hour, email is paused, or the team has no code | "Couldn’t send the invites" + the reason ("You have sent a lot of invites. Try again in a little while, or share the team code or link.", "Email invites are off right now. Share the team code or link instead."). Retry only for a failure trying again can fix; every address stays in the box. Done: "Invite sent" or "3 invites sent"; "Sent 2 of 3 invites" when some did not go, those addresses stay marked "didn’t send". An address already on the team is not mailed, and the sheet says so. Resend in Waiting to join is the same send for one address ("Couldn’t send the invite", "Invite sent") |`emailPlayerInvites` (`team-management.ts`; owner-gated customer email, `golf_player_invite`), `InviteByEmail` via `useAction` | roster-invite-email.test › CH-3080; email-player-invites.test |
| CH-3081 | Saving the roster limit fails (launch readiness F-05; the limit's sheet, from the header's Roster limit) | "Couldn’t save the roster limit" + the server's reason, with Retry; the sheet stays open with the choice. Before the held migration 20261115250000 the sheet has no Save and says changing it arrives with the next update (CH-3982). Done: "Roster limit set to 9" or "Roster limit turned off" | `useAction('roster.saveLimit')` → `saveRosterLimit` (`actions/roster-limit.ts`) | roster-limit.test › CH-3081 |
| CH-3082 | Marking a player as not counting toward the roster limit, or counting them again, fails (row menu: Doesn’t count toward the limit…, Count toward the roster limit) | "Couldn’t mark Ava Chen as not counting" (or "Couldn’t count Ava Chen toward the limit") with Retry. The mark shows at once and goes back on failure. Done: "Ava Chen doesn’t count toward the roster limit" | `useAction('roster.setExemption')` → `setRosterExemption`, optimistic | roster-limit.test › CH-3082 |

## 31xx Validation

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-3101 | A coach's note is within 200 characters of its 2,000 limit | "150 characters left" under the field, then "That’s the limit: 2,000 characters." Typing stops at the limit | `CoachNote`, `maxLength` | roster.test › CH-3101 |
| CH-3102 | Retired 2026-10-21, never shipped: the availability note’s counter | No note, so no counter (CH-3010) | — | retired |
| CH-3180 | An address typed or pasted in Email them can’t be read as an email address | The address stays in the box as a red chip, "One address can’t be read. Fix or remove it." under the box, and Send is held until it is fixed or removed. Nothing is sent, and nothing is dropped | `parseInviteEmails` (`src/lib/golf/invite-emails.ts`), `InviteByEmail` chips (`data-ch-code`) | roster-invite-email.test › CH-3180; invite-emails.test |

## 32xx Didn't load

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-3201 | The roster doesn't load | "The roster didn’t load" + "Your players are safe…" Try again. Never "No players". With join requests failing too, the page's one notice under the head says both and carries the one Try again (CH-1209, `PageRefreshNotice`), and this keeps its title alone | `Roster`, `RosterPhone`; logged `clubhouse.roster.members` | roster.test › CH-3201, CH-1209 |
| CH-3202 | Season rounds don't load | "Season stats didn’t load" + "The roster is complete, but averages, form and strokes gained are missing until the rounds load." Try again; figures show "—" and no Needs a look chips | `Roster`, `RosterPhone` (and the phone profile); logged by `loadSeasonRounds` | roster.test › CH-3202 |
| CH-3203 | Join requests don't load | "Join requests didn’t load" + "Pending requests are safe…" Try again; covered by the page's one notice (title alone) when another part failed too (CH-1209) | `RosterRequests`; on the phone `RequestsBanner`, in the banner slot; logged `clubhouse.roster.joinRequests` | roster.test › CH-3203 |
| CH-3204 | The join requests section crashes | "Join requests couldn’t be shown." + "The rest of the page is fine…" Try again | `SectionBoundary roster.requests` | roster.test › CH-3204 |
| CH-3205 | The roster list crashes | "The roster couldn’t be shown." … | `SectionBoundary roster.list` | roster.test › CH-3205 |
| CH-3206 | The player panel crashes | "The player panel couldn’t be shown." … | `SectionBoundary roster.peek` | roster.test › CH-3206 |
| CH-3207 | The team row doesn't load | Invite players shows "The team code didn’t load" + "Your code still works for players who have it. Try again to show it here." (never "no team code"); the header reads "Your team" | `InviteModal`; logged `clubhouse.roster.team` | roster.test › CH-3207 |
| CH-3208 | (retired 2026-11-07, the roster peek no longer shows Development counts) Focus areas or goals don't load | Retired: the roster peek no longer shows Development counts | (none) | (none) |
| CH-3209 | This coach's notes don't load | The note field is read-only with "Your notes didn’t load, so this one can’t be edited right now. Refresh the page to try again." A blank field can never save over a real note | `CoachNote locked`; logged `clubhouse.roster.coachNotes` | roster.test › CH-3209 |
| CH-3210 | The player's roster doesn't load (a player's own team's members) | "The roster didn’t load." + "Your team is safe. Try again; the error has been reported." Try again. Never "No one on the roster" | `TeamRoster`, `TeamRosterPhone`; logged `clubhouse.roster.playerMembers` | roster-player.test › CH-3210 |
| CH-3211 | The player's roster list crashes | "The roster couldn’t be shown." … The header, search and sort stay | `SectionBoundary roster.team` | roster-player.test › CH-3211 |
| CH-3212 | CoachHelm's counts don't load for the roster (the coach's gate, the visible reads or the newest rounds) | The panel's CoachHelm block (and the phone profile's CoachHelm panel) reads one muted notice: "Counts didn’t load" + "The rest of the page is fine. Try again." + Try again (GAP-S-09; before, dashes inside a sentence). Never 0 or "No reads yet"; View insights stays | `RosterPeek` `HelmBlock`, `HelmPanel` (`RefreshNotice`); logged `clubhouse.coachhelm.gate` / `visible` / `newestRounds`, or `clubhouse.roster.coachhelm` | roster.test › CH-3212; roster-peek-reads.test |
| CH-3283 | Who doesn’t count toward the roster limit doesn’t load (F-05) | Under the limit's line: "Couldn’t read who doesn’t count toward the limit, so every active player is counted." The row items to mark a player are not offered, so a mark can't be made against an unknown list | `RosterLimitLine`; logged `clubhouse.roster.rosterLimit` | roster-limit.test › CH-3283 |

## 33xx Empty

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-3301 | No players yet | ROS-4 (owner pick, 2026-12-03): a new team's roster leads with its code. With a team code, the card "Get your team on" ("No players yet" beside it) shows "Your team code" and the code large and tabular, then Share invite link (the iOS share sheet with `/golf/join/<code>`; Copy invite link where there is no share sheet; a refused share copies the link, CH-3006 when the copy fails too) and Copy code, then three steps ("Players open the link or enter the code" / "New to GolfHelm: they make an account and join at once."; "Players already on GolfHelm ask to join" / "Their requests wait here for you."; "They show on this list" / "With their rounds, as they post them."), then Email players instead (the invite sheet). Phone and desk (the desk at a reading width). Without a code it stays the plain first run: "No players yet" + "Players fill this list themselves, with your team code or invite link. Invite players shows how." + Invite players. Every count would be 0, so the head shows the team and season only, and the top bar's invite icon and the desk's Invite players step aside for the card's primary; they stay when the roster read failed (wave 10) | `Roster`, `RosterPhoneCrh`, `FirstRunCard` | roster.test › CH-3301; roster-picks.test › ROS-4 |
| CH-3302 | A search matches nobody | "No players match "zzz"" + Show everyone | `Roster`, `TeamRoster` | roster.test › CH-3302 |
| CH-3303 | A status filter has nobody | "No inactive players." / "No active players." / "No one is out." (ROS-8's Out filter, with "Nobody is marked injured or away.") + Show everyone | `Roster` | roster.test › CH-3303 |
| CH-3304 | The team has no team code | "There’s no team code yet" + "Make one in Settings, then invite players here." + Open team settings | `InviteModal` | roster.test › CH-3304 |
| CH-3305 | A player has no 18-hole rounds | Form reads "No 18-hole rounds this season" and "Form appears once rounds are posted." | `RosterPeek`, phone `RosterProfile` | roster.test › CH-3305 |
| CH-3306 | A coach signed in with no active team | The page empty state (v2 medallion): "You aren’t on a team yet" + "Your players appear here once your team is set up." + Open team settings (Team). It used to be Home's state (CH-2307), whose text is about Home | `RosterNoTeam`, from `ClubhouseRosterRoute` | roster.test › CH-3306 |
| CH-3307 | A player's team has nobody on it | The page empty state: "No one on the roster yet" (desk) or "No teammates yet" (phone) + "Teammates show here once they join with your team’s code. Your coach can share it with them." (ROS-10: the phone said "Your coach adds players", which was wrong; players join themselves). No action. The head shows the team and season only (no "0 players") | `TeamRoster`, `TeamRosterPhoneCrh` | roster-player.test › CH-3307; team-roster-picks.test › ROS-10 |
| CH-3308 | A player signed in with no active team | The page empty state: "You aren’t on a team yet", or "You aren’t on a team right now" for a player who has been on one, + the reason and the one next step. Waiting on a request: "Your request to join is waiting for the coach. Your teammates appear here once it’s approved." Marked inactive: "Your coach has marked you inactive. Ask your coach to make you active to see your teammates again." (no button). Taken off the team: "You’re no longer on your last team’s roster. To join a team, enter its code in Golf profile." Never on one: "Ask your coach for the team code, then enter it in Golf profile. Your teammates appear here once you’re on the team." The reason doesn't load: "Your teammates appear here while you’re on a team." All but inactive have Open team settings (Golf profile, CH-8302). A player who joined with a code and was then removed leaves no trace, so they read as never on one | `RosterNoTeam viewer="player"`, `loadNoTeamReason` | roster-player.test › CH-3308 |
| CH-3309 | A player alone on their team's roster (they are always on it once joined, so this is a new team's first run) | Their own row, then one quiet line: "You’re the first one here. Teammates show up as they join." No search or sort control | `TeamRoster`, `TeamRosterPhone` | roster-player.test › CH-3309 |

## 34xx Loading

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-3401 | Roster is loading | For a coach, the head with its two actions, the team card and leaders, the toolbar and the table beside the player, as skeletons in their final slots; for a player, the team Roster's shape: the head with no actions, the coaches' list, the bar and six teammate rows, with no Export, Invite or coach-only panel | `RosterSkeleton` (the shell's role), `aria-busy`; below 820px the phone list rows under Active (coach) or Players (player), switched in CSS | roster.test › CH-3401, roster-skeleton-role.test |
| CH-3402 | A remove is in flight | The button reads "Removing…" and can't be pressed again | `Modal` footer | roster.test › CH-3402 |
| CH-3403 | Approve all is in flight (phone join requests sheet, D-55) | The footer reads "Approving…" and can't be pressed again; each Approve and Decline waits too | `RequestsSheet` footer | roster.test › CH-3403 |
| CH-3404 | A status change is in flight | The confirm button reads "Saving…" and can't be pressed again; Cancel waits and the dialog can't be dismissed | `StatusConfirm` footer | roster.test › CH-3404 |
| CH-3405 | An availability change is in flight | The row or panel already shows the new word; the Availability control is `aria-busy` and refuses a second change until the first lands | `AvailabilityPanel` (`useAction` in-flight gate, shared with the row menu) | roster.test › CH-3405 |

## 35xx Confirm

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-3501 | Remove from team (row menu; on the phone, the profile's ⋯ sheet) | "Remove player?" + "Remove Theo Marchetti from Varsity? They can rejoin later with the team code." + "Their account and stats are not deleted…" Keep Theo / Remove player (the safe choice names the player) | `Modal` | roster.test › CH-3501 |
| CH-3502 | Mark inactive / Mark active (coach only: row menu; on the phone, the profile's ⋯ sheet) | "Mark player inactive?" + "Move Theo Marchetti to Inactive on Varsity?" + "They stay on the team with their account and stats, but leave team rankings and averages. Until you mark them active again, the app shows them no team." Cancel / Mark inactive. For an inactive player: "Mark player active?" + "Move Theo Marchetti back to the active roster of Varsity?" Not destructive: the confirm is the primary, no red and no warning haptic (D-42, D-70) | `StatusConfirm` (`Modal`) | roster.test › CH-3502 |
| CH-3503 | A player joined after coming events were made: the coach opens the New Player Joined notice, or has just approved them | "Add Sam to 14 coming events?" + "Most of your team is already on them. Sam joined after you made them." + "Practices, meetings and other team events that haven’t started. Sam sees them on their calendar, and isn’t sent a message." Not now / Add all. Asked once per player; with no such event there is no question | `NewPlayerEvents` (`Modal`) | new-player-events.test › CH-3503 |

## 36xx Motion

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-3601 | Opening or switching a player (desktop: from a Needs a look chip) | The panel slides in 16px and fades (260ms); switching players cross-fades | `RosterPeek`, `chTween('base')`; on the phone the profile is pushed instead (the shell's CH-1610), and the row's average or strokes gained, whichever the sort shows, rides the push into the same figure in This season over 520 ms on the iOS curve (MO-11; `PhoneScreen` `share`, `data-ch-share="roster-avg"`/`"roster-sg"`); nothing travels with reduced motion or Animations off | preview; row-figure-share.test, phone-screen-share.test |
| CH-3602 | Hovering or pressing a row | On desktop a list row presses from its name: the cell takes the Ledger tint on hover and a deeper one on press, with no scale; the selected row keeps its tint. On the phone a player row, an action in the ⋯ sheet and the profile's All link take the row press tint over the press beat, and the join requests card (the screen's one feature card) darkens under a shade over the press beat; nothing scales. (The desk face cards went with Team view, #2955.) | `roster.css`, `--ch-ledger-row-press` | preview |
| CH-3603 | (retired 2026-12-16, with Team view) Switching between Team view and List view | Retired: desk Roster has one layout, the list, and no layout toggle (#2955) | (none) | (none) |
| CH-3604 | Phone: choosing Avg, SG or Name | Each moved row slides to its new place on the smooth spring, and each row's trailing figure is the new sort's figure at once, plain tabular text with a true minus: no digits roll and nothing counts up (owner rule, as on Qualifiers). A refresh never moves the rows. Instant with reduced motion or Animations off | `useRosterSort` (TanStack Table sorting), `<ViewTransition>` class `ch-rsm-reorder`, `RosterPhoneRow` | roster-sort.test › CH-3604; preview (the timing) |

## 37xx Haptics

| # | When | They feel | How | Test |
| --- | --- | --- | --- | --- |
| CH-3701 | Opening a player; changing a filter or sort | A selection tick | `select()`, `Segmented`, `PillGroup` | roster.test › CH-3701 |
| CH-3702 | An export lands | The OS success pattern (D-70) | `exportCsv` | roster.test › CH-3702 |
| CH-3703 | The code or link is copied | The OS success pattern | `useCopyText` (Invite sheet, phone requests sheet) | preview |

## 38xx Accessibility

| # | What | How | Test |
| --- | --- | --- | --- |
| CH-3801 | The desktop list is a table (phone rows: CH-3806): every value, including the player's open button, sits in a cell under a column header | `role="table|row|cell|columnheader"` | roster.test › CH-3801 |
| CH-3802 | (retired 2026-12-16, with Team view) A face card reads its status as a word; the green dot is decoration | Retired: the face cards and their status dot were removed with Team view (#2955); a row says Inactive in its Availability cell (CH-3809) | (none) |
| CH-3803 | Esc closes the player panel, except while typing a note (desktop; on the phone, Back and the edge swipe pop the profile, CH-1906) | `RosterPeek` key handler | roster.test › CH-3803 |
| CH-3804 | The note counter is announced politely; a locked note says why it's locked | `aria-live`, `aria-describedby` | roster.test › CH-3804 |
| CH-3805 | No axe violations in any preview state, both layouts, 1280px and 390px | `npm run clubhouse:a11y` | a11y scan |
| CH-3806 | Phone: a player row is one button that reads name, class, note, average and handicap; the form spark is decoration | `RosterPhoneRow` `aria-label`, spark `aria-hidden` | roster.test › CH-3806 |
| CH-3807 | The player's roster is read-only: a teammate is text, not a control. The desktop table rows and the phone rows are not links or buttons, so none takes focus or a press, and nothing on the screen opens a profile, stats or notes or does anything to a teammate. Search and sort only change what is listed. A coach's row has Message (CH-3808, ROS-9); a teammate's never does | `TeamRoster`, `TeamRosterPhoneCrh` (`ch-rs-who--static`, `ch-rsx-prow`) | roster-player.test › CH-3807; team-roster-picks.test › ROS-9 |
| CH-3808 | The player's roster names the coaches (wave 7, decision D): a "Coaches" group above the players: name and role ("Head coach" first, else their title, else "Coach"). Each coach whose account id came back has Message (ROS-9, owner pick 2026-12-03), a link named "Message {coach}" to a conversation with them (`/golf/dashboard/messages?user=<id>`, as Home's Message your coach); without the id the row is text. Desktop: a Coach and Role table with Message in a third cell; phone: a list under its heading, after "Players". Left out when the staff read failed (logged `playerCoaches`) or none is on record | `TeamRoster`, `TeamRosterPhoneCrh`, `coachMessageHref`; `loadPlayerRoster` (`golf_team_coach_staff` with `golf_coaches(id, user_id, full_name, title)`) | roster-player.test › CH-3808; team-roster-picks.test › ROS-9 |
| CH-3809 | Availability is said in words, never a colour alone: "Injured" (amber chip) or "Away" (plain chip), the word only, no note. The phone lists them under Out with since when ("since today", "since Mon", "since Nov 12"; the date amber once an injury is 21 days old, ROS-6); the desk's Availability column says the word and since when, a quiet dash for available and "Inactive" for an inactive player (ROS-8, D-58: never status beside availability). A phone row's name append "injured" or "away" and since when; the Availability control is a radio group named for the player; the team card counts "5 can play · 1 injured · 1 away" (ROS-1) | `AvailabilityCell`, `RosterRowCrh`, `AvailabilityPanel`, `RosterTeamCard` | roster.test › CH-3809; roster-picks.test › ROS-1, ROS-8 |
| CH-3880 | Email them is one labelled field ("Or email them"). Each address is a chip with its own `Remove eli@school.edu` button, an unreadable one adds ", can’t be read as an email address" and one that did not send ", didn’t send"; Backspace in the empty field removes the last chip; the count and the result are read politely, and an unreadable address is announced as an alert | `label`, `aria-label`, `ch-sr-only`, `role="alert"` / `role="status"` | roster-invite-email.test › CH-3880 |

## 39xx Network and UX

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-3980 | Customer email is switched off for everyone (`HELM_CUSTOMER_EMAIL_ENABLED` is not `true`, `src/lib/email/outbound-gate.ts`) or no mail transport is configured, so Invite players cannot email anyone | The sheet keeps the team code and the invite link and replaces the email field with one quiet line: "Email invites are off for now. Share the team code or link above." No field, no button | `loadRoster` → `emailInvites` (`canEmailPlayerInvites`), `InviteByEmail` | roster-invite-email.test › CH-3980 |
| CH-3981 | The roster is over its limit (F-05; NCAA Division I Bylaw 17.2: 9 in golf, or the coach's own number) | The head's line reads "10 count toward the roster limit of 9: 1 over." with an amber "1 over" badge, and under it: "The roster is 1 player over its limit of 9. Mark a player inactive, or mark one who doesn’t count (a designated student-athlete, or a medical exemption), before the roster is due." Only active players count; a player marked as not counting is left out and says "Not counted" in their row | `RosterLimitLine` (`role="status"`), `countRoster` | roster-limit.test › CH-3981 |
| CH-3982 | The roster limit can't be changed yet (its store, held migration 20261115250000, isn't applied) | The limit's sheet states the limit in force ("The limit is 9, from your division." or "No limit is set.") + "Changing it arrives with the next update." with Close and no Save; the row items to mark a player are not offered | `useRosterLimit` (`locked`) | roster-limit.test › CH-3982 |
