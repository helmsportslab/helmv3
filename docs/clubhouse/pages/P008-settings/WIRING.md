# P008 — Settings: wiring map

<!-- clubhouse:release-audit:start -->
## Current ownership audit — 2026-10-06

Root: `src/clubhouse/screens/settings`. The AST inventory found 26 source
files, 33 overlay/control sites and 8 motion nodes. Desktop section swaps,
phone pushes, settings sheets and reorder list.

Exact call sites, direct package imports, responsive styles and mapped tests
are in the [all-page audit](../../ALL_PAGE_AUDIT.md#p008-settings). Shared
Modal/Menu/PhoneScreen owners and shell behavior are audited once there;
counts include wrappers rather than unique popups.
<!-- clubhouse:release-audit:end -->

## Entry point

```text
Route:                   /golf/dashboard/settings (coach and player), ?section=
                         /golf/dashboard/settings/notifications and /golf/dashboard/settings/coaching-intelligence
                         are the old links; each hands the same route a fixed section
Page:                    src/app/golf/(dashboard)/dashboard/settings/page.tsx (always ClubhouseSettingsRoute; the flag and the
                         Fairway branch were removed on 2026-11-14, #2527);
                         settings/notifications/page.tsx (section notifications) and
                         settings/coaching-intelligence/layout.tsx (coach: section coachhelm; player: none) do the same
Clubhouse route adapter: src/clubhouse/routes/settings.tsx (session, team; a missing team is not an empty state, the team
                         cards just are not there; a session with neither profile renders nothing)
Server loader:           src/clubhouse/data/settings.ts loadSettings (every read in one server pass, each with its own
                         error flag; each failed read logs through chLogServer('settings', …) and never fails the page)
Screen:                  src/clubhouse/screens/settings/Settings.tsx (live container: the writes, this device's push, the
                         native flag) -> SettingsView.tsx (header, rail, the open section, the page's copy of the data);
                         at 820px or less (useChPhone) SettingsView renders phone/SettingsPhone.tsx over the same data,
                         writes and device (81901)
Skeleton:                src/clubhouse/screens/settings/SettingsSkeleton.tsx#SettingsRouteSkeleton (CH-8401, by section since 2026-11-15; a phone version of the list is
                         switched in CSS), from settings/loading.tsx and the loading files of the two old links
```

## End-to-end graph

```text
UI (SettingsView rail; AccountSection, NotificationsSection, TeamSection, GolfSection, CoachHelmSection, PreferencesSection;
    on the phone SettingsPhone and AccountPhone, NotificationsPhone, TeamPhone, GolfPhone, CoachHelmPhone, PreferencesPhone)
↓
Action: the cards' handlers. Forms and dialogs go through useSaveAction (useAction, with the work that follows a landed save
        inside the action so the toast's Retry finishes it); switches, segments and pickers through useInstantSave; the
        CoachHelm settings through usePhilosophy's ordered queue
↓
Shared behaviour: screens/settings/hooks.ts (useDelivery, useRouting, useCoachHelmPower, useInvite, useMembership,
                  usePushToggle, useAvatarUpload, useReportProblem, useSignOut, useDeleteAccount, useDevicePrefs and the
                  SAVE_COPY toasts) is what a desktop card and a phone screen both call, so a save has one set of copy,
                  numbers and rollback
↓
Client controller: keepSaved (SettingsView) wraps the writes so a landed write also patches the page's copy of the data;
                   useAction and useInstantSave add the offline refusal (CH-1903), the slow notice (CH-1902), chReport,
                   the toast and the haptic
↓
Writes: createLiveWrites (screens/settings/writes.ts): direct RLS-scoped Supabase writes, Supabase Auth, and the server actions
↓
Server actions: app/actions/notification-preferences.ts, app/golf/actions/{v3/notification-prefs,coaching-philosophy,teams,insights,team-switcher}.ts,
                DELETE /api/account/delete
↓
Data: users, golf_coaches, golf_players, golf_teams, organizations, golf_team_settings, golf_team_members,
      golf_team_join_requests, golf_coach_philosophy, golf_coachhelm_settings, golf_team_coachhelm_settings,
      golf_player_notification_state, storage avatars
↓
Realtime: none
↓
Contract outcomes: CONTRACT.md (Bridge IDs 8ccii, catalog CH-8xxx)
↓
Bridge: recorded, not wired (D-68)
↓
Tests: src/clubhouse/__tests__/settings.test.tsx (the screen), settings-server.test.tsx (loader, route, addresses, loading
       files, live writes), logic.test.ts (the settings model), native.test.tsx (sign-out order)
```

## Actions

Each action's record is in `config/clubhouse/pages/P008-settings.json`
(`actions`), and the whole list is readable in
`docs/clubhouse/generated/CLUBHOUSE_ACTION_MAP.md`. A form save offline is
refused before anything is sent (the shell's 10703, CH-1903); a switch or
CoachHelm autosave offline is refused by Settings (80701). The photo upload,
push on this device, sign out, copy and Report a problem check nothing first.

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P008-OPEN-SECTION | Section rail | `show` (via `go` when dirty) | none | none | address 80102 · role 80801 · unsaved confirm 81202 |
| ACT-P008-SAVE-PROFILE | Profile › Save changes | `save.run` (`settings.saveProfile`) | `writes.saveProfile` (direct, by user id, only the changed columns; zero rows is a failure) | golf_coaches, golf_players | name 80501, 80502 · lands 80901 · fails 80601 · read fails 80625 · refresh 81501 · keeps edits 81205 · refused 80808 · Retry 81402 |
| ACT-P008-UPLOAD-PHOTO | Profile › Add or Replace photo | `upload` | `writes.uploadAvatar` (avatars bucket, `<userId>/avatar-<time>.<ext>`) | storage avatars | refused or fails 80602 · uploading 80302 (tested in the preview only) · no photo 80404 |
| ACT-P008-CHANGE-EMAIL | Email › Send confirmation, Enter | `send.run` (`settings.changeEmail`) | `writes.changeEmail` (`auth.updateUser`) | Supabase Auth | not an address 80503, same email 80504 · lands 80901 · fails 80603 · Enter 82001 |
| ACT-P008-CHANGE-PASSWORD | Password › Update password | `change.run` (`settings.changePassword`) | `writes.changePassword` (signs in with the current password, then `auth.updateUser`) | Supabase Auth | problems 80505 to 80507 · lands 80901 · fails 80604 · needs the current one 80807 |
| ACT-P008-SET-DELIVERY | Email and push switches, quiet mode | `flip` (`useInstantSave`) | `updateNotificationPreferences` | users.notification_preferences | silent when it lands 80902 · fails 80605 · rolls back 81302 · saving 81301 · offline 80701 · Retry 81402 · quiet mode 81003 |
| ACT-P008-SET-DIGEST | Weekly team email switch (coach) | `save.run` (digest) | `writes.setDigest` → `saveCoachingPhilosophy` | golf_coach_philosophy | fails 80606 · read fails 80628 · rolls back 81302 |
| ACT-P008-TOGGLE-DEVICE-PUSH | Push on this device | `togglePush` | `usePushSubscription` | browser subscription | fails 80607 · blocked 81002 |
| ACT-P008-SET-ROUTING | CoachHelm updates switch (player) | `setCell` | `setCategoryChannel` | golf_player_notification_state | fails 80608 · read fails 80627 · quiet mode 81003 |
| ACT-P008-BULK-ROUTING | Mute push, Mute email, Reset | `bulk` | `setAllChannels` | golf_player_notification_state | reset confirm 81104 · fails 80609 |
| ACT-P008-SET-ROUTING-QUIET | CoachHelm quiet mode (player) | `save.run` (quiet) | `setQuietMode` | golf_player_notification_state | fails 80610 |
| ACT-P008-SAVE-TEAM | Team details › Save changes | `save.run` (`settings.saveTeam`) | `writes.saveTeam` (organization, then team, only the changed columns; zero rows is a failure) | golf_teams, organizations | 80508 to 80510 · lands 80901 · fails 80611 · read fails 80629 · refresh 81501 · staff 80805 · refused 80808 |
| ACT-P008-COPY-INVITE | Copy code, Copy link, Share | `copy`, `share` | none | none | fails 80613 · success haptic 81705 |
| ACT-P008-REGENERATE-CODE | Invite players › Make a new code | `regen.run` (`settings.regenerateCode`) | `regenerateJoinCode` | golf_teams | confirm 81103 · lands 80901 · fails 80612 · read fails 80630 · Retry 81402 · own team 80806 |
| ACT-P008-SAVE-SCORING | Team defaults › Default tees; Team details › Team timezone | `scoring.pick` (`useInstantSave`) | `writes.saveScoring` (upsert by team, only the changed column) | golf_team_settings | timezone confirm 81110 · fails 80614 · rolls back 81302 · read fails 80631 |
| ACT-P008-SAVE-REMINDERS | Event reminders › Save changes | `save.run` (`settings.saveReminders`) | `writes.saveReminders` (upsert by team, only the changed columns) | golf_team_settings | 80511 · lands 80901 · fails 80615 · read fails 80632 |
| ACT-P008-SAVE-GOLF | Golf details › Save changes (player) | `save.run` (`settings.saveGolf`) | `writes.saveGolf` (by player id, only the changed columns; zero rows is a failure) | golf_players | 80512 to 80515 · lands 80901 · fails 80616 · read fails 80633 · refused 80808 |
| ACT-P008-LEAVE-TEAM | Team › Leave team (player) | `leave.run` (`settings.leaveTeam`) | `writes.leaveTeam` → `leaveGolfTeam` (server: an open round is refused with its id, CH-8514; removes the player's own row; one bell line to each coach of the team; zero rows is a failure). A lost answer → `haveILeftGolfTeam` (server: only no place at all, inactive ones included, is having left) | golf_team_members, golf_rounds, golf_team_coach_staff, notifications | confirm 81102 · lands 80901 · fails 80617 · read fails 80634 · refresh 81501 |
| ACT-P008-REQUEST-JOIN | Join a team › Ask to join, Enter (player) | `join.run` (`settings.requestJoin`) | `createTeamJoinRequest` | golf_team_join_requests | no team 80402 · lands 80901 · fails 80618 · refresh 81501 · Enter 82001 |
| ACT-P008-CANCEL-JOIN-REQUEST | Join a team › Cancel (player) | `cancel.run` (`settings.cancelRequest`) | `cancelJoinRequest` | golf_team_join_requests | waiting 80403 · lands 80901 · fails 80619 · kept 81204 |
| ACT-P008-SET-COACHHELM-COACH | CoachHelm › On your dashboards | `setCoachOn` (`useInstantSave`) | `writes.setCoachHelmCoach` (update, else insert) | golf_coachhelm_settings | turn-off confirm 81105 · fails 80620 · rolls back 81302 · read fails 80635 |
| ACT-P008-SET-COACHHELM-TEAM | CoachHelm › For the whole team (head coach) | `save.run` (team) | `updateTeamCoachHelmSettings` | golf_team_coachhelm_settings | head coach only 80804 · fails 80621 · rolls back 81302 |
| ACT-P008-SAVE-PHILOSOPHY | Sensitivity, confidence, windows, display | `change` (ordered queue, sliders wait 600ms) | `writes.savePhilosophy` (update, zero rows a failure; or create the row on the first save) | golf_coach_philosophy | fails 80622 · saving 80303 · waiting slider 81206 · kept 81204 · refused 80808 |
| ACT-P008-SET-ANIMATIONS | Preferences › Animations | `updatePreferences` | `useAppearancePreferences` | this device's storage | motion 81608 |
| ACT-P008-SET-HAPTICS | Preferences › Haptics (app) | `setHapticsEnabled` | `haptics-pref` | this device's storage | tick 81707 |
| ACT-P008-SET-CLOCK | Preferences › Time format (12-hour, 24-hour; the phone's picker row) | `setClock` (`useDevicePrefs` → `ChClockProvider`) | cookie `ch_clock` (read by `clockHint` for the first frame) and `localStorage` `ch_clock` (other tabs); no server write | this device | every Clubhouse time redraws at once 80780 |
| ACT-P008-SET-ONE-KEY | Preferences › One-key shortcuts (desk only, where the command layer runs) | `setOneKey` (`useDevicePrefs`) | `shell/command/one-key.ts` (shared with the Keyboard shortcuts sheet’s switch); no server write | `localStorage` `ch_one_key_shortcuts` (this device) | off: G, `/`, `?` and page letters do nothing; Cmd or Ctrl shortcuts keep working (#2874) |
| ACT-P008-REPORT-PROBLEM | Help and legal › Report a problem | `report` | Sentry feedback, else mail | none | falls back to email 81001 |
| ACT-P008-SIGN-OUT | Session › Sign out | `writes.signOut` | `writes.signOut` (push teardown, active team, session) | Supabase Auth | fails 80624 |
| ACT-P008-DELETE-ACCOUNT | Session › Delete account | `del.run` (`settings.deleteAccount`) | `DELETE /api/account/delete` (one atomic `auth.admin.deleteUser`; the shared demo accounts get 403 "The demo account can't be deleted."), then `cleanupAfterDelete` | the account and its rows (team rows it created stay, creator set to NULL: migration 20261213140000) | confirm 81101 · lands 80903 · fails 80623 · Retry 81402 |
| ACT-P008-RETRY-READ | A notice's Try again | `onRetry` (`router.refresh`) | none | none | reads the page again 81401 |

### On the phone

Same actions, same writes and hooks, other controls. Nothing on the phone writes
anything new.

| Desktop control | Phone control | Note |
| --- | --- | --- |
| Section rail | List rows; a section is a history entry (`usePhoneStackHistory`, CH-1906) | `?section=` opens it pushed |
| Profile › Save changes | Profile sheet › Save (off until changed) | closes on success; asks before closing with changes (CH-8509) |
| Email › Send confirmation | Change email sheet › Send, Enter | Account shows the "check your inbox" note |
| Password › Update password | Password sheet › Update | |
| Email and push, quiet mode | A kind row opens a sheet of Email and Push switches; Quiet mode is a switch row | `useDelivery` |
| CoachHelm updates switches | A kind (Rounds and reviews, Goals, Insights) opens a sheet of In app, Push and Email | one `setRoutingAll` per flip (`useRouting.setGroup`) |
| Mute push, Mute email, Reset | All CoachHelm updates: three rows; Reset asks in an action sheet (CH-8504) | `useRouting.bulk` |
| Copy code, Copy link, Share | Copy code, Copy link, and Share where the device has a share sheet | |
| Make a new code | New code › action sheet (CH-8503) | |
| Team defaults › Default tees | One picker row (Default tees), saving as it is picked | `useScoring`, `saveScoring` |
| Event reminders › Save changes | Send reminders saves as it flips; each time is a slider sheet with Save | `saveReminders` |
| Team details › Save changes | Team details sheet (name, season, school) | |
| Golf details › Save changes | Golf details sheet | |
| Leave team | Leave team › action sheet (CH-8502) | |
| Join a team form | Join a team sheet | |
| CoachHelm switches | Switch rows; turning dashboards off asks in an action sheet (CH-8505) | `useCoachHelmPower` |
| CoachHelm sliders, segments | Slider rows and picker rows | `usePhilosophy`, the same ordered queue |
| Delete account › typed confirm | Action sheet (CH-8501), then the typed sheet (CH-8510) | |

### Saves and other devices (30 Dec 2026)

A form sends only the columns changed on it, so a change made on another device
stays. An old Try again never undoes a newer choice (`NEWER_KEPT`). A save with
no answer says it may have saved. A grouped CoachHelm update reads the stored
choices first and changes only its own; if that read fails nothing is written
(`setRoutingAll`). An assistant is known from the page's own read, so the staff
invite never shows for one.

## Components

| Path | Purpose | States |
| --- | --- | --- |
| `screens/settings/Settings.tsx` | The live container: `createLiveWrites`, `usePushSubscription`, the native flag, `router.refresh` | 80101, 81501 |
| `screens/settings/SettingsView.tsx` | Header, rail, the open section, the unsaved-changes confirm, the page's copy of the data (`keepSaved`) | 80101, 80102, 80801, 81202, 81204, 81708 |
| `screens/settings/Account.tsx` | Profile, Email, Password, Help and legal, Session and account | 80404, 80501 to 80507, 80601 to 80604, 80623, 80624, 80625, 81001, 81101 |
| `screens/settings/Notifications.tsx` | `DeliveryCard` (email, push, quiet mode, weekly email), `RoutingCard` (CoachHelm updates) | 80605 to 80610, 80626 to 80628, 81002, 81003, 81104 |
| `screens/settings/Team.tsx` | Team details, Invite players, Team defaults, Event reminders | 80401, 80508 to 80511, 80611 to 80615, 80629 to 80632, 81103 |
| `screens/settings/Golf.tsx` | Golf details, Team (leave) or Join a team | 80402, 80403, 80512 to 80515, 80616 to 80619, 80633, 80634, 81102 |
| `screens/settings/CoachHelm.tsx` | The team and dashboards switches, sensitivity, confidence, windows, display (since 2026-12-23 without the priority order, alert kinds, their thresholds, delivery and three dashboard switches, which nothing read; since 2026-11-16 without Show strokes gained and Show advanced statistics; the columns stay) | 80303, 80620 to 80622, 80635, 81105, 81206 |
| `screens/settings/Staff.tsx`, `phone/StaffPhone.tsx` | The coaching staff on Team (coach): staff, assistants waiting, invites | — |
| `screens/settings/LiveRounds.tsx` | Live rounds (player, P-6, 2026-10-25): the practice level menu and the read-only qualifier row; `setLivePrefs` in `actions/round-live.ts`, `golf_round_live_prefs` | CH-16661, CH-16662, CH-16664 |
| `screens/settings/hold-during-class.ts` | Hold during class (player, P-10, 2026-10-25): `golf_player_class_settings.hold_pushes`, own RLS write; off also calls `releaseMyHeldPushes` | CH-8030, CH-8216 |
| `screens/settings/native-push.ts` | This device's push in the iOS app (Notifications) | — |
| `screens/settings/course-location.tsx` | The team's course location, the sun source for the global light | — |
| `screens/settings/Preferences.tsx` | Animations, Haptics (app) | 81608, 81707 |
| `screens/settings/parts.tsx` | `Card`, `Row`, `Field`, `SaveBar`, `ReadFailed`, `useUnsavedGuard`, `useDraft`, `useSaveAction`, `useInstantSave`, `SettingSwitch` | 80301, 80625 to 80635, 81201 to 81205, 81301, 81302, 81401, 81402 |
| `screens/settings/live.ts` | `keepSaved`: a landed write also patches the page's copy of the data | 81204 |
| `screens/settings/model.ts` | Types, `SECTIONS`, `parseSection`, the validators, labels | 80501 to 80515, 80801 |
| `screens/settings/writes.ts` | `createLiveWrites`, `afterDeleteHref`, `changed` (an update that changed no row is a failure) | 80806, 80807, 80808, 80903 |
| `screens/settings/SettingsSkeleton.tsx` | Route skeleton, with a phone version of the list | 80201 |
| `screens/settings/skeleton-shape.ts`, `waiting.tsx` | Each section's cards while they load, by title and height; the same blocks hold the place of a card that reads for itself (Live rounds, During class, Course location) | CH-8401 |
| `screens/settings/hooks.ts` | The behaviour a desktop card and a phone screen share (see the graph), and `SAVE_COPY` | CH-8001 to CH-8025 (the toasts), 81302, 81402 |
| `screens/settings/phone/SettingsPhone.tsx` | The phone list and its pushed sections, the top bar, the history entries, the hosted Profile, Email and Password sheets | 81901, CH-1906 |
| `screens/settings/phone/ui.tsx` | `Group`, `NavRow`, `LinkRow`, `ActionRow`, `SwitchRow`, `SliderRow`, `PickerRow`, `FieldRow`, `Problem` | 81901 |
| `screens/settings/phone/sheets.tsx` | `FormSheet` (Cancel, title, Save), `ListSheet` (title, Done), `PickerSheet`, `ActionSheet`, `useSheetDraft`; on the native dialog with `useSheetDrag` | 81901, CH-8509, CH-1611 |
| `screens/settings/phone/AccountPhone.tsx` | Account, and the Profile, Email, Password and typed-delete sheets | CH-8001 to CH-8004, CH-8023, CH-8101 to CH-8107, CH-8201, CH-8304, CH-8501, CH-8510 |
| `screens/settings/phone/NotificationsPhone.tsx` | The kind rows and their sheets | CH-8005 to CH-8008, CH-8010, CH-8202 to CH-8204 |
| `screens/settings/phone/TeamPhone.tsx` | Invite card, Team details, scoring pickers, reminders | CH-8011 to CH-8015, CH-8013, CH-8108 to CH-8111, CH-8205 to CH-8208, CH-8301, CH-8503 |
| `screens/settings/phone/GolfPhone.tsx` | Golf details sheet, Team (leave) or Join a team | CH-8016 to CH-8019, CH-8112 to CH-8115, CH-8209, CH-8210, CH-8302, CH-8303, CH-8502 |
| `screens/settings/phone/CoachHelmPhone.tsx` | The power switches and every CoachHelm setting as rows | CH-8020 to CH-8022, CH-8211, CH-8405, CH-8505 |
| `screens/settings/phone/PreferencesPhone.tsx` | Animations, Haptics (app) | CH-8608, CH-8707 |

## Hooks

| Path | Type | Used by |
| --- | --- | --- |
| `src/hooks/golf/use-push-subscription.ts` (`usePushSubscription`) | shared, not UI | Settings.tsx |
| `src/hooks/golf/use-appearance-preferences.ts` (`useAppearancePreferences`) | shared | Preferences.tsx |
| `src/lib/utils/haptics-pref.ts` | shared | Preferences.tsx |
| `src/clubhouse/lib/use-action.ts`, `haptics.ts`, `track.ts`, `reduced-motion.ts`, `motion.ts` | Clubhouse | throughout |
| `src/clubhouse/lib/use-phone.ts` (`useChPhone`), `sheet-drag.ts` (`useSheetDrag`), `shell/phone-chrome.tsx` (`PhoneTop`, `usePhoneStackHistory`, `useBackFromMore`) | Clubhouse | SettingsView, phone/ |

## Services / server actions

| Name | Path | Existing/New/Held | Purpose |
| --- | --- | --- | --- |
| getNotificationPreferences, updateNotificationPreferences | actions/notification-preferences.ts | Existing | email and push |
| setCategoryChannel, setAllChannels, setQuietMode | golf/actions/v3/notification-prefs.ts | Existing | the player's CoachHelm updates |
| saveCoachingPhilosophy, revalidateCoachingPhilosophyPaths | golf/actions/coaching-philosophy.ts | Existing | the weekly email flag, the CoachHelm cache paths |
| regenerateJoinCode, createTeamJoinRequest, cancelJoinRequest, getPlayerJoinRequests | golf/actions/teams.ts | Existing | invite code and join requests |
| getTeamCoachHelmAccess, getOrCreateTeamCoachHelmSettings, updateTeamCoachHelmSettings | golf/actions/insights.ts | Existing | the team-wide CoachHelm switch (head coach) |
| clearActiveTeam | golf/actions/team-switcher.ts | Existing | after sign out and delete |
| DELETE /api/account/delete | app/api/account/delete/route.ts | Existing | delete the signed-in user's account in one atomic auth delete; refuses the shared demo accounts (403) |
| Direct client writes | screens/settings/writes.ts | Existing | golf_coaches, golf_players, golf_team_settings, golf_teams, organizations, golf_team_members, golf_coachhelm_settings, golf_coach_philosophy, avatars, Supabase Auth |

## Data resources

### DATA-SETTINGS

```text
Tables:   users, golf_coaches, golf_players, golf_teams, organizations, golf_team_settings, golf_team_members,
          golf_team_join_requests, golf_coach_philosophy, golf_coachhelm_settings, golf_team_coachhelm_settings,
          golf_player_notification_state
RPCs:     golf_my_join_requests and golf_team_by_join_code, inside getPlayerJoinRequests and createTeamJoinRequest
Storage:  avatars (public URL; the path starts with the user's folder)
Realtime: none
Cache:    none on the server; the page keeps its own copy of the data (81204) and a fresh read replaces it
RLS:      own rows for profile and golf details; any staff coach for the team settings (golf_team_settings, via
          golf_team_coach_staff); any staff coach of the team whose own organization is the team's for the team row
          (golf_teams_update_coach); any coach of the organization for the organization; a player can delete their own
          team membership; the head coach only for the team CoachHelm row (is_golf_team_head_coach; the action checks
          too); own rows for golf_coachhelm_settings and golf_coach_philosophy. Checked against the live policies
          (pg_policies, read-only) on 2026-10-17.
Read path:  the server loader (RLS-scoped client, no service role)
Write path: the writes above; forms save on Save changes, switches save on change
```

### DATA-SETTINGS-FACTS (1 January 2027)

`data/settings-facts.ts` `loadSettingsFacts`, called by `loadSettings` in the
same pass with the signed-in client. Each fact is read on its own: one that
fails is logged as `facts.<name>` and only its card says so. None is ever
written back.

| Fact | Who | Source | Drawn in | Opens |
| --- | --- | --- | --- | --- |
| `account` | both | the sign-in record | Account lead | none |
| `phones` | both, own | `device_tokens`, active | Account lead, Your phones | none |
| `inbox` | both, own | `notifications`, `golf_calendar_notifications`, 28 days | Notifications lead | CTL-P008-157 |
| `next` | both, own team | `golf_events`, next, no class or cancelled event | Preferences lead | CTL-P008-159 |
| `roster` | coach | `golf_team_members`, active | Team lead, section bar | CTL-P008-150 |
| `rounds` | coach | `golf_rounds`, a year, the engine's own filters | CoachHelm lead | CTL-P008-155, CTL-P008-156 |
| `reminder` | coach | `golf_events` that ask for a reply, `golf_event_attendance` | Event reminders | CTL-P008-154, CTL-P008-153 |
| `setUp` | coach | the team's terms, `golf_team_settings.course_latitude` | Team set-up | CTL-P008-151, CTL-P008-152 |

The line in the CoachHelm lead is `max(ABSOLUTE_MIN_ROUNDS, Minimum rounds)`,
what the pattern miner needs inside the lookback. The first note of any kind
needs only Minimum rounds, of any age, so the card names both. The engine uses
one coach's numbers for the whole team (`resolveEngineOwner`). When they are
another coach's, `rounds.runsOn` carries that coach's minimum and lookback, and
the card counts with them and says whose they are.

Reminder times are the runs the hourly job sends on, not the lead itself: a
3:30 start with a one hour reminder goes out at 3:00.

CTL-P008-160, "Still to add" in the Golf profile lead, names what the roster
still lacks and goes where it is added: the Golf details card or sheet, or
Account when only a photo is missing.

A coach's round counts follow row level security: rounds a player posted for a
former team are not in them, though the engine reads those too.

## Held dependencies

None. `status.data` is existing and the manifest lists no held plan.

## Impact notes

- The server actions were shared with Fairway's Settings until its retirement on
  2026-11-14; they are still shared code outside `src/clubhouse`.
- A new card must use `useSaveAction` (or `useInstantSave`) so its landing work
  runs on Retry, and a new write that changes a value a card shows needs a patch
  in `keepSaved`, or the section shows the old value on return (81204).
- `golf_coach_philosophy` has one row per coach (unique on coach_id): the first
  CoachHelm save creates it and its id must be kept (81204), or the next save
  fails.
- The loader reads `golf_coach_philosophy` and `golf_teams` once each (merged
  2026-10-17); the digest comes from the philosophy row and the team name from
  the team row each role reads.
- Unsaved edits are guarded by `DirtyContext`: a card that holds edits must call
  `useReportDirty`.

## Production parity (2026-10-17)

Every control above was checked against what production's Settings sends
(`FairwaySettingsGeneral`, `FairwaySettingsCoachingIntelligence`,
`JoinTeamSection`, `useCoachPhilosophy`, `useCoachHelmSettings` (deleted
2026-11-25 as unused); the Fairway
files were deleted on 2026-11-14 and are kept in the tag
`archive/fairway-2026-11-15`) and against the server's role check (the action's
guard and the live RLS policies). Same tables, columns, filters and actions
throughout: profile by `user_id`, golf details by player id, team settings
upserted on `team_id`, organization then team, the join code through
`regenerateJoinCode` (cookie-aware active team, as Fairway), join requests
through `createTeamJoinRequest` with the code trimmed and upper-cased, leave as
the player's own membership delete, the digest through `saveCoachingPhilosophy`,
delivery keys from `DELIVERY_NOTIFICATION_GROUPS` without `pipeline` and
`profile_views` (as Fairway), the player matrix through `setCategoryChannel` /
`setAllChannels` / `setQuietMode`, the team CoachHelm switch only for the head
coach (an assistant sees it off-limits, as Fairway's P084), the staff invite
hidden from a known assistant (`createStaffInvite` is head-coach only). Scoring
choices and time zones are Fairway's lists; every stored team value is one of
them (production, 5 rows). The legacy `/settings/notifications` and
`/settings/coaching-intelligence` links open Notifications and (coach)
CoachHelm.

Two differences, fixed:

- **Reminders off with the times out of order.** `remindersProblem` passes a
  schedule that is switched off, but the database's
  `golf_team_settings_event_reminder_ordering` CHECK applies either way, and
  Fairway checks the order unconditionally. On desktop, times left out of order
  and then switched off sent and came back as a database error. The card now
  checks the order whatever the switch says and keeps the two times on screen
  while they are out of order (`Team.tsx` `RemindersCard`). The phone could not
  reach this: its switch saves the last saved times.
- **Ask to join, then the fresh read.** `useMembership` held the requests it
  mounted with, so the refresh after a request landed brought the waiting
  request to the page's data but the card kept the form, until the section was
  reopened (Fairway re-reads its requests at once). It now follows a new read
  (`hooks.ts`), on desktop and the phone.

Tests: `src/clubhouse/__tests__/wiring-p008-settings.test.tsx` (each fails
without its fix).
