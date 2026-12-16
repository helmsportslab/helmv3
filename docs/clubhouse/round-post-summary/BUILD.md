# Build

One flag, off everywhere: `clubhouse_round_post_v2` in `config/feature-flags.yml` (type `release`, owner clubhouse, default false, production/preview/development all false, cleanup: remove the flag and `SubmitOverlay` two weeks after it is on in production with no rise in submit failures). Regenerate with `npm run flags:generate`; `npm run flags:check` must pass.

With the flag off, every PR is a no-op for players. No migrations. No change to `submitGolfRoundComprehensive`'s blocking path.

Stacked draft PRs, each on the one before:

1. **Docs** — this folder. No code.
2. **Flag** — register `clubhouse_round_post_v2` (off). Nothing reads it yet.
3. **Button states** — `RoundCompleteSheet` `postState` and note slot (Ready, Posting, Posted, Slow, Didn't post), result lines with score and qualifier, copy from STATES.md. `RoundRuntime` passes the state and hides `SubmitOverlay` when the flag is on. Tests: each state renders its copy; flag off renders today's overlay.
4. **Grow into the review** — 1.3 s hold, sheet grow, `router.replace` on transition end, `REVIEW_STUCK_MS` fallback, reduced-motion cross-fade. Tests: timers with fake clock; reduced motion skips the grow.
5. **Offline** — `offlineQueued` on the session, "Saved on phone" state, posted-later toast from `sync-engine` `onItemSynced`. Tests: offline submit sets the flag and persists; sync callback fires the toast once.
6. **Coach name** — team head coach read; result line 3 and the coach row. Tests: no coach drops the line; nameless coach shows "Your coach".
7. **Summary: what this round changed** — qualifier snapshot + `getQualifierLeaderboard` row, average snapshot + cache poll with loading and Try again, coach row, card left out when empty. Tests: each row's three states; non-counting round leaves out the average row.
8. **Round read states** — `useRoundRecap` status and retry, 20 s still-reading line. Tests: failure shows Try again; retry calls the action once.
9. **Arrival motion** — count-ups, roll, cascades from MOTION.md, gated on `just=submitted`; revisit and reduced motion settled. Tests: revisit renders final values with no animation classes.

Check each PR side by side with `prototype/index.html` at 390 pt, light and dark, then on a real iPhone in the app. Nobody merges, flips the flag or adds a migration without Nick.
