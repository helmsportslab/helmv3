# P003 — Roster: design handoff

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

RosterPeek uses zero-duration transitions when motion is disabled.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current implementation audit — 2026-10-06

Check profile push/pop, note blur save, approve/decline feedback and roster
refresh without losing scroll.

The approved boards and phone specification remain the design authority.
[all-page audit](../../ALL_PAGE_AUDIT.md#p003-roster) records current
implementation owners; source token durations do not certify smoothness,
visual fidelity or device behavior.
<!-- clubhouse:release-audit:end -->

## Package

```text
Source:   the owner's Claude Design bundles, in design/handoff/ (VERSIONS.md)
Version:  v2 (2026-09-29): Coach - Roster.html, Coach - Roster - Mobile.html
          v1: Roster.html, roster.jsx, roster.css, roster-data.js, screenshots roster-01..05;
          mobile/Roster Mobile.html, m-roster.jsx (the approved phone spec)
Date:     2026-09-29
Status:   approved (the phone design is the approval, D-22; Q-30 to Q-39 answered as D-50 to D-59)
```

## Design objective

A calm team board on the depth vocabulary: each player is a row with the
numbers a coach reads first, the reasons to look at someone sit above the list,
and a single lit panel holds the one player being read. Nothing is decorative.

## Problems being solved

Rosters kept in a spreadsheet and a group chat: no one sees at a glance who has
gone quiet or slipped, join requests wait in an inbox, and a coach's private
notes live on paper.

## User goal

Open the team, see who needs attention, act on it, and let new players in,
without leaving one screen.

## Visual hierarchy

Header (team, season, count, team average), join requests, Needs a look, toolbar
(search, status, sort), the players, the open player. On the phone: the
list with a join requests banner, then a pushed profile, with join requests and
actions as sheets.

## Components

### Reused Clubhouse primitives

`Avatar`, `Button`, `IconButton`, `Icon`, `FormLine`, `Menu`, `Modal` (a bottom
sheet on the phone), `PillGroup`, `Segmented`, `SearchField`, `EmptyState`
(section and page, D-71), `InlineNotice`, `SectionBoundary`, `Skeleton`,
`Toast`, `PhoneBar`, `PhoneIconAction`, `PhoneScreen`, `PhoneTop`, `useAction`,
`useChPhone`, `useChReducedMotion`.

### New Clubhouse components

`Roster` (the container), `RosterList` (the table), `RosterPeek` and
`CoachNote` (the desktop panel and the note), `RosterRequests` and
`useJoinRequests` (the join requests, shared with the phone), `InviteModal`,
`RosterPhone`, `RosterPhoneRow`, `RequestsBanner`, `RequestsSheet` and
`PlayerActions` (the phone list, banner and sheets), `RosterProfile` (the
phone's pushed profile), `RosterSkeleton`, `RosterNoTeam` (a coach's or a player's),
`useCopyText`. For a player: `TeamRoster` and `TeamRosterPhone` (the read-only
screen) with `team.ts` (its sort and its "You" line).

Since 2026-11-11 the phone pieces are the classes-roster-home redesign's
(approved 31 Oct; `design/refresh/classes-roster-home`), its flag removed:
`RosterPhoneCrh` (with `RequestsRow`, `RequestsSheetCrh`, `PlayerActionsCrh`),
`RosterProfileCrh` and, for a player, `TeamRosterPhoneCrh`; the older phone
files are gone. Desktop added `RosterTeamCard`, `RosterLeaders` (each card names
its window, 2026-11-15), `RosterLimit` (the roster limit, F-05) and
`InviteByEmail` (Or email them).

### Modified Clubhouse components

`FormLine` gained a bare option (no mean line, no fill) for the phone row's
small spark.

## Actions affected

The list is `config/clubhouse/pages/P003-roster.json` `actions`, and the graph
is WIRING.md.

## Contract categories affected

All 25 (CONTRACT.md).

## Motion intent

The player panel slides in 16px and fades in 260ms, and switching players
cross-fades (CH-3601). On desktop the players are one table on the Ledger (#2955
retired the Team view's raised face tiles): a row presses from its name, the
cell taking the Ledger tint on hover and a deeper one on press, never a scale
or a lift, and the open player's row keeps its tint (CH-3602). The chosen sort
and status pill are green with ivory ink. Nothing counts up and nothing staggers except
the shell's first-paint reveal. On the phone the profile is pushed with the
shell's slide (CH-1610). All from the v2 tokens (D-64).

## Haptic intent

v2 grammar (D-70): selection for opening a player, changing a filter or
sort; success when a removal, an approval, a note, an export or a copy lands;
warning as Remove player is pressed; error on failure. Every other tap is
silent.

## Desktop

One layout, a table (#2955 retired the Team view cards), with the player panel
beside it on a wide canvas. Below a 1080px container the panel follows the table
instead of sitting beside it, and below 640px the padding tightens (container queries in
`roster.css`). Esc closes the panel, except while typing a note.

## Phone

Approved spec `docs/clubhouse/phone/roster.md`: a top bar with the back link to
More and an Invite players action, a join requests banner that opens a sheet
(with Approve all and the team code), Avg, SG and Name sorts, active players
then Inactive, and a pushed profile with Message, Plan 1:1, figures, trend,
recent rounds, About and the coach's note. Its ⋯ opens View stats and Remove
from team. The phone is a different structure, never the desktop shrunk
(RosterPhoneCrh below 820px).

Its look is the Coach Home "Mobile clubhouse pass" board (owner, 2026-10-08:
round 3, "fewer containers, one feature card"): the page opens on the engraved
double rule with the team and count as the tracked eyebrow and Roster in the
bold condensed sans; join requests are the one green feature card; the players
are rows on seams on the parchment, Inactive a section under the double rule.
The profile puts its figures between two hairlines and each part flush under
the double rule; the sheets list requests and actions on seams. No white
cards, no serif.

## The player's view

Owner, 2026-10-01: "the same thing as coach except they can't click". The same
header, search, sort control, table and phone rows, drawn from the same
stylesheet, with nothing to press. What differs, and why:

- A teammate shows name, class year and handicap: what Fairway's player roster
  showed, and no scores, because a player is set against the Tour and never
  against teammates (the Home contract, 20803). The coach's figures, form line,
  "Needs a look", hometown, high school and notes are not drawn or loaded.
- The header reads "Roster" and the count; there is no Invite, Export, join
  requests card or player panel, and the phone top bar has the back link and no
  action. Only active members are listed, so the Active and Inactive pills are
  gone; the sort is Name, Class or Handicap.
- A row is a table row or a plain row, never a button or a link (it takes no
  focus and no press; `ch-rs-who--static` keeps the default pointer and the
  team list draws no hover tint). The player's own row reads "You".
- States: a failed read is "The roster didn't load." with Try again (CH-3210),
  never an empty team; an empty team and no team are CH-3307 and CH-3308.

## Accessibility

A row's name is a button that names the player (a player's teammates are plain text, CH-3807), the table has real roles, the
status is a word, Esc closes the panel, the note counter is
polite, and the phone row reads name, class, note, average and handicap as one
button. Axe runs at 1280 and 390 (`clubhouse:a11y`).

## Data assumptions

Only data the app has. Not shown because no source exists: captain, major,
birthday, home course, an about line and availability (injured or away; the
migration is written and held). Invite by email has no action, so it is not
offered (D-54). The duplicate-player warning Fairway shows has not been rebuilt
(open, VERIFY.md).

Which rounds the roster counts (owner, 2026-09-30, Q-123). A round posted as a
total only (18 holes, no nines, no holes) counts in a player's rounds, average,
trend and form, and so in "Needs a look"; it has no strokes gained to count.

## Existing backend capabilities used

`getTeamJoinRequests`, `acceptJoinRequest` and `rejectJoinRequest` in
`src/app/golf/actions/teams.ts`, `removePlayerFromTeam` in `roster.ts`,
`setIntent` in `v3/intent.ts`, and the server loader `loadRoster` (the team,
members, this coach's notes, the season's rounds, focus areas and goals). A
player's view has its own loader, `loadPlayerRoster` (the team's name and
season and the active members' name, graduation year and handicap).
WIRING.md maps each.

## HELD requirements

### New features

None.

### New data/schema

Availability on `golf_team_members` (available, injured, away, with a note):
written, held, not applied (`docs/clubhouse/held/data/roster-availability.md`).
Until it is released the Active and Inactive pill is read-only and Inactive
means the member has lost team access.

### Owner decisions

Q-130 (2026-10-01: the player's roster, read-only), Q-1 (a separate availability field), D-50 to D-59 (the phone), D-56 (what stays
desktop only), D-58 (Inactive), D-66 (navigation), D-70 (haptics), D-71 (page
empty state).

## CoachHelm block and strokes-by-leg line (2026-10-21, spec D build B)

Design package: none (spec D, the roster detail bridge; Q3 in the spec: no
Email or Call in the roster menu). Existing classes and tokens only, no new
colour and no new motion.

- **Panel (desktop):** after Development, before Availability, a section
  headed "CoachHelm" / "What it reads in Jonah’s rounds". The figure line, on
  `.ch-rs-peek__dev`: "**3** costing strokes · **1** working", then "View
  insights →" to the coach's Deep dive of the player. With no current read:
  "No reads yet" and the link. Off for the coach: not drawn. Not loaded:
  "— costing strokes · — working" (CH-3212) and "Didn’t load. Refresh to try
  again." The counts are `countReads`, as the Board and the coach's Game
  profile count them.
- **Strokes by leg:** one caption under the figures: the leg that loses the
  most ("Loses most putting, −1.1 a round") or, with none losing, "Gains in
  every leg; most on approach, +0.4" ("Gains most on approach, +0.4" when a leg
  has too few rounds to say every). Leg words: off the tee, on approach, around
  the green, putting. Only with a season's strokes gained; nothing when every
  leg is empty. The figure takes the loss ink (`--ch-chart-loss`, 6.0, dark
  7.9) or the gain ink (`--ch-chart-gain`, 7.9, dark 7.2); under par is the gain
  too (MOTION-AND-VISUAL 4.7).
- **Development:** the focus area and goal counts are a link to the player's
  Development tab (`stats?player=<id>&tab=dev`).
- **Phone profile:** a `ch-rsm-panel` after Recent rounds with the same counts
  on the panel's seam and View insights as its 44px `.ch-rsm-panel__link`; the
  legs caption sits under `ch-rsm-figs`.
- **Old links:** `/roster/[id]` is unchanged: a coach goes to the player's
  Stats, a player to the roster (30806). Spec D proposed `roster?player=<id>`,
  but desktop ignores that param (30102), so desktop coaches would have lost
  the player's page.
- Contrast: `.ch-num` ink-900 16.5; ink-700 11.2; the link green-700 9.9.

## Explicit non-goals

Invite by email, an availability writer, captain and major, birthdays (minors'
data, never collected, D-51), pull to refresh, and Export, search, filters and
the layout toggle on the phone (D-56).

## Fresh-build confirmation

```text
[x] No old Fairway presentation is required
[x] No old Fairway component is nested in the new screen (clubhouse:check refuses the imports)
[x] Shared reuse is non-UI/headless infrastructure only (the server actions and the join-request loader)
```
