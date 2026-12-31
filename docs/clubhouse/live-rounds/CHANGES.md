# 2026-10-25 — Live rounds (P-6): the live view and its lane

## 2026-10-25 — A new coach page lists everyone who is out, hole by hole

```text
Design package: build plan P-6 (handoff 4.34.6) with the 2026-10-25 changelog and recheck
                applied on top; no owner board (docs/clubhouse/phone/live.md is the draft)
PR/commit:      claude/clubhouse-live-rounds (slice 0, v0 poll)
Contract IDs:   CH-16600 to CH-16619, CH-16670 to CH-16677, CH-16685
                (docs/clubhouse/catalog/tournaments.md); later slices add the rest
Actions:        none (reads only)
Data impact:    reads golf_rounds, golf_holes and, when it exists, golf_round_live;
                no migration is applied. Shot tracking is not touched: how a shot or a
                score is entered or stored does not change.
Held items:     migrations 20261025050000 to 20261025050200 (slices 2, 3 and 5)
```

### Changed

- New page `/golf/dashboard/live` (coach): groups (On the course, Finished
  today, Not heard from), a filter that shows
  only the round types that have lanes, a sort kept on the device, a feed chip,
and on a wide screen a panel beside the
  list (a sheet below 1080 px and on the phone). The lane is the shared grammar
in `src/clubhouse/live/`.
- Until the live table exists it reads qualifier and tournament rounds the v0
  way, every 20 seconds, only while the
  page is visible, and an update never lands under the pointer.
- A lane that has gone quiet is told in words and grouped, never dimmed. A
  hole's time is the server's receive time.
- The qualifier board stops re-reading on every autosave (a repeat `updated_at`
  is ignored; at least five seconds apart).

### Why

- A coach on a qualifier day wants to see who is where without asking (plan
  section 1).

### Verification

- vitest in `src/clubhouse/live/__tests__`, `screens/live/__tests__`,
  `data/__tests__/live-rounds.test.ts`,
  `screens/qualifiers/__tests__/live-refresh-gate.test.ts` and
`__tests__/live-rounds-copy.test.ts`.
- Not done: before and after screenshots (no browser was run here) and the
  device pass. No VERIFY row is invented.

## 2026-10-25 — Sharing, the held migrations and the player's own card (slices 1 and 2)

```text
Design package: build plan P-6 sections 4.4, 4.6 and 8 with the 2026-10-25 changelog and recheck
PR/commit:      claude/clubhouse-live-rounds (slices 1 and 2)
Contract IDs:   CH-16680, CH-16681, CH-16683, CH-16660 to CH-16666, CH-16684
Actions:        setLiveShare, setNextLiveShare, setLivePrefs
Data impact:    three migrations written and held (golf_round_live and its prefs, the push policy, the sweep); the
                supabase/schemas mirror; no change to anything a player records
Held items:     docs/clubhouse/held/data/live-rounds.md, docs/clubhouse/held/data/live-rounds-realtime.md
```

### Changed

- The three held migrations, their rows in supabase/migrations/HELD.md, the
  declarative mirror and
  `supabase/tests/rls/golf_round_live.sql`.
- `OwnLiveCard` on Player Home; the Dock reads "Hole 12 · −2".
- The sharing controls (setup field, Exit sheet row and sheet, Settings group)
  and their three server actions.

### Why

- Practice rounds need a sharing control (OQ-72), and push needs the table; both
  wait for the owner to apply them.

### Verification

- `supabase/tests/rls/golf_round_live.sql` ran on a scratch Postgres 16 with a
  stub schema and a pgTAP stand-in (54 of
  54), not on a Supabase stack. The app tests are listed in the page manifest.

## 2026-10-25 — Surfaces on the other pages (slice 4)

```text
Design package: build plan P-6 (handoff 4.34.6) with the 2026-10-25 changelog and recheck applied; Live rounds has no page of its own (P016 is Tournaments)
PR/commit:      claude/clubhouse-live-rounds (slice 4)
Contract IDs:   CH-16620 to CH-16622, CH-16630, CH-16631, CH-16640, CH-16641, CH-16682
Actions:        none
Data impact:    see the P009, P006, P011 and P002 notes
Held items:     none
```

### Changed

- The live lanes now appear on the qualifier page and list, the calendar peek,
  inspector and week grid, Team rounds, the
  player's library and Player Home. `LiveNowCard` takes a `variant` (home, band,
qualifier) and a `scope`; `laneMatchesScope`
  takes a `day`.

## 2026-12-30 — Live in the new look, and its wrong numbers fixed

```text
Design package: screen refresh batch (docs/clubhouse/SCREEN-RECIPE.md)
PR/commit:      claude/screen-refresh-live (joined with the other screens)
Contract IDs:   CH-16607, CH-16608 (new); CH-16604, CH-16615, CH-16618, CH-16619
Actions:        none
Data impact:    two reads by id for a narrowed page's name; no writes
Held items:     none
```

### Changed

- The page uses the shared head, cards, loading, empty and failed states, and
  the large sheet head. The layout stays.
- The hole strip draws a whole foursome; past four it counts the rest, and
  VoiceOver reads every name.
- A nine saved with its own numbers, 10 to 18, shows them. A back nine started
  in
  the app today is saved as 1 to 9, and nothing saved says which nine it was, so
  it still reads as the front.
- A round open in a sheet keeps up while the list behind it holds still.
- A failed read for another link drops the last link's players and says so. One
  broadcast after a failed first read no longer stands in for the team.
- An all-day event narrows to its own day, and a longer one to today.
- Out and In compare the holes played, and say so while a nine is in play.
- A link that narrows the page is named, opens its player, and never reads as
  nobody out.
- Tournaments being played are listed.
- The feed's time is the last good read. A failed first read clears on the next
  good one.
- Bogey and double marks are square on every live surface.

## 2026-12-31: full check of Live (branch claude/full-check-live)

- "Finished today" holds only rounds that ended today by the team's clock. The
  live table's read had let last night's in.
- A stopped round is on no hole: not in its row's marks, its panel, or what
  VoiceOver says. The panel says "Stopped thru 6" (CH-16674).
- CH-16608 speaks of live rounds, not of the player ("No live round to show for
  Ana Diaz"), so it stays true when a practice round isn't shared.
- Choosing a sort slides the players to their new places (`useFlipRows`, as
  Roster and Team stats); Reduce Motion fades the list. A new score still never
  slides a row.
- Rows, hole strip and scorecard stop growing at XXL text (NA-9), so nine holes
  and Out fit the phone. The panel's change of view keeps its fade under Reduce
  Motion.
- Rows start right under a card's title (`Tile list`); a coach with no team gets
  the page's own side margins.
- A read already on its way never undoes a newer broadcast: a score stays, and a
  round that was hidden does not come back.
- The updates pill counts only what is held, and the phone has none (only its
  open sheet holds). A round that leaves the list lets go of the hold.
- The scorecard is a named region the keyboard scrolls. A level round's trend
  line runs through the middle.
- The "Live now" card (Home, Rounds, a qualifier, and teammates on Player Home)
  takes the live view's two-line row on a phone: marks under the words, "thru"
  under the figure. No line of it is cut, and nothing meets at the largest text.
