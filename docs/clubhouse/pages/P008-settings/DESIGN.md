# P008 — Settings: design handoff

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

Desktop and phone sections enter immediately without an outgoing wait,
using one normal 260ms entrance. Reduced motion and Animations off use zero
duration. Inline validation/save feedback follows the same preference.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current implementation audit — 2026-10-06

Check the single 260ms entrance without exit wait; verify instant reduced
motion, drag/scroll conflicts and pending saves.

The approved boards and phone specification remain the design authority.
[all-page audit](../../ALL_PAGE_AUDIT.md#p008-settings) records current
implementation owners; source token durations do not certify smoothness,
visual fidelity or device behavior.
<!-- clubhouse:release-audit:end -->

## Package

```text
Source:   none. The handoff (v1 and v2) has no Settings screen; the owner chose the layout and the pieces
          (D-18, 2026-09-29) and the page is built from the design system.
Version:  design/handoff/design-system/components (Surface, Inset, PopoverPanel, FormField, Input, Select,
          Switch, Segmented); design/handoff/sidebar.css and depth.css are the manifest's desktop files
Date:     2026-09-29
Status:   desktop draft (the owner has not reviewed the built screen); phone approved by the owner 2026-09-30
          (docs/clubhouse/phone/settings.md, mockups linked there) and built
```

## Design objective

A quiet control room on the depth vocabulary: one page, a rail of sections, and
cards that each own their save. Nothing is saved behind the person's back that
they cannot see, and a card that could not read its data never shows a blank
form that could be saved over the real values.

## Problems being solved

Three separate routes (general, notifications, coaching intelligence) collapse
into one page. The old page could show a blank form after a failed read, could
not clear an organization field once it was set, sent a new invite code without
asking, and deleted an account without a typed confirmation (D-18).

## User goal

Change one thing, see that it took, and leave.

## What each section leads with (1 January 2027)

Settings answers "is this set up, and what is it doing?" before it asks for a
change. Every section opens with one green card drawn from facts the app
already stores (`screens/settings/facts.ts`), in brass figures, with the forms
around it:

| Section | The lead | Opens |
| --- | --- | --- |
| Account | Member since, last sign-in, phones, email confirmed | none |
| Notifications | Four weeks of notices by kind, and how each kind arrives now | the page each kind is about |
| Team (coach) | The team code, who is on, who joined last | Roster |
| CoachHelm (coach) | Each player’s rounds against the number CoachHelm needs to find a pattern | CoachHelm, the closest player's file |
| Golf profile (player) | The player as the roster shows them | My stats |
| Preferences | The next event in the clock and units chosen here | Calendar |

The Team section also has the set-up list (six things a team needs, each going
to the card that settles it), the next event's reminder times and the school
year. They move as the settings beside them change. A fact that did not load
says so in its own card; the forms never wait for it, and nothing is estimated.

## Visual hierarchy

Since 1 January 2027 the sections are a bar across the top (a brass seat, the
name and what the section holds now; the open one is solid green with a lit
seat) and the cards fill the page in two columns, 1.62 to 1, folding to one
under an 860px canvas, where a section's seat sits over its words so all stay
on one line.

The brass is the shared parts (`ui/Brass.tsx`, `styles/brass.css`): each green
card wears the lead card's frame with a foil seat, Team set-up the rim, each
card's head a seat (`CARD_ICON` and `groupIcon` in `section-look.ts`, so a card
in waiting has the mark it loads with), figures are `StatFigure`, and a chosen
option is the brass chip. A card whose rows have marks of their own
(Preferences, Help and legal on desktop) has none at its head, and a danger
zone never has one. Settings keeps its own drawings where no shared part fits:
the players' bars with their line, the four weeks of notices, the reminder
line, the school year, the sun's arc and the set-up ring.

Units and time are a card of their own in Preferences. On desktop the name and
photo being typed in Profile show in the Account lead (CH-8304). CoachHelm's
Minimum rounds comes first, since the lead counts with it. The
paragraph below is the layout before that.

Header (Settings; role, team and email), the rail (208px, sticky), a 48px gap,
then one section at up to 760px, the reading measure (`--ch-measure-reading`;
visual pass 2026-10-28, it was 640). A card is the design system's Surface: 15px
title, caption, actions on the right, a 16/20 body, and the ivory footer (status
on the left, Save on the right). The open section is a flat green tint in the
rail. Below an 860px canvas the rail becomes a scrolling strip above the
section; below 560px forms stack.

## Components

### Reused Clubhouse primitives

`Avatar`, `Badge`, `Button`, `IconButton`, `Icon`, `Modal`, `InlineNotice`,
`EmptyState` (section), `SectionBoundary`, `Skeleton`, `Switch`, `Segmented`,
`Select`, `Slider`, `Toast`, `useChReducedMotion`.

### New Clubhouse components

`Settings` (the live container), `SettingsView` (header, rail and the open
section), the six sections (`AccountSection`, `NotificationsSection`,
`TeamSection`, `GolfSection`, `CoachHelmSection`, `PreferencesSection`), the
shared pieces in `parts.tsx` (`Card`, `Row`, `Field`, `SaveBar`, `ReadFailed`,
`SettingSwitch`, and the hooks `useDraft`, `useSaveAction`, `useInstantSave`,
`useUnsavedGuard`), `keepSaved` (`live.ts`), `SettingsSkeleton`, and
`createLiveWrites` (`writes.ts`). The behaviour the desktop cards and the phone
share is in `hooks.ts` (`useDelivery`, `useRouting`, `useCoachHelmPower`,
`useInvite`, `useMembership`, and the rest). The phone screen is in `phone/`
(below).

### Modified Clubhouse components

None beyond the foundation's v2 changes (motion, haptics).

## Actions affected

All of them: the list is `config/clubhouse/pages/P008-settings.json` `actions`,
and the graph is WIRING.md.

## Contract categories affected

All 25 (CONTRACT.md).

## Motion intent

Switching section is a base crossfade with a 6px settle (CH-8601, `CH_ROUTE`);
the save status fades in and settles after about two seconds (CH-8602); a switch
thumb slides on a small spring (CH-8603); confirms rise (CH-8604); toasts slide
up (CH-8605); presses are
the shell's (CH-8607). Animations off in Preferences makes all of it instant
(CH-8608). Everything uses the v2 tokens (D-64).

## Haptic intent

v2 grammar (D-70): a selection tick for a section, a switch, a segment and each
slider step; success when a save lands and when an invite code or link is
copied; error when a save fails or a photo is refused; warning when Delete
account opens, when Update password is pressed with a problem, and on every
Discard; the light tap on primary buttons. A switch, segment, slider or autosave
that saves on change is silent when it lands (its selection tick was the
feedback, 80902). Turning Haptics back on gives one selection tick.

## Desktop

The section bar over the section's two columns. Left and Right move along the
bar. Unsaved changes
on any card are guarded: switching section asks (CH-8507), following a link asks
(CH-8506), closing the tab asks (CH-8508).

## Phone

Built 2026-09-30, to the design the owner approved that day
(`docs/clubhouse/phone/settings.md`, with the mockups linked in its Status line;
where the text and the mockups differ, the mockups won). At 820px or less
(`useChPhone`) `SettingsView` renders `phone/SettingsPhone.tsx` in place of the
rail page: a different screen over the same data, writes and catalog numbers
(81901).

- **The Ledger on the phone** (2026-10-08, the owner's "Mobile clubhouse pass"
  board carried from Coach Home): no stacked white cards. The page sits on the
  parchment at 26px 20px 32px with 36px between sections; each group is a flush
  section, its heading under the engraved double rule in the 19px bold sans in
  forest ink, its rows on soft seams (58px, the label in the 15px bold sans),
  and its footnote flush to the section's edge. Rows press with the Ledger's
  tint, bleeding 12px past the edge, never a scale. The sheets keep their inset
  form cards.
- **The list.** The large title "Settings" under the double rule, in the 31px
  bold sans in forest ink (the bar carries only "‹ More"); who you are (photo or
  initials coin set in the Ledger's ring, name, role and team, and the handicap
  for a player), flush, opening the Profile sheet; the sections on a rule, each
  row an engraved icon tile (CoachHelm's tile stays dark), a label, a short
  summary and a chevron (coach: Account, Notifications, Team, CoachHelm,
  Preferences; player: Account, Golf profile, Notifications, Preferences); Help
  and legal (Report a problem, Privacy policy, Terms of service); and Sign out,
  a red row on its own rule. The tab bar stays (since 2026-10-13 the section
  strip, which replaced the tab bar).
- **Sections push** over the list (CH-8609): the section slides in from the
  right as the list fades under it, and Back slides it off the same way; instant
  with reduced motion, and after an iOS back-swipe that already drew the pop.
  Each is a history entry, so Back, "‹ Settings" and the iOS edge swipe pop it
  (CH-1906); a section named in the URL (`?section=`) opens pushed. The heading
  is the bar's, for VoiceOver, and the large title is drawn in the page.
- **Rows.** A switch row is the whole row (tap anywhere toggles) and keeps the
  design system's switch (`role="switch"`, the tick, the busy state), drawn 51
  by 31. A picker row opens a bottom sheet of options and saves as one is
  picked. A slider row keeps the slider full width under its label and value. A
  destructive row (Delete account, Leave team) is a red label at the section's
  edge. An action or link row (Create invite, Report a problem, Privacy policy,
  Terms of service, Try again) has no value or chevron, so its label takes the
  green of a value that opens something. Row chevrons and the reorder handle are
  ink-500 (3:1 and more as icons; ink-400 was 2.8:1 on the phone page).
- **Notifications.** This device (push on this device, the weekly team email);
  Email and push (one row per kind, each showing "Email, push" and opening a
  sheet of Email and Push switches, then Quiet mode); for a player, CoachHelm
  updates (Rounds and reviews, Goals, Insights, each opening a sheet of In app,
  Push and Email, then Quiet mode). A kind spans several updates (Goals is
  four), so a switch in its sheet changes all of them in one write and is on
  only when every update in the kind has it on; a channel that is on for some
  shows "(some)" on the row and says how many in the sheet.
- **Team (coach).** The invite code is the screen's one green feature card (the
  kit's FeatureCard): "Invite players", the code as its title, the line on how
  players join, Share where the card's chip would be, and New code in its foot;
  then the coaching staff, Team details (Team name opens a sheet with the season
  and school; Team timezone is a picker), Team defaults (one picker, the tees) and
  Event reminders (a switch, and each time is a slider in a sheet).
- **CoachHelm (coach).** The power switches (the team switch is locked for an
  assistant coach, with the reason), then every other desktop control as rows: sensitivity,
  thresholds, alerts, evidence, windows and display.
- **Edit sheets.** Profile, Team details and Golf details are full-height sheets
  with Cancel, a title and Save; Save is off until something changes (and while
  it is invalid). Email, Password, Join a team, the reminder times and the typed
  Delete are shorter ones. Cancel, a swipe down, Esc and tapping outside all ask
  first when there are changes (CH-8509), and a swipe that is refused puts the
  sheet back.
- **Destructive choices** (Delete account, Leave team, New invite code, Turn off
  CoachHelm, Discard) are iOS action sheets: a card saying what will happen with
  the destructive choice in red, and Cancel in a card of its own. Each warns as
  it opens (D-70). Delete account then asks for "delete" typed in a follow-up
  sheet (CH-8510).
- **Haptics** (D-70): a selection tick on switches, pickers and each reorder
  step; success when a save lands; error when one fails; warning before a
  destructive action.

### Where the built screen differs from the mockups

The mockups are samples of the design, not an inventory: where the desktop has a
control they do not draw, it is built as a row in the same style.

- Real values stand where the mockups had placeholders: the role line reads
  "Head coach" or "Coach" (a head coach is known from the CoachHelm read) and
  the team's name, not the school; "HCP" is the player's handicap and is left
  out when there is none; the email, the invite code (eight characters, no
  hyphen), the reminder times ("1 day before", "1 hour before") and the Minimum
  rounds value ("5 rounds") are the saved ones.
- A coach has one Full name field, not First and Last: the coach's profile
  stores a single name.
- The identity row opens the Profile sheet, as drawn. The Account row opens an
  Account section (Profile, Email, Password, Delete account), because the mockup
  gives Email, Password and Delete no other home; the Profile sheet's Email row
  opens Change email over it.
- Notifications combine what the mockup shows for a coach and for a player: the
  coach gets This device and Email and push (five kinds), the player gets those
  and CoachHelm updates. The weekly team email sits under This device, as drawn.
- The quiet-mode footnote says what the router does: quiet mode pauses these
  updates, and round reviews and goals your coach assigns are always delivered.
  The mockup's "keeps CoachHelm to in app only" is not what happens (quiet mode
  blocks in app as well).
- Added beyond the mockups so nothing on the desktop is lost: Final reminder,
  the season and school fields, the power switches, sensitivity, confidence,
  windows and display in CoachHelm, and the golf details rows.
- Added 2026-12-23: Mute push, Mute email and Reset for every CoachHelm update at
  once, and Copy code and Copy link beside Share, so the phone can do what the
  desktop can.

## Accessibility

The rail is a navigation with the open section marked current; every switch has
a name; save status is announced politely and errors as alerts; the notification
grids are tables; dialogs are the native `<dialog>`; fields are labelled and
their help or error is read with them; a section that crashes is named.

## Data assumptions

Only data the app has. Not shown because Clubhouse does not honour them yet
(PROGRESS.md data gaps): theme, display density, date format, score display and
distance units; the comparison weights stay hidden as in the current app.

## Existing backend capabilities used

Supabase Auth (`updateUser`, `signInWithPassword`), `getNotificationPreferences`
and `updateNotificationPreferences`, `setCategoryChannel`, `setAllChannels`,
`setQuietMode`, `saveCoachingPhilosophy`, `regenerateJoinCode`,
`createTeamJoinRequest`, `cancelJoinRequest`, `getPlayerJoinRequests`,
`getTeamCoachHelmAccess`, `getOrCreateTeamCoachHelmSettings`,
`updateTeamCoachHelmSettings`, direct RLS-scoped table writes, and `DELETE
/api/account/delete`. WIRING.md maps each.

## HELD requirements

### New features

None.

### New data/schema

None.

### Owner decisions

D-18 (one page with a rail; both notification stores stay; only preferences
Clubhouse honours; Coaching intelligence is the CoachHelm section; the typed
delete, the confirm before a new code, blank organization fields can be
cleared), D-41 (Settings in the More sheet on the phone), D-64 (motion), D-70
(haptics). The phone design was approved by the owner on 2026-09-30
(`docs/clubhouse/phone/settings.md`). Open: review of the built desktop screen.

## Explicit non-goals

Theme and display formats, comparison weights, and any new server behaviour.

## Fresh-build confirmation

```text
[x] No old Fairway presentation is required
[x] No old Fairway component is nested in the new screen (clubhouse:check refuses the imports)
[x] Shared reuse is non-UI/headless infrastructure only (the server actions, the push hook, the appearance preference)
```
