# P017 — Changelog

## 2027-01-01 — More detail and brass

- Each Practice page now leads with one thing. Coach: the next practice and
  whether the time goes where strokes are lost. Player: the next practice, and
  how their own drill scores are moving.
- New widgets from data Practice already had. The list, with each source and
  where it opens, is in WIRING.md under "Widgets".
- Brass marks the chosen, the best and the limit: area seats, a player's best
  score, the weekly limit line, key figures on green.
- "Seen by" lists who has not seen the plan first. Plan format shows what is on
  the sheet now.
- A drill page whose scores did not load says so, and no longer reads as a
  drill with no scores.
- Loading pages draw the new shapes.
- On Insights the bars move from their old length to the new one when the weeks
  change. Nothing animates on arrival, and Reduce Motion jumps.
- Groups shows how each saved group scored in the last scored practice, side by
  side. Planned hours opens on this week against its limit; the notice comes
  after it, and the rule is said once.
- On an iPhone the time widget follows the next practice, and a plan page opens
  on the plan. A plan that is Up next isn't listed again under Published.
- A practice marked all day says "All day" and its own date.
- Uses the shared brass parts (`ui/Brass.tsx`): seats, figures, meters, trends,
  chart points and card ranks.
