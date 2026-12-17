<!-- markdownlint-disable MD013 -->
# Open decisions for Nick

1. **Where last seen lives.** New table `golf_qualifier_view_marks` (works across devices, needs a migration) or localStorage (no migration, per device). I suggest the table.
2. **Close date.** Show end_date as today, or add `closed_at` to `golf_qualifiers` so the concluded header can say "Closed Oct 2".
3. **Notify on round posted.** Push or bell item when a qualifier round is submitted, linking to the board so the coach lands on the lift. Not built today.
4. **Motion sign-off.** Count-up, cascade, the springy overshoot and the 1.8 s card flash go past the repo's current motion rules (you said restore and push for the ledger). Confirm the same here.
5. **Offline detection.** Add `navigator.onLine` plus the feed state, or keep only "Paused".
6. **Reopen confirm copy.** Today's copy is written for closing; reopening needs its own line.
7. **Flag name.** None: the flag `clubhouse_qualifier_board_v2` was removed on 17 Dec 2026 (owner rule: no feature flags on redesigns).
8. **Insights open state.** Remember per coach across sessions, or reset each visit (spec says reset).
9. **Desktop.** Phone only for now; desktop keeps StandingsSpread.

## Calls made 17 Dec 2026 (decided by the picked design; Nick to confirm in the PR)

1. **Last seen:** device-local (localStorage plus a `ch_qv2_<id>` cookie hint for first paint). The design notes say "since you last looked" needs a new field; the `golf_qualifier_view_marks` migration stays held and is not applied. Cost: the banner and lift do not follow a coach across devices.
2. **Close date:** keep `end_date`. The design notes say only `updated_at` exists; no `closed_at` column is added.
3. **Notify on round posted:** not built.
4. **Motion:** built as designed (count-up, cascade, lift) and swapped for plain changes under reduced motion.
5. **Offline:** `navigator.onLine` plus the feed state.
6. **Reopen confirm copy:** its own copy, "Reopen this qualifier?".
7. **Flag name:** none. The flag was removed on 17 Dec 2026.
8. **Insights:** folded on every visit (reset, not remembered).
9. **Desktop:** phone only; desktop keeps `StandingsSpread` (checked: the desktop `<main>` HTML is identical with the flag on and off).
