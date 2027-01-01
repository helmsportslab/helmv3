# P013 — CoachHelm: design handoff

## Retired on 11 Nov 2026 (owner)

The v2 boards this file describes are not the page any more: the coach's
signal-list board and the player's focus board are retired. The coach's Team
page is the drawn golf hole (`design/refresh/coachhelm-team/`), a coach's page
for one player is the player file and a player's Board is Your week
(`design/refresh/coachhelm-lenses/`), and the chat is direction A
(`docs/clubhouse/coachhelm-chat-v3/LOOK.md`). Do not build or restyle from the
board drawings below. The list of current pages is in `src/clubhouse/AGENTS.md`.

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

Streaming follow-scroll is scheduled once per browser frame and canceled
when superseded. It rechecks reader position and scrolls instantly. Sending
uses instant scrolling with reduced motion and smooth scrolling otherwise.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current implementation audit — 2026-10-06

Profile render and scroll work during streaming; check drawer focus, player
context and proposal feedback.

The approved boards and phone specification remain the design authority.
[all-page audit](../../ALL_PAGE_AUDIT.md#p013-coachhelm) records current
implementation owners; source token durations do not certify smoothness,
visual fidelity or device behavior.
<!-- clubhouse:release-audit:end -->

## Package

```text
Source:   the owner's Claude Design bundle, in design/handoff/ (VERSIONS.md)
Version:  v2 (received 2026-09-29): Coach - CoachHelm.html, Player -
          CoachHelm.html, Coach and Player - CoachHelm - Mobile.html, helm3.jsx,
          helm3.css, coachhelm2.css
Date:     2026-09-29
Status:   approved (the owner's v2 boards are the spec, D-22;
          docs/clubhouse/phone/coachhelm.md maps each piece to its data and
          names every gap)
```

## Design objective

One calm page that turns CoachHelm's read of the rounds into one thing to act
on, drawn once for both roles: the same focus card, with the player reading it
and the coach choosing whose to read, assigning it or dismissing it. The
evidence is shown, not asserted: a gauge or two bars, the sample and window it
rests on, and a word for how strong the read is.

## Problems being solved

Insights that live in a feed nobody opens; a coach who cannot tell which player
needs a conversation this week; a player who is told to fix something with no
way to see why.

## User goal

Player: one clear thing to work on, and a way to see the reasoning. Coach: who
to look at first, and a one-tap way to prescribe or set aside the top signal.

## Visual hierarchy

Header (role chip, "CoachHelm", one line), then the boards. The player's is,
when a coach proposed a focus area to them, one "Proposed for you" card (each
focus area with Accept and Decline), then the focus card beside a column of
"Also worth knowing" and "Working". The coach's is the program pulse across the
top, then By player beside the chosen player's focus card with Assign as focus
and Dismiss under it. The frame is a container named `chhl` (at most 1180px):
the two columns collapse to one below 900px of canvas, and below 640px the
header is smaller, the pulse is a single column and the coach's players become a
row of pills that scrolls sideways. On the phone (820px and below) the title
also moves to the top bar.

## Components

### Reused Clubhouse primitives

`Avatar`, `Button`, `Icon`, `EmptyState` (page and compact, D-71),
`InlineNotice`, `SectionBoundary`, `Skeleton`, `Segmented`, `PhoneTop`,
`PhoneScreen`, `PhoneBar`, `usePhoneStackHistory`, `useChPhone`, `useAction` and
`useToast`.

### New Clubhouse components

`PlayerBoard` and `CoachBoard` (the containers: the page's state and the three
writes), `Proposals` (the player's Accept and Decline for a proposed focus area,
with its own `ProposalRow`; not Stats' `ProposalAnswer`, whose toast numbers and
style are Stats'), the cards in `parts.tsx` (`FocusCard`, `Evidence` with its
`Gauge` and bars, `ReadMeter`, `PriPill`, `InsightRow`, `PulseList`, `Head`),
`CoachHelmSkeleton` (one shape per role) and `CoachHelmRouteSkeleton`, and
`LIVE_COACHHELM_WRITES` and `LIVE_PLAYER_WRITES` in `writes.ts` (the one place
the server actions are named). The loaders are `data/coachhelm.ts`, with
`coachhelm-shape.ts` (types, partition, ordering, the pulse rows) and
`coachhelm-map.ts` (generator output to what is drawn). The player's views add
`views/Frame`, `PlayerHelmTabs`, `Standing` (with `HowYouPlay`), `DeepDive`,
`KeepReading` and `Skeletons`, their loaders (`coachhelm-profile.ts`,
`coachhelm-standing.ts`, `coachhelm-dive.ts`) with their pure steps
(`*-shape.ts`) and `coachhelm-views-shape.ts`, and three page stylesheets
(`coachhelm-profile.css` `.ch-hg-`, `coachhelm-standing.css` `.ch-hs-`,
`coachhelm-dive.css` `.ch-hd-`) over the views' shared `coachhelm-views.css`
(`.ch-hv-`).

### Modified Clubhouse components

None for this page beyond the foundation's v2 changes (motion, haptics, page
empty state).

## Actions affected

The four in `config/clubhouse/pages/P013-coachhelm.json` `actions`: Assign as
focus, Dismiss, Undo and Try again. The graph is WIRING.md.

## Contract categories affected

All 25 (CONTRACT.md), seven of them N/A with a reason.

## Motion intent

Its own: the Assigned chip, the dismissed notice and a proposal's Started or
Declined chip rise in (base), and hovering an insight row or a player tints it
(quick); with reduced motion or Animations off the rise is skipped and the chip
and notice appear at once (CH-13601, CH-13602). Everything else (presses, the
skeleton fade, toasts) is the shell's (D-64). The Deep dive's pushed phone
screen slides in over the page in the shell's base duration and fades with
reduced motion (CH-13980). Nothing counts up.

## Haptic intent

v2 grammar (D-70): selection for choosing a player or an insight; the light
press on Assign as focus, with success when it lands and error when it does not;
the warning before Dismiss; Accept carries the light press, and is the primary
button for a lone proposal and secondary when there are more (one primary per
screen, P013 D10), and Decline is silent, each with success or error from
`useAction` (CH-13704); choosing a view in the sub-navigation, a read in the
Deep dive's list and a round or a plan link under it are selections
(CH-13780); other taps are silent.

## Desktop

Two columns above 900px (`1.65fr / 1fr` for the player's focus beside its lists;
a 290px players column beside the focus for a coach), one below. The focus card,
evidence and drill are the same component for both roles.

## Phone

Approved spec `docs/clubhouse/phone/coachhelm.md`: CoachHelm is a phone tab for
both roles. The top bar is the shell's "CoachHelm" and the page keeps its own
header; the coach's players are a row of pills (the "By player" heading stays
for screen readers); Assign as focus and Dismiss share a row; on the player's
page, choosing a row brings the focus into view, and each proposed focus area is
a row with its two 44px buttons underneath, side by side.

**The Mobile clubhouse pass (owner, 2026-10-08: "phone too cardy, too vibe
coded"; the Coach Home board's round 3, "fewer containers, one feature card").**
The page opens on the Ledger's intro under the engraved double rule: the role as
the tracked brown eyebrow, "CoachHelm" in the 600 sans (no regular-weight
title), the live line. The program pulse, Proposed for you, Also worth knowing
and Working are sections flush on the parchment, each heading under the double
rule and their rows between soft seams; the pulse's glyphs are flat tinted keys.
The one green card is the focus's claim (its category, its stance, the claim and
its first sentence); its evidence, the week's drill and Why we think this follow
flush beneath it, set off by rules, never a card inside a card. The player chips
and the view chips are drawn with a hairline (the chosen one green), not as
lifted plates. A view that is empty as a whole (Standing's and the Deep dive's
first run) is the page's empty state, centred on the parchment like the Board's;
an empty part of a view stays a line. Ask has its own look since 2026-12-23
(Daylight, RD-010; `changes/2026-12-23-ask-daylight.md`): a first screen of
mark,
greeting, the box and a board of cards, each figure a question (since
2027-01-01,
`changes/2027-01-01-ask-more-detail.md`), more questions on tapping the box,
and, while it works, one status line: a green dot that pings and the current step's words with a darker ink passing
across them (no step list until the turn is over).
Streamed text settles in, each new paragraph or list fading in on the base beat
while the answer streams, and a finished or reloaded answer draws still
(visual pass, 2026-10-28). Kept as material: the view switch, the chips, the
bars and the gauge, the pills, the buttons, the thread, the composer and the
notices.

## Owner rules (2026-10-01)

No new surface: every state below reuses `InlineNotice` (through
`RefreshNotice`, so a retry says "Trying again" and ignores a second tap),
the page's `ch-hl-note` line and `Skeleton`.

- A failed read draws its own notice where the content would be, never the
  empty or zero copy. The coach's focus status that could not be checked
  replaces the Assign button with a notice in the action row (Dismiss stays);
  a read beside the cards that failed is one notice above the board
  (CH-13208); the pulse's partial failure sits under its rows (CH-13206).
- The pulse card holds its place: the slot under "Program pulse" keeps the
  height of three rows (about 197px: 65px a row, two columns on desktop), so
  the skeleton, the rows and a notice share it and nothing below moves when
  the pulse lands (CH-13405). Cost: a short pulse leaves room under it, and
  the phone's single column past three rows grows the card. Moving the pulse
  under the top card is the other way to end the shift; it changes the board's
  order and is the owner's call.
- A pick that the data took away (a refresh) is said in one status line above
  the card, in the card's own register: "Priya is no longer on the board, so
  this is Jonah's card." (CH-13908, CH-13909, CH-13910).
- A pick comes back with the page (CH-13911, CH-13924): the player on the
  coach's board, the read on the player's board and on the Deep dive (the
  phone's pushed screen opens again), the Ask panel, the chats search and the
  unsent message. It is kept for the tab, not put in the address, so the
  address stays the page's own; a player or read a link names opens first.

## The player's views (Standing, Deep dive)

Owner, 2026-10-01: "coachhelm for player you can build but be detailed." Two
views of the player's own data beside the board, each at `?view=`, each read for
the signed-in player alone and only once CoachHelm is on for them. Development
stays Stats' Development tab, linked from the sub-navigation. Sources: the
Fairway pages' own reads (the genome, the standing rows and the counterfactual,
the Board's feed with the category reads and goals), re-drawn; no number is
computed here that the Fairway page does not compute.

**Sub-navigation.** Board, Standing and Deep dive are one
radiogroup of views of this page (the coach's Board and Ask strip is its
pattern), below the header on desktop and a row of chips above it on the phone
(the current one pressed and brought into view); Development is a link after
them, not a radio, drawn only while Stats is rebuilt. A choice is a route
change, so each view has a real address that reloads and shares. With CoachHelm
off no view is drawn and no strip is: every view answers with the board's own
"CoachHelm is off" page.

**Look.** One page grammar, in the Clubhouse tokens (`--ch-*`) and the darker
ivory page: each view opens on a deep-green feature card (the persona, where
they stand, what CoachHelm has found) with its figures in mint and champagne.
On desktop the rest sits on the Ledger's canvas under engraved rules; on the
phone (the Mobile clubhouse pass, 2026-10-08) the opener is the view's one green
card and every section after it is flush on the parchment under the double
rule, its rows between soft seams.
Numbers are never plain ink where they say something: green for ahead or
working, amber for behind or worth watching (red is for errors only and under
par is the gain, MOTION-AND-VISUAL 4.7), tertiary ink only for a number that is
neutral. Hierarchy is one big figure per card, then its words, then the proof.

**How you play (once the Game profile).** The Game profile folded into
Standing as its last section (chs-37, 2026-10-22), so the player has Board,
Standing and Deep dive; `?view=profile` still works and opens Standing at this
section, once, with no redirect. It keeps only what Standing does not draw:
the persona's sentence on the shape of the game, the window it reads, and the
measures Standing has no row for. Scrambling, par 3s and pressure are
Standing's own rows, and the Game profile's "What CoachHelm sees" board was the
Board's reads again (the ladder's Because opens the same reads), so neither is
repeated. Its read is its own: a failed one says so in the section and the rest
of Standing stands. Each measure sits on its own scale (a
gap from "no difference" filled in the stance's colour, a share filled from the
left): the value, what it means in plain words, the confidence word (Solid,
Early, Thin, from `lib/coachhelm/confidence-label.ts`) and "How it is
measured"; how many rounds the genome was computed over is said once, in the
card's header. There is no radar and no 0 to 100 score: the genome
stores a normalised score for a chart, which is a figure with no unit that a
player cannot check, so the page shows the value on the dimension's real scale
instead. A value at the bound of its scale says it is a bound, not a
measurement. A measure with too few rounds is locked, says what it needs, and is
never estimated. A dimension has no sample size of its own in the genome, so
none is shown (see WIRING.md).

**Standing.** Every tracked stat against the Tour and against the team on the
stat's own scale: the player's mark, the Tour's tick and the team's tick, the
three figures with their keys, the rank in words and what closing the gap is
worth in strokes a round (the shared counterfactual from their scoring average).
The Tour is the only benchmark (Q-88), the LPGA's for a women's team; strokes
gained is named against the Tour too, as Stats says "vs Tour". The hero leads
with the most to gain ("Strokes gained: total is worth about 2.1 strokes a
round") and gives one count, against the Tour's denominator (P013 D4). A
comparison that cannot be made says why in the row and is drawn as a dash (a
team under five measured teammates, a Tour value that is not comparable): never
a zero. Ranks are never averages, and percent wording starts at 20 teammates.
The top card counts how many comparisons they are ahead on and the three biggest
projections, which overlap and are not added. Under five rounds it is an early
read, with no projection.

**Deep dive.** Every insight the Board draws (the same feed, ranking, visibility
and mapper, so one insight reads the same on both pages), in full. It opens on
one sentence ("CoachHelm has 5 reads on your game, 2 of them in your plan.";
no count tiles) and the read ledger: one flush list grouped by area in the
order a hole is played (Off the tee, Approach, Around the green, Putting,
Course and scoring), each read in CoachHelm's own order within its area, each
row with its stance word and its firmness word (the claim ladder's word for a
coach with the support pass on, else the confidence word; an out-of-date read's
stance word says "Out of date", and its firmness word keeps the tertiary ink). A
read the recheck cleared stays in its area as a line ("Cleared Oct
12" and its numbers); the newest three show, then "N more cleared". Desktop is
the ledger beside the read; the phone is the ledger, and a read is a pushed
screen. A read opens with **the Read**, four lines under its title
(`data/coachhelm-read-shape.ts`), built only from fields the row carries:

- **What**: the metric, the player's value and its sample ("18 of 31 putts"
  only when the stored rate times its sample is that whole number, else the
  Board's sample), the comparison by name (never a bare number), strokes a
  round only from the cascade's figure (which names what the gap is closed to)
  or a real `sg_baseline` or `peer_delta` estimate (nothing for a zero or a
  rough estimate, never "0.0 strokes"), and the confidence word.
- **Why**: a cause seen in the shots, marked "Measured in your shots", with the
  drivers' counts; otherwise "The rounds don’t show why yet."
  A player never sees an inferred cause (owner default for supercharge open
  question 3, "hide"): no cause sentence and no "Likely, not measured" marker,
  here or in "Why CoachHelm thinks so". A coach's rendering keeps "Likely, not
  measured" and the cause (the role is the viewer the card is mapped for).
- **Next**: the attached drill with its length, or the row's own action; the
  generators' placeholder ("Target ... in the next practice block") is "No drill
  assigned."
- **When**: "Through" the newest round listed under the read (else the window's
  end, else its as-of day, else a dash), and "Out of date: a round played ..."
  when a newer round is not in it (CH-13903).

The coach's rendering (through `speak`) has the same numbers; only the cause
differs by role. Then the read's evidence: what was measured (the number in the
colour of what it means, the metric, the dates, then the Board's own evidence
with its sample and confidence word); how it has moved (since it was first seen,
the outcome after it was worked on, the category's trend in words, and a line of
the scores in the rounds listed); the rounds behind it (the newest eight of the
total it names, each a link to its review once that screen is rebuilt); why
CoachHelm thinks so (the drivers with their counts, why the confidence is what
it is unless it is the engine's own bookkeeping, then the full write-up, its
first sentence included); where it happened, only when the stored evidence
carries a counted path with example holes (up to five, each with its round's day
and course, the hole and the path in shot-type words; a hole on a round the
player no longer has is left out, and with none the section is not drawn); and
where it goes (the focus area or goal made from it, or one on the same stat,
linking to Development). Strength against needs work follows the Board's
doctrine. There is no coach control and no write: nothing to assign, dismiss or
accept.

**Honesty rules (all three).** A read that failed is its own notice with Try
again and is never drawn as nothing: the Deep dive's rounds, plans and category
trends each fail on their own, in place, without taking the insights down (two
or more are said once under the read's head with one Try again, CH-1209, each
part keeping its title where it would be; Standing's two side reads the same),
and the summary leaves its plan clause out rather than saying a zero while
plans did not load. First
run, early read and failed read are three different pages. A read from before
the newest round says so (CH-13903). No sentence says strokes are being lost: a
gain is "worth about 0.9 strokes a round" to the team's average, or to the Tour
(the LPGA Tour for a women's team) when the cascade had no team average to
anchor on, and says which, once, on the Read's What line. A movement is in
the stat's own unit (points for a share), never a percent of a percentage.

**States.** Skeleton at the page's final height (a view's own, drawn by the
page's one Suspense on a hard load, because `coachhelm/loading.tsx` cannot read
`?view=`), first run, early or partial read, failed read, off, and the data
states above. **Switching view** (Board, Ask, Standing, Deep dive)
draws no skeleton: the strip moves on the tap, the view on screen stays, dimmed
and not tappable, and is replaced once by the next one. A coach with players and
no signal yet sees the pulse and, under it, the players' section with its empty
line and View roster, not an empty page under the pulse (CH-13306). Ask sits on
the Ledger's canvas; a conversation that is not available is the page's empty
state, and a program or a conversation that did not load stands where the
welcome would be (states audit, 2026-10-08).

**Phone (DRAFT).** The owner's phone boards
(`docs/clubhouse/phone/coachhelm.md`) cover the board only; these layouts are
built on the phone grammar (the shell's top bar, the chips, the Ledger's flush
sections with one feature card, a pushed screen with a back link, 44px targets)
and are to be replaced if the owner draws them. A read's pushed screen opens on
its own feature card (category, stance, claim), its parts flush under the double
rule. The Deep dive's pushed screen slides in over the page (the page under it
inert), is a history entry so the iOS back swipe pops it, and fades with reduced
motion. `?insight=<id>` opens on a read, checked against the player's own list.

## A coach's views of one player (spec A, 2026-10-21)

The player's two views, read by their coach, at
`/golf/dashboard/coachhelm?view=deep-dive|standing&player=<golf_players.id>`
(`view=profile&player=` opens Standing at How Jonah plays). Spec:
`coach-parity/spec-A-coach-player-pages.md` (decided; the file is not in the
repository, so this section is the record of it). It supersedes the non-goal
below that a coach reads a player only through the Board and Ask.

- Address and entry. The Deep dive is the landing view. In: the Board's
  selected-player card ("All of Jonah’s reads", a ghost button with an arrow
  after Dismiss), the names in "… have no insights yet." (to Standing),
  Roster's View insights (to the Deep dive; the row menu, and since spec D the
  player panel's and phone profile's CoachHelm block) and Stats' Game detail
  "CoachHelm sees… Deep dive →" line per section (spec D; `&insight=<id>` when
  the section has exactly one read). And Ask: an answer that names a
  player's reads lists them under it, each opening that player's Deep dive on
  the read (chs-39; only for a player on the coach's team, otherwise no link).
  No player named is the board. A player's
  own Game detail line opens their own Deep dive the same way.
- Header. The page's own `.ch-hl-h`: "CoachHelm" as the eyebrow (a link back
  to the board open on the player on desktop), the player's name as the h1
  ("Player" with none on file) and one line, the class and the newest round in
  tabular figures ("Junior · Last round Oct 5, 16 days ago"; "No rounds posted
  yet"). The top bar's breadcrumb reads CoachHelm › Jonah Okafor. On the phone
  the bar carries the name, with Back to the board open on the player.
- Strip. Deep dive · Standing (desktop radiogroup, phone chips), each
  address carrying the player; no Board and no Development.
- Voice. The same views, by first name where the player's say "you"
  (`voice` on HowYouPlay, Standing, DeepDive, Frame, Skeletons, KeepReading and
  the shapers). The player's own copy is unchanged byte for byte; where one
  string cannot serve both, the shaper keeps the player's and takes a coach's
  beside it (a deviation from "write shape strings neutral", so the player's
  page does not change). Numbers are the same for both roles. A coach sees an
  inferred cause marked "Likely, not measured"; a player sees "Not traced
  yet".
- Deep dive. One action row under each read's four lines, the board's own
  (`FocusActions` in `parts.tsx`, shared so the two cannot drift): Assign as
  focus (primary), Dismiss (ghost), then "Message Jonah", a quiet text link.
  Rounds link to the coach's round review, plan rows to Stats' Development
  for the player. The read kept for the tab is kept per player.
- Standing. A stat with an open read on its metric gets "Open the read →" to
  the Deep dive on that read, in the row and in Most to gain; nothing else.
  New round is not drawn.
- How Jonah plays. Standing's last section, as the player's; Keep reading is
  "Also for Jonah", to the Deep dive. (The Game profile's "CoachHelm sees"
  line went with it: the Deep dive is one tap away in the strip.)
- States. Not on the team, not an id or removed: one page for every id
  (CH-13311, UserX, Back to the board). The check failed: CH-13209. CoachHelm
  off for the coach: the board's CH-13305. Off for the player's team: CH-13313
  by name, with Open CoachHelm settings. Loading: the two skeletons (CH-13470,
  CH-13480) with the header's shape, labelled with the name once the
  page knows it.
- Visual. No new surface, token or colour; `.ch-*` only. No motion added: the
  view switch's dim, the shell's crossfade and the phone's pushed read are the
  existing ones.

## Accessibility

The page is a main landmark labelled by its title and each section is a labelled
region; a gauge's track is hidden and its legend says every number in words; an
insight or player row is one button named in words (a player button is a
toggle); Why we think this is a disclosure that names what it controls and opens
closed; the focus is a polite live region; priority is a word and never colour
alone; failed-read and crash notices are alerts.

## Data assumptions

Only data the app has. Nothing is generated or computed on this page beyond a
gauge's display scale (a ceiling a step above the largest value). Not drawn
because there is no source or no action behind it: Share with the player
(players already see their own insights and no action shares one), "It comes
back only if Jonah's pattern changes" (nothing records that rule for a dismissed
insight; the notice says what is true), and the board's static fixtures (five
players, eight signals, four pulse rows). The pulse's rows end in whatever names
the pulse wrote. A high-priority finding is amber, not red (D-42).

## Existing backend capabilities used

`getInsightsForPlayer` and `getTopInsightsForPlayers` (the delivery actions,
reads), `getCoachProgramPulse`, `isCoachHelmEnabledForPlayer` and
`isCoachHelmEnabledForCoach` (the gate), and `createFocusAreaFromInsightV2`,
`dismissInsight` and `reactivateInsight` (writes). WIRING.md maps each.

## HELD requirements

### New features

None built as held.

### New data/schema

None. A nudge to the player when a signal is assigned (a push or a message)
would need an action that does not exist; it is not built.

### Owner decisions

D-22 (phone), D-42 (red), D-64 (motion), D-66 (navigation), D-70 (haptics), D-71
(page empty state). Open: Q-76 (the Fairway drills reached by `?view=`: the Game
profile, Standing and Deep dive are built for the player, and Development is
Stats' tab; the owner's draft phone layouts for them are still to come) and Q-77
(Accept and Decline: built in Stats Development and on the player's board here).

## Explicit non-goals

~~A coach's version of the Game profile, Standing or Deep dive (a coach reads a
player through the Board and Ask)~~ (superseded 2026-10-21 by spec A: see "A
coach's views of one player" above); Fairway's Development view (it is Stats'
tab); the Fairway Deep dive's shot-analysis and what-if content and the Game
profile's fingerprint, composite and trend cards (not rebuilt: nothing here
estimates what the Fairway page computes from a model); the coach's Brief
(`/intelligence`); Share with the player; any control the board draws for a
screen that is not rebuilt; any write from a player view.

## Fresh-build confirmation

```text
[x] No old Fairway presentation is required
[x] No old Fairway component is nested in the new screen (clubhouse:check refuses the imports)
[x] Shared reuse is non-UI/headless infrastructure only (the delivery actions, the loaders' helpers, the
    generator's own view-model helpers `buildInsightUnit` and `deriveTone`,
    and the confidence words in `lib/coachhelm/confidence-label.ts`)
```
