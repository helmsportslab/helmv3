# Settings catalog (8xxx)

<!-- clubhouse:release-audit:start -->
## Catalog audit — 2026-10-06

Desktop section swaps, phone pushes, settings sheets and reorder list. Check
the single 260ms entrance without exit wait; verify instant reduced motion,
drag/scroll conflicts and pending saves.

See [current all-page evidence](../ALL_PAGE_AUDIT.md#p008-settings). Existing
checklist ticks and catalog identifiers retain their recorded scope. Automated
browser checks do not replace physical keyboard, gesture or
assistive-technology acceptance.
<!-- clubhouse:release-audit:end -->

Route `/golf/dashboard/settings` · code `src/clubhouse/screens/settings/` (the
phone screen: `phone/`) · tests `src/clubhouse/__tests__/settings.test.tsx`
(each test is named by its number) · preview `/clubhouse-preview/settings`
(`?state=failed|partial|failwrites|player|noteam|assistant|loading`).

Success confirmations are listed next to their error: the toast shows for 4
seconds, errors for 8 with Retry.

The second line of an 80xx error toast is chosen by cause (`saveFailureBody` in
`parts.tsx`). A save that got no answer (it threw, gave no reason, or failed
with the browser's network wording) guesses no cause (row 62): a form, which
keeps what was typed, says "Your changes are kept. Try again."; a switch or an
autosave, which has gone back, says "It is back where it was. Try again." A save
the server refused says why: "Your account doesn't have access to
do this." for a policy or a missing grant (also when the database words it as
"violates row-level security"), the session line for an expired sign-in, the
server's own short sentence as written, and "The server didn't accept the
change. The error has been reported." for a technical refusal; a card's own next
step (CH-8018) stands in for that last one. A switch's toast keeps "It is back
where it was." in front.

**Phone (81901).** At 820px or less Settings is a different screen (owner
design, `docs/clubhouse/phone/settings.md`): a grouped list that pushes to each
section, edit cards as sheets, choices as bottom sheets, destructive choices as
action sheets. It uses the same writes, hooks (`screens/settings/hooks.ts`) and
numbers as desktop, so every row below exists on the phone with the differences
named in its "How" cell. Desktop only: CH-8507 (there is no rail to switch). The
tests for the phone are the "Settings · phone" group in `settings.test.tsx`.

## 80xx Error toasts

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-8001 | Saving the profile (name, a coach's title, or photo) fails | "Couldn't save your profile" + the reason or "Your changes are kept. Try again.", Retry. On success: "Profile saved" | `useAction('settings.saveProfile')` | settings.test › CH-8001 |
| CH-8002 | A photo can't be uploaded: wrong type, over 2 MB, or the upload fails | "Couldn't upload that photo" + "Use a JPEG, PNG, GIF or WebP photo." / "Photos must be under 2 MB." / "Your photo wasn’t changed. Try again." | `writes.uploadAvatar`, toast in `ProfileCard` | settings.test › CH-8002 |
| CH-8003 | Sending the email-change confirmation fails | "Couldn't start the email change", Retry. On success: "Confirmation sent to <name@school.edu>", and "Waiting for you to confirm <name@school.edu>" with Send again, which stays after a reload for a day (`waitingEmail`). Asked again too soon: "A link went out a moment ago. Wait a minute, then try again." | `useAction('settings.changeEmail')` | settings.test › CH-8003, settings-team-data.test |
| CH-8004 | Changing the password fails, including a wrong current password | "Couldn't update your password" + "Your current password is incorrect." when that's why. On success: "Password updated" and the fields clear | `useAction('settings.changePassword')`, re-auth first | settings.test › CH-8004 |
| CH-8005 | An email or push switch (or quiet mode) doesn't save | "Couldn't change messages email" (the switch named) + "It is back where it was…", Retry; the switch flips back | `useInstantSave('notifications')` (`useDelivery`); on the phone, the switch in the kind's sheet | settings.test › CH-8005 |
| CH-8006 | The weekly team email switch doesn't save (coach) | "Couldn't change the weekly email", switch flips back | `useInstantSave` | settings.test › CH-8006 |
| CH-8007 | Push on this device can't be turned on or off | "Couldn't turn on push here" / "Couldn't turn off push here" + the browser's reason | `usePushSubscription` in `DeliveryCard` | settings.test › CH-8007 |
| CH-8008 | A CoachHelm update switch doesn't save (player) | "Couldn't change new insight" (the update named), switch flips back | `useInstantSave('routing')` (`useRouting`); on the phone, a switch in a kind's sheet changes every update in that kind in one write and the toast names the kind and channel ("Couldn't change goals push") | settings.test › CH-8008 |
| CH-8009 | Mute push, Mute email or Reset doesn't save (player) | "Couldn't mute push" / "Couldn't mute email" / "Couldn't reset your updates", every switch flips back | `useInstantSave` bulk | settings.test › CH-8009 |
| CH-8010 | CoachHelm quiet mode doesn't save (player) | "Couldn't change quiet mode" | `useInstantSave` | settings.test › CH-8010 |
| CH-8011 | Saving team details fails | "Couldn't save team details". On success: "Team details saved" | `useAction('settings.saveTeam')` | settings.test › CH-8011 |
| CH-8012 | Making a new team code fails | "Couldn't make a new team code"; the old code stays. On success: "New team code ready" and the new code shows | `useAction('settings.regenerateCode')` (`useInvite`) | settings.test › CH-8012 |
| CH-8013 | Copying the code or link fails (clipboard blocked) | "Couldn't copy" + "Select the text and copy it yourself." On success: "Team code copied" / "Invite link copied" | `navigator.clipboard` in `useInvite`, and in `useStaffInvite` for the staff code and link ("Staff code copied" / "Staff invite link copied"); on the phone, Share opens the share sheet, or copies the join link when the device has none | settings.test › CH-8013, settings-staff.test › CH-8013 |
| CH-8014 | Saving scoring and format fails | "Couldn't save the team defaults". A choice saves as it is picked and says Saved beside itself; a failed one goes back | `useScoring` (`useInstantSave('scoring')`), one at a time, for Default tees and the Team timezone, on both | settings.test › CH-8014 |
| CH-8015 | Saving the reminder schedule fails | "Couldn't save the reminder schedule". On success: "Reminder schedule saved" | `useAction('settings.saveReminders')`; on the phone, Send reminders saves as it flips and each time is a slider sheet with Save | settings.test › CH-8015 |
| CH-8016 | Saving golf details fails (player) | "Couldn't save your golf details". On success: "Golf details saved" | `useAction('settings.saveGolf')` | settings.test › CH-8016 |
| CH-8017 | Leaving the team fails (player) | "Couldn't leave the team"; still on the team. On success: "You left the team" | `useAction('settings.leaveTeam')` | settings.test › CH-8017 |
| CH-8018 | Asking to join a team fails (player) | "Couldn't send your request" + the reason, or "Check the code with your coach." On success: "Request sent to the coaches" | `useAction('settings.requestJoin')` | settings.test › CH-8018 |
| CH-8019 | Cancelling a join request fails (player) | "Couldn't cancel the request". On success: "Request cancelled" and it leaves the list | `useAction('settings.cancelRequest')` | settings.test › CH-8019 |
| CH-8020 | A CoachHelm dashboard switch doesn't save (coach) | "Couldn't turn CoachHelm off" / "…on" / "Couldn't change insights" etc., switch flips back | `useInstantSave('coachhelm')` | settings.test › CH-8020 |
| CH-8021 | The team CoachHelm switch doesn't save (head coach) | "Couldn't change CoachHelm for the team" | `useInstantSave` | settings.test › CH-8021 |
| CH-8022 | A CoachHelm confidence, window or display change doesn't save | "Couldn't save that CoachHelm setting" + "It's back where it was…"; the control reverts; the status line says "A change didn't save" | ordered save queue in `CoachHelm.tsx` | settings.test › CH-8022 |
| CH-8023 | Deleting the account fails | "Couldn't delete your account" + the server's reason (the demo account can't be deleted; nothing was removed, try again) | `useAction('settings.deleteAccount')` | settings.test › CH-8023 |
| CH-8024 | Signing out fails | "Couldn't sign you out" + "Try again." | `SessionCard` | settings.test › CH-8024 |
| CH-8025 | Report a problem can't open the in-app form (info, not an error) | "Opening email" + "The in-app report form isn't available right now." then the mail app opens | Sentry feedback, `mailto:` fallback | settings.test › CH-8025 |
| CH-8026 | Approving an assistant coach request fails (head coach) | "Couldn't approve Avery Lee" + the reason (for example "Only a head coach of this team can do that."), Retry; the request stays. On success: "Avery Lee is now an assistant coach", the request leaves and the staff list reads again | `useAction('settings.approveAssistant')` (`useCoachingStaff`) → `approvePendingAssistantCoach`; Approve on desktop, the Approve pill on the phone | settings-staff.test › CH-8026 |
| CH-8027 | Declining an assistant coach request fails (head coach) | "Couldn't decline Avery Lee" + the reason, Retry; the request stays. On success: "Declined Avery Lee" and the request leaves. The person is detached from the program, not deleted | `useAction('settings.declineAssistant')` (`useCoachingStaff`) → `declinePendingAssistantCoach` | settings-staff.test › CH-8027 |
| CH-8028 | Making a staff invite fails (head coach) | "Couldn't make the assistant coach invite" / "Couldn't make the program admin invite" + the server's reason (for example "Only a head coach of this team can invite staff."), Retry; a code shown before is cleared first. On success there is no toast: the code, its role and how long it works show, with Copy staff code, Copy staff invite link and Share (Copy code, Copy link and Share on the phone) | `useAction('settings.createStaffInvite')` (`useStaffInvite`) → `createStaffInvite` | settings-staff.test › CH-8028 |
| CH-8029 | Send a test push fails (P008-C3, D1-6) | "Couldn't send a test" + the server's reason ("No device has push on yet.", "Too many tests. Try again in a minute.") or "Try again in a moment." / "Nothing was sent. Try again." Done: "Test sent" + where it went, with a success haptic | `useTestPush` → `POST /api/push-subscriptions/test` (the caller's own devices, phones included); Send a test beside Push on this device (desktop), a row under it (phone) | settings.test › CH-8029 |
| CH-8030 | Hold during class fails to save (P-10) | "Couldn’t change Hold during class"; the switch goes back. Turning it off also sends what is waiting; that is best effort and has no toast of its own | `useHoldDuringClass` | class-awareness-holds.test › CH-8030 |
| CH-8031 | Unblocking someone in Blocked people fails | "Couldn’t unblock Eli" + the reason or "Try again."; the row stays | toast (`BlockedPeople.tsx`) | not yet (manual) |
| CH-8032 | "Share how I use the app" doesn't save (Account, Privacy) | "Couldn’t change usage sharing" + "It is back where it was…", Try again; the switch goes back and the usage tools stay as they were | `useInstantSave('privacy')` → `saveUsageShare` (`UsageShare.tsx`) | usage-share-switch.test › goes back |
| CH-8033 | A coach's role changes, or doesn't (Team, head coach) | "Devon Park is now a head coach", or "an assistant coach". A refusal: "Couldn’t change Devon Park’s role" + the reason, Retry; the staff is read again | `useAction('settings.changeStaff')` (`useCoachingStaff`) → `setTeamCoachRole` | settings-staff.test › CH-8033 |
| CH-8034 | A coach is removed from the staff, or isn't (Team, head coach) | "Devon Park is off the staff" and the row leaves. A refusal: "Couldn’t remove Devon Park" + the reason, Retry; the row stays and the staff is read again | `useAction('settings.changeStaff')` (`useCoachingStaff`) → `removeTeamCoach` | settings-staff.test › CH-8034 |
| CH-8035 | An open staff invite is cancelled, or isn't (Team, head coach) | "Invite STAFF7QX is cancelled" and the row leaves; one just made leaves the card too. A refusal: "Couldn’t cancel invite STAFF7QX" + the reason, Retry | `useAction('settings.cancelStaffInvite')` (`useStaffInvite`) → `cancelStaffInvite` | settings-staff.test › CH-8035 |
| CH-8320 | The team's course location (Team; migration 20261008150000, applied 2026-10-11) | Card (desktop) / group (phone): "Course location", Set: `<name>` or Not set, Use my location (rounded to two decimals) with a name, Clear; a denied or missing location says why inline. A set course shows its name, not its coordinates. Draws nothing while the columns are missing; a read that fails says "Your course location didn’t load" with Try again | `useCourseLocation` → `golf_team_settings` course_latitude/longitude/label (coach RLS); the shell's light reads it for the sun | course-location.test |
| CH-8321 | The team's term dates and no-class days (Team, coach), at any hour and with no classes saved | Card (desktop) / group (phone): "School calendar". A row for each term under way or to come, with its dates (the latest one when all have ended), "Add a term", and "Days with no classes" with the breaks to come | `useSchoolCalendar` → `TermSheet`, `TeamBreakSheet` | school-calendar-settings.test › CH-8321 |

## 81xx Validation (shown before anything is sent; Save stays disabled)

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-8101 | A coach clears their name | "Add your name." in the card footer (on the phone, under the field in the Profile sheet) | `profileProblem` | settings.test › CH-8101 |
| CH-8102 | A player clears first or last name | "Add your first and last name." | `profileProblem` | settings.test › CH-8102 |
| CH-8103 | New email isn't an address | "Enter a valid email address." under the field (after leaving it or pressing Send) | `emailProblem` | settings.test › CH-8103 |
| CH-8104 | New email is the current one | "That is already your email." | `emailProblem` | settings.test › CH-8104 |
| CH-8105 | Update password without the current one | "Enter your current password." with a warning haptic | `passwordProblem` | settings.test › CH-8105 |
| CH-8106 | New password under 8 characters | "Use at least 8 characters." | `passwordProblem` | settings.test › CH-8106 |
| CH-8107 | New passwords differ | "The new passwords don't match." | `passwordProblem` | settings.test › CH-8107 |
| CH-8108 | Team name cleared | "The team needs a name." | `teamProblem` | settings.test › CH-8108 |
| CH-8109 | School name cleared | "The school needs a name." | `teamProblem` | settings.test › CH-8109 |
| CH-8110 | School state isn't two letters | "Use the two-letter state code." | `teamProblem` | settings.test › CH-8110 |
| CH-8111 | First reminder isn't earlier than the final one | "The first reminder has to come before the final one." | `remindersProblem` | settings.test › CH-8111 |
| CH-8112 | Handicap outside −10 to 54 | "Handicap must be between −10 and 54." | `golfDetailsProblem` | settings.test › CH-8112 |
| CH-8113 | Handicap index outside −10 to 54 | "Handicap index must be between −10 and 54." | `golfDetailsProblem` | settings.test › CH-8113 |
| CH-8114 | Graduation year not 2000–2100 | "Graduation year looks wrong." | `golfDetailsProblem` | settings.test › CH-8114 |
| CH-8115 | Player state isn't two letters | "Use the two-letter state code." | `golfDetailsProblem` | settings.test › CH-8115 |

## 82xx Didn't load (inline notice with Try again; the form is never shown blank)

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-8201 | The profile read fails | "Your profile didn’t load" + "Nothing was changed. Reload to try again; the error has been reported.", under the section's own heading and caption (Profile on desktop, the Profile group on the phone), so the page keeps its shape. Every 82xx read below keeps its heading the same way | `ReadFailed` (`title`, `description`; `bare` in a phone group), `data.profile.error` | settings.test › CH-8201 |
| CH-8202 | Email and push settings don't load | "Your email and push settings didn’t load". With another of the section's reads failed too, the title alone stays and the section's CH-1209 carries Try again | `ReadFailed` | settings.test › CH-8202 |
| CH-8203 | CoachHelm update settings don't load (player) | "Your CoachHelm update settings didn’t load". With another of the section's reads failed too, the title alone stays and the section's CH-1209 carries Try again | `ReadFailed` | settings.test › CH-8203 |
| CH-8204 | The weekly team email setting doesn't load (coach) | The row says "This setting didn’t load. Reload to change it."; switch disabled | `DeliveryCard` | settings.test › CH-8204 |
| CH-8205 | Team details don't load | "Team details didn’t load". With another of the section's reads failed too, the title alone stays and the section's CH-1209 carries Try again | `ReadFailed` | settings.test › CH-8205 |
| CH-8206 | The team code doesn't load | "Your team code didn’t load". With another of the section's reads failed too, the title alone stays and the section's CH-1209 carries Try again | `ReadFailed` | settings.test › CH-8206 |
| CH-8207 | Scoring settings don't load | "The team defaults didn’t load". With another of the section's reads failed too, the title alone stays and the section's CH-1209 carries Try again | `ReadFailed` | settings.test › CH-8207 |
| CH-8208 | Event reminders don't load | "Event reminders didn’t load". With another of the section's reads failed too, the title alone stays and the section's CH-1209 carries Try again | `ReadFailed` | settings.test › CH-8208 |
| CH-8209 | Golf details don't load (player) | "Your golf details didn’t load". With another of the section's reads failed too, the title alone stays and the section's CH-1209 carries Try again | `ReadFailed` | settings.test › CH-8209 |
| CH-8210 | Team membership doesn't load (player) | "Your team membership didn’t load". With another of the section's reads failed too, the title alone stays and the section's CH-1209 carries Try again | `ReadFailed` | settings.test › CH-8210 |
| CH-8211 | CoachHelm settings don't load (coach) | "Your CoachHelm settings didn’t load" | `ReadFailed` | settings.test › CH-8211 |
| CH-8212 | A section crashes while drawing | "Account couldn't be shown." (the section named) + "The rest of the page is fine. This has been reported automatically.", Try again | `SectionBoundary` | settings.test › CH-8212 |
| CH-8213 | The assistant coach requests don't load (head coach) | "Requests didn’t load" + "Nothing was changed. Try again; the error has been reported." with Try again (a card on desktop, a group on the phone). An assistant's refused read is not this: it is the answer, so an assistant sees the staff but no requests and no invite card. A staff list that doesn't load is CH-8215 | `StaffCards`, `StaffPhone` (`useCoachingStaff`) → `listPendingAssistantCoaches` | settings-staff.test › CH-8213 |
| CH-8214 | Every read fails (phone list) | "Settings didn’t load" + "Nothing was changed. Try again; the error has been reported." with Try again, above the identity row, so the list never stands silent over sections that each hold only a notice. One or some reads failing leaves the list as it is; each section says so in its place | `InlineNotice` in `SettingsPhone` (`everyReadFailed`) | settings.test › CH-8214 |
| CH-8215 | The coaching staff list doesn't load (Team, coach) | "The coaching staff didn’t load." + "Nothing was changed. Try again." with Try again (a card on desktop, a group on the phone), never "no staff". A later read that fails keeps the list on screen | `StaffCards`, `StaffPhone` (`useCoachingStaff`) | settings-staff.test › CH-8215 |
| CH-8216 | A player with class status on opens Notifications (P-10) | A card "During class" with one switch, "Hold during class": "Non-urgent pushes wait until class ends, then arrive as one. Urgent ones still come through." On by default; off and disabled with "Turn on class status sharing in Classes to hold pushes." while sharing is off. On the phone it is its own group, away from Quiet mode. Not drawn for a coach, with the flag off, or before the class day loads | `HoldCard`, `NotificationsPhone` | class-awareness-holds.test › CH-8216 |
| CH-8217 | The team CoachHelm switch's access check or team row read fails (coach) | "Team settings didn’t load" + "Nothing was changed. Reload to try again." with Try again, in the switch's place: the CoachHelm card on desktop, the "On and off" group on the phone. The coach's own switch and settings stay. Never the switch left out and never "Only the head coach can change this." for a check that could not run; a coach with no team has no team row and no notice. Try again that reads the row puts the switch back; a later failed read steps it aside again | `ReadFailed` (`bare`) in `CoachHelm` and `CoachHelmPhone`; `loadCoachHelm` (`teamFailed`, logged `teamCoachhelmAccess` / `teamCoachhelm`); `getTeamCoachHelmAccess` (`ensureCoachOnTeam`: the staffing row RLS gates on, every error read and logged `insights.teamCoachHelmAccess`) | settings-server.test › CH-8217; settings.test › CH-8217; coachhelm-team-access.test › CH-8217 |
| CH-8218 | The Blocked people list doesn't load | "The people you blocked didn’t load" + "Try again." with Try again | `InlineNotice` (`BlockedPeople.tsx`) | not yet (manual) |
| CH-8219 | The school calendar doesn't load (Team, coach) | "The school calendar didn’t load" + "Nothing was changed. Reload to try again." with Try again, under its own heading | `ReadFailed` (`school-calendar.tsx`) | school-calendar-settings.test › CH-8219 |
| CH-8220 | Live rounds doesn't load (player) | "Your choice didn’t load." + "Nothing was changed. Try again." with Try again. The card is left out only where the choice doesn't exist | `LiveRoundsCard`, `LiveRoundsGroup` (`useLivePrefs`) | settings-ask-and-retry.test › CH-8220; LiveRounds.test |
| CH-8221 | The open staff invites don't load (Team, head coach) | "Open invites didn’t load." + "Any you made still work. Try again." with Try again, under the invite card; a group on the phone. Creating an invite still works | `StaffCards`, `StaffPhone` (`useStaffInvite`) → `listOpenStaffInvites` | settings-staff.test › CH-8221 |

## 83xx Empty

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-8301 | A coach with no team opens Team | "You aren’t on a team yet" + "Team settings appear once your program is set up and you’re on its staff." On the phone it sits on the parchment with no card around it | `EmptyState` | settings.test › CH-8301 |
| CH-8302 | A player with no team opens Golf profile | A "Join a team" card: team code, optional note, "Ask to join" | `MembershipCard` | settings.test › CH-8302 |
| CH-8303 | A player has asked to join and is waiting | "Waiting on Wake Forest Golf · Sent Oct 12" with Cancel | `MembershipCard` | settings.test › CH-8303 |
| CH-8304 | No profile photo | The monogram coin (initials) in place of a photo, with "Add photo" | `Avatar` | settings.test › CH-8304 |
| CH-8305 | Blocked people, nobody blocked (phone sheet and desktop card) | "You haven’t blocked anyone. To block someone, hold one of their messages and choose Block." | text (`BlockedPeople.tsx`); the phone list opens in a `ListSheet` | not yet (manual) |

## 84xx Loading

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-8401 | The page is loading | A skeleton of the title, the section list and the section the address names (`?section=`, or the route's own: Notifications, a coach's CoachHelm), marked on the rail with its cards (GAP-S-17); on the phone that section pushed open, or, with none named, the title under its double rule, who you are and the sections on their seams, drawn in the live list's classes so nothing moves when it arrives | `SettingsSkeleton` / `SettingsRouteSkeleton`, route `loading.tsx` (and the two old links' `loading.tsx`) | settings.test › CH-8401, settings-server.test › CH-8401, route-skeleton-address.test |
| CH-8402 | A form is saving | The button reads "Saving…" (or "Sending…", "Updating…", "Deleting…", "Leaving…") and can't be pressed twice | `useAction.pending` | settings.test › CH-8402 |
| CH-8403 | A switch is saving | The switch holds its new position and can't be flipped again until it lands | `Switch busy` | settings.test › CH-8403 |
| CH-8404 | A photo is uploading | The photo dims and the button reads "Uploading…" | `ProfileCard` | preview |
| CH-8405 | A setting that saves as it changes has saved | A check and "Saved" beside its row for about two seconds (desktop; on the phone CoachHelm keeps its line under the title, "Saving…" then "All changes saved"); a failed save puts the control back and toasts CH-8022 instead | `SavedMark`, `useSavedKeys`, `usePhilosophy` | settings.test › CH-8405, settings-save-bar.test |

## 85xx Confirm

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-8501 | Delete account | "Delete your account?" + "This can't be undone.", then what goes and what stays as two short lists, one wording for a player and one for a coach Delete stays disabled until "delete" is typed | `Modal`, warning haptic; on the phone an action sheet with Delete account in red and Cancel, then CH-8510 | settings.test › CH-8501 |
| CH-8502 | Leave team (player) | "Leave Varsity?" + "You keep your 29 rounds and your stats. You lose the team chat, calendar and practice plans right away. To come back, open your coach's invite link, or send the team code and wait for your coach to approve you." With no round, or no count, it says "your rounds" | `Modal`; on the phone an action sheet with Leave team in red and Cancel | settings.test › CH-8502 |
| CH-8503 | Make a new team code | "Replace your team code?" + "K7M2Q9XA stops working as soon as the new code is made…" | `Modal`; on the phone an action sheet with Replace code in red and Cancel | settings.test › CH-8503 |
| CH-8504 | Reset CoachHelm updates (player) | "Reset CoachHelm updates?" + "Every update goes back to how it started: push on for the main ones, email off." | `Modal`; on the phone an action sheet | settings.test › CH-8504 |
| CH-8505 | Turn off CoachHelm on your dashboards | "Turn off CoachHelm on your dashboards?" + what stops appearing | `Modal`; on the phone an action sheet with Turn off CoachHelm in red and Cancel | settings.test › CH-8505 |
| CH-8506 | Following a link off Settings with unsaved changes | "Leave without saving?" + "Your changes on this page haven't been saved." Keep editing / Discard and leave | `useUnsavedGuard`; on the phone an edit sheet with changes counts as unsaved (a link off the page asks with the same dialog) | settings.test › CH-8506 |
| CH-8507 | Switching section with unsaved changes | "Leave without saving?" + "Your changes in this section haven't been saved." | `SettingsView` | settings.test › CH-8507 |
| CH-8508 | Closing or reloading the tab with unsaved changes | The browser's own "Leave site?" prompt | `beforeunload` in `useUnsavedGuard`; on the phone, while an edit sheet holds changes | settings.test › CH-8508 |
| CH-8509 | Phone: closing an edit sheet (Cancel, swiping it down, Esc, tapping outside, or the browser's Back or the iOS edge swipe while it is open over a section) with unsaved changes | An action sheet "Discard your changes?" + "What you changed hasn't been saved." with Discard changes in red and Keep editing; a warning haptic as it opens; a swipe that is refused puts the sheet back | `ActionSheet` inside `FormSheet` (`phone/sheets.tsx`); a Back is held by `SettingsPhone` (`HeldSheetsContext`), which puts the section's history entry back and asks the topmost sheet, so the section stays; a Back while a sheet saves does nothing. The forms in a `Modal` ask the same through `useDiscardGuard` and `DiscardAsk` (`ui/DiscardAsk.tsx`), with "What you typed here isn’t saved.", Keep editing and Discard: Edit announcement, Edit trip, Edit prospect (desktop), Import schedule with text pasted in, and a tournament's reason sheet | settings.test › CH-8509; hub.test, hub-trip-manage.test, recruiting.test, classes.test and tournaments-round-actions.test › CH-8509 I-79 |
| CH-8510 | Phone: Delete account, after Delete account is chosen in the CH-8501 action sheet | A sheet "Delete account" with what goes and what stays, then the field "Type delete to confirm"; Delete stays off until "delete" is typed, and Cancel leaves the account alone | `FormSheet` (`phone/AccountPhone.tsx`) | settings.test › CH-8510 |
| CH-8511 | Decline an assistant coach request (Team, head coach) | "Decline Avery Lee?" + "Their request comes off the list and they get no access to this team. Their account stays, so they can ask again." Keep request · Decline (danger). Approve does not ask | `Modal` in `Staff.tsx`, warning haptic as it opens; on the phone an action sheet with Decline in red and Keep request (`phone/StaffPhone.tsx`) | settings-staff.test › CH-8511 |
| CH-8512 | Delete account, when the person is the only coach of a team with players | "Your team would have no coach" + "You're the only coach of Women's Golf (12 players). If you delete your account, nobody can run it. Invite another coach first, or delete anyway: the players keep their rounds." Invite another coach (opens Team) · Delete anyway (danger). Nothing is removed until Delete anyway | The CH-8501 `Modal` changes to the question; on the phone the CH-8510 `FormSheet` does, with its Delete off so a second tap can't answer (`SoleCoachQuestion.tsx`) | settings.test › CH-8512 |
| CH-8513 | Save a new team timezone while events are coming (Team, head coach) | "Change to Mountain (MT)?" + "14 coming events are set in Eastern (ET). Keep their clock times, or let them change: the next one would go from 3:00 PM to 1:00 PM." Keep the clock times (saves the zone and moves the events with it, all or nothing) · Let the times change (saves the zone alone) · Cancel (nothing changes). With no coming event, or a zone with the same clock, it saves straight away; when the events can’t be counted it still asks, without a number. Classes and all-day events are not counted: neither moves | `Modal` in `Team.tsx`; an action sheet on the phone (`phone/TeamPhone.tsx`) | settings.test › CH-8513 |
| CH-8514 | Leave team while a round is still open (player) | "Finish your round first" + "You have a round in progress. Finish or discard it, then leave." Not now · Open the round. Nothing is removed | `Modal`; on the phone an action sheet | settings.test › CH-8514 |
| CH-8515 | Withdraw permission for CoachHelm (Account) | "Withdraw permission?" + what stops. Keep it on · Withdraw (danger). Nothing changes until Withdraw | `Modal`; on the phone an action sheet (`phone/AccountPhone.tsx`) | settings-ask-and-retry.test › CH-8515; coachhelm-consent.test |
| CH-8516 | Change another coach's role, or remove them from the staff (Team, head coach) | "Remove Devon Park?" + what they lose, that nothing they added is deleted, and that invites they made stop working. Cancel · Remove from staff (danger). "Make Devon Park a head coach?" and "Make Devon Park an assistant coach?" say what the role can do. Nothing changes until it is confirmed. A head coach never sees it on their own row, and an assistant never sees it | A `Menu` on the row, then a `Modal` (`Staff.tsx`); on the phone an action sheet of choices, then one that asks (`phone/StaffPhone.tsx`) | settings-staff.test › CH-8516 |

## 86xx Motion (v2, D-64: press 110, quick 180, base 260, release 280ms; off when Animations is off or the OS asks for reduced motion)

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-8601 | Switching section (desktop) | The old section fades out, the new one fades in with a 6px settle (260ms). On the phone a section is pushed instead (CH-8609) | `AnimatePresence` + `CH_ROUTE` in `SettingsView` | preview |
| CH-8602 | Save status changes | "Unsaved changes" → "Saved" with a check fades in and settles after 1.8s (180ms) | `SaveBar` | preview |
| CH-8603 | Flipping a switch | The thumb slides with a small spring (260ms) | `.ch-switch` CSS | preview |
| CH-8604 | A confirm opens | The dialog rises and fades in (260ms) | `Modal` | preview |
| CH-8605 | A toast appears or leaves | Slides up 10px and fades in; stacks reflow (260ms) | `ToastProvider` | preview |
| CH-8606 | Retired 2026-12-23: moving a CoachHelm priority | The order was saved and nothing read it, so the list left the page (settings-29) | none | retired |
| CH-8607 | Pressing a section or button | A button shrinks about 6px (110ms) and springs back (280ms) (the shell's CH-1606); a section in the rail, a link row and, on the phone, a list row, the identity row and Sign out deepen their tint instead (110ms), never a scale | `useChPress`; `.ch-set-rail__i:active`, `--ch-ledger-row-press` (`.ch-setm-page` rows, `.ch-setm-id`, `.ch-setm-signout`) | preview |
| CH-8608 | Animations turned off in Preferences | Every Clubhouse transition becomes instant | `data-motion="off"` + `useChReducedMotion` | settings.test › CH-8608 |
| CH-8609 | Phone: opening a section from the list, and Back | The section pushes in from the right edge over 520 ms on the iOS curve while the list draws back 30% under the push's 0.075 dim, as every drill-in does; Back and "‹ Settings" pop it off to the right over 312 ms on the same curve as the list returns and its dim lifts (MO-12). A pop the iOS back-swipe has already animated (Safari's `hasUAVisualTransition`) swaps at once, so the section never leaves twice. A 180 ms crossfade with reduced motion, instant with Animations off | `SETTINGS_PUSH` and `SETTINGS_DIM` by `settingsWay` in `phone/SettingsPhone.tsx`, `CH_PUSH_TWEEN` / `CH_POP_TWEEN` | settings-push.test; not yet re-sampled on a device |

## 87xx Haptics (iOS app only; off when Haptics is off)

| # | When | They feel | How | Test |
| --- | --- | --- | --- | --- |
| CH-8701 | Picking a section, flipping a switch, choosing a segment, each slider step | A selection tick | `haptic('select')` | settings.test › CH-8701 |
| CH-8702 | A Save changes that lands | The OS success pattern (D-70). A switch, segment or slider that saves on change stays silent when it lands: its selection tick (CH-8701) was the feedback | `haptic('success')` through `useAction` | settings.test › CH-8702 |
| CH-8703 | A save fails or a photo is rejected | The OS error pattern | `haptic('error')` | settings.test › CH-8703 |
| CH-8704 | Opening Delete account, or pressing Update password with a problem | The OS warning pattern | `haptic('warning')` | settings.test › CH-8704 |
| CH-8705 | Copying the team code or invite link | The OS success pattern | `haptic('success')` | settings.test › CH-8705 |
| CH-8706 | Pressing a primary button (Save changes) | A light tap | `Button` default | preview |
| CH-8707 | Turning Haptics back on | One selection tick so the change is felt (D-70) | `PreferencesSection` | preview |

## 88xx Accessibility

| # | What | How | Test |
| --- | --- | --- | --- |
| CH-8801 | The section list is a navigation landmark; the open section is marked current. On the phone the list is the landmark and an open section names itself in the bar ("Back to Settings" and the heading) | `nav aria-label`, `aria-current="page"` | settings.test › CH-8801 |
| CH-8802 | Every switch has a name a screen reader reads (for example "Messages by email") | `Switch label` + `role="switch"` | settings.test › CH-8802 |
| CH-8803 | Save status changes are announced | `aria-live="polite"` on the footer status and the CoachHelm status line | settings.test › CH-8803 |
| CH-8804 | Errors are announced | toasts, notices and field errors use `role="alert"` | settings.test › CH-8804 |
| CH-8805 | The notification grids are tables. On the phone there is no grid: each kind is a button that names what is on, and its sheet has named switches | `role="table"`, row and column headers | settings.test › CH-8805 |
| CH-8806 | Dialogs trap focus, Esc closes, focus returns to the button | native `<dialog>` in `Modal` | preview |
| CH-8807 | Every field has a label, and its help or error is read with it | `label htmlFor`, `aria-describedby`, `aria-invalid` | settings.test › CH-8807 |

## 89xx Network and UX

Settings uses the shared behaviour: CH-1901 offline banner, CH-1902 "Still
saving…" after 5 seconds, CH-1903 a save refused while offline, and the CH-195x
experience signals. See [shell](shell.md).

| # | When | They see | How | Test |
| --- | --- | --- | --- | --- |
| CH-8901 | Customer email is switched off for everyone (`HELM_CUSTOMER_EMAIL_ENABLED` is not `true`, `src/lib/email/outbound-gate.ts`), so no email setting can send anything | Every email switch (each kind's Email, Weekly team email, the CoachHelm Email column and Mute email) keeps its saved choice but is disabled, with one line: "Email is paused for everyone right now." On desktop it follows the card's caption (Email and push; CoachHelm updates for a player); on the phone it follows the page's lead and each kind's sheet note. Push and in app are unchanged | `loadSettings` → `emailPaused` (`isCustomerEmailEnabled`), `EmailPaused` in `Notifications`, `NotificationsPhone` | settings.test › CH-8901, settings-server.test › CH-8901 |
| CH-8902 | In the iPhone app, Notifications › This device before iOS has asked about push (blocker 12) | "Push on this device", a switch, off; on shows iOS's own prompt (busy meanwhile), and a yes is the success tap and "Push is on for this device" once the iPhone is registered with the server. Busy and unusable while iOS is still being read. No Send a test until push is on. The Email and push note says push is off on this device. The wide layout's row says "Lets GolfHelm send notifications to this iPhone." | `useNativePush` (settings/native-push.ts) → `nativePushPermission`, `requestPushPermission`; `NativePushGroup` (phone), the Push on this device row (desktop) | settings.test › CH-8902; native-push.test › CH-8902 |
| CH-8903 | In the iPhone app, Notifications › This device after iOS has answered: allowed, or turned off (only the phone's Settings app changes either) | Allowed and registered with the server: "Push on this device On" + "Turn it off in iOS Settings.", with Send a test; allowed and still registering: "Connecting…"; allowed but registering failed: "Not connected" + "iOS allows notifications, but this iPhone isn’t set up to get them yet.", with Try again; off: "Push on this device Off" + "Notifications are off for GolfHelm in iOS Settings. Turn them on there, then come back."; all with Open iOS Settings (GolfHelm's page in the Settings app, `app-settings:`). Back in the app it reads iOS again, and push turned on there registers with Apple at once | `useNativePush` (`visibilitychange`), `openNativeAppSettings` (`src/lib/utils/capacitor.ts`) | settings.test › CH-8903; native-push.test › CH-8903 |
| CH-8980 | Settings › Preferences › Time format (a device preference, like the distance unit) | "12-hour" or "24-hour", beside "Times read 3:30 PM" or "Times read 15:30", in your team’s time zone. Choosing one redraws every time Clubhouse shows (Calendar, Home, Hub, Classes, Messages, What’s new, Qualifiers, CoachHelm, the sidebar’s next event, the time fields) at once, with no request. Only display changes: what is stored and what a message sends to others stays as it was | `ChClockProvider` (`lib/use-clock.tsx`; cookie `ch_clock` read by the server so the first frame is right, `localStorage` for other tabs), `restyleClock`, `clockFromMinutes` (`lib/clock-format.ts`), `useDevicePrefs`; desktop Segmented, phone picker row | settings-time-format.test › CH-8980; clock-format.test; clock-surfaces.test |
