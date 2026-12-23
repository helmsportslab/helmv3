# Build

No feature flag. Per Nick's rule for redesigns, the new posting flow replaces
today's in place, so the route never has two versions. `SubmitOverlay` and the
`chPushTo` hand-off are deleted in the PR that replaces them.

No migrations. No change to `submitGolfRoundComprehensive`'s blocking path. Each
PR ships whole and works on its own, so the branch can merge to main once the
set is done and checked.

Stacked draft PRs, each on the one before:

1. **Docs** — this folder. No code.
2. **Button states** — `RoundCompleteSheet` `postState` and note slot (Ready,
   Posting, Posted, Slow, Didn't post), result lines with score and qualifier,
   copy from STATES.md. `submitGolfRoundComprehensive` returns
   `qualifierStatsUpdated`; the qualifier line shows only when it is true.
   `RoundRuntime` passes the state; `SubmitOverlay` is removed. Tests: each
   state renders its copy; no overlay renders on submit; a failed qualifier
   update still posts the round and drops the qualifier line.
3. **Grow into the review** — 1.3 s hold, sheet grow, `router.replace` on
   transition end, `REVIEW_STUCK_MS` fallback, reduced-motion cross-fade. Tests:
   timers with fake clock; reduced motion skips the grow.
4. **Offline** — `offlineQueued` on the session, "Saved on phone" state,
   posted-later toast from `sync-engine` `onItemSynced`. Tests: offline submit
   sets `offlineQueued` and persists; sync callback fires the toast once.
5. **Coach name** — team head coach read; result line 3 and the coach row.
   Tests: no coach drops the line; nameless coach shows "Your coach".
6. **Summary: what this round changed** — qualifier snapshot +
   `getQualifierLeaderboard` row, average snapshot + cache poll with loading and
   Try again, coach row, card left out when empty. Tests: each row's three
   states; non-counting round leaves out the average row.
7. **Round read states** — `useRoundRecap` status and retry, 20 s still-reading
   line. Tests: failure shows Try again; retry calls the action once.
8. **Arrival motion** — count-ups, roll, cascades from MOTION.md, gated on
   `just=submitted`; revisit and reduced motion settled. Tests: revisit renders
   final values with no animation classes.

Check each PR side by side with `prototype/index.html` at 390 pt, light and
dark, then on a real iPhone in the app. Nobody merges or adds a migration
without Nick.
