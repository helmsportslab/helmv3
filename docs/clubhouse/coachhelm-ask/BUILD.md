<!-- markdownlint-disable MD013 -->
# Build plan

No feature flag (Nick, 2026-12-17: a redesign replaces its page on the route). The coach's Ask is option A; a player's Ask keeps today's look until it has a design. No deploy and no migration without Nick.

Stacked draft PRs, each checked side by side with `prototype/ask.html` (`calendar-flow.html` for 8 and 9, `tournament.html` for 12) at 390 pt and 1440, light and dark:

1. **Tokens and shell**: color and type tokens for option A, top bar, composer, conversation spacing. Flag plumbing.
2. **Home**: greeting, scope pill, starters, Since Monday pill and sheet, first time.
3. **Asking**: thinking steps and read chips, Stop morph, word reveal pace, work line collapse.
4. **Answer blocks**: shell, headline, actions row, follow-ups; restyle each studio kind (stat, chart, trend, ranking, comparison, KPIs, week, qualifier, plan, choices, note, table, not enough yet).
5. **Task card**: one shell for every task (facts, Edit in place, verb button, Not now), holding ring with Undo, done, undone, failed, out of date. Approve both.
6. **Errors and offline**: error cards, offline banner, offline queue (new), budget.
7. **History**: chats list, swipe rename and delete, search highlight, day breaks, jump to latest.
8. **Practice plan to calendar**: week on the card (visual change), dashed block, land motion, plan times (backend, small).
9. **Time sheet**: strip, wheel, keep length, clash check (backend), one-tap fix, Was line, plan warning, move card for `update_event`.
10. **Desktop**: chats column, centered column, What I read panel, side by side cards, search anywhere.
11. **Motion pass and Reduce Motion**: every row of MOTION.md, with the reduced fallbacks.
12. **Tournament from a qualifier** (own flag suggested, see OPEN-DECISIONS 10): `create_tournament` task, latest finished qualifier with cut and tie, board block with tap to change, tournament card on a week strip, invite check per face, general button questions card (Plan a trip's five fields, with past-trip suggestions), Ask's trip card with Announce it, the no-qualifier, tie, class-clash and invites-failed branches. Check the `target_tournament_id` lookup first. **Not built; the plan, and the lookup finding, are in `TOURNAMENT-BUILD.md`.**

Held for Nick: the `plan_id` migration (PR 8 works without it, with the plan in notes).

Then check on a real iPhone and in Safari on a Mac.

## Shots (2026-12-17)

`shots/` holds the built Ask in WebKit from the preview route
(`/clubhouse-preview/coachhelm-ask?look=a&state=…`): twelve states at 390 x 844,
light and dark, four at 1440 x 900, and two design-against-built pairs (left is
the design, right is built). Known gaps against the design are listed in the PR.
