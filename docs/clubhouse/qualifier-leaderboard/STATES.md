<!-- markdownlint-disable MD013 -->
# States

Copy in **bold** is new; the rest exists in the repo today. Renders are in `renders/`.

| State | When | Header pill | Section head right | Board |
| --- | --- | --- | --- | --- |
| Live | status `in_progress`, feed connected | Live (pulsing) | "Live · updated {t}" | widgets, race, insights, zones |
| New round | Live, and rounds created after the coach's last visit | Live | same | **banner** + lift (MOTION) |
| First round | Live, exactly one player with a completed round | Live | same | no widgets or race; zones; rest in Yet to post |
| Empty | No completed rounds yet | Live | "Live · updated {t}" | "Awaiting first round" card + Entered chips |
| Loading | Loader pending | skeleton | skeleton | skeleton widgets, race and 5 cards |
| Offline | `navigator.onLine` false (new) | **Offline** | **"Offline · from {t}"** | full board, frozen, with banner |
| Paused | Feed dropped but online | Live | "Paused · standings from {t}" | full board + StaleStandings note |
| Error | Rounds query failed | Live | none | error card |
| Concluded | status `completed` | Final (star) | "Final" | winner header, Made the team / Missed once confirmed |

## Copy

### New round banner

- One: "**1 new round since you last looked.** Eli Brandt, 68"
- Several: "**3 new rounds since you last looked.** Eli Brandt 68, Ava Lindqvist 72 and 1 more"
- First ever: "**First round in.** Theo Marchetti, 73"
- Dismisses on scroll past or after the coach leaves; never shows twice for the same rounds.

**First round** (creation state): Theo's card alone in Inside the line, everyone else under Yet to post. Insight: "**Theo Marchetti posted the first round, a 73.**" Fold opens Theo by default on that visit.

**Empty** (new qualifier, no rounds)

- Title: "Awaiting first round"
- Body: "{n} players entered. Standings appear once a player submits a round."
- Below: "Entered" zone with every entrant as a chip.

**Loading**: aria-label "Loading the qualifier". Skeleton shimmer, no spinner.

### Offline

- Banner: "**You’re offline.** This is the board from {t}. It updates when you’re back."
- Live rows say "On course at {t}" instead of "thru".
- When back online: banner fades, board refreshes, any rounds that came in run the new-round motion.

### Error

- Title: "Scores didn’t load"
- Body: "The field isn’t shown without its scores, so nobody reads a wrong order."
- Button: "Try again" (refetch). If the qualifier itself failed: "The field didn’t load".

### Concluded

- Pill "Final". Winner block, Made the team avatars "5 of 6".
- Lock row: "**Closed to new rounds.** Players can’t submit until you reopen it." Button **Reopen** opens the existing confirm with "Players can’t enter or submit rounds in it, including rounds already started, until you reopen it." reversed for reopening (copy needed: Open decision 6).
- Zones rename only once the squad is confirmed: Made the team / Missed. Closed and not confirmed: On score ("4 of 4 places") and Waiting on your picks ("1 pick to make"), or Below the line when there is no pick; the header avatars read "On score" with "5 of 6 players". Nobody reads Missed before the coach confirms. Cut line: "Jonah and Mia made the last spot by 15 shots", or "hold the last spot by 15 shots" until the squad is confirmed.
- Widgets: Won by, Low round, Improved.

**Ties**: "T4" in the badge; players level at the last place on score share their own zone, "Tied at the line" ("2 players for 1 spot"), each card reads "Tied", and no cut line is drawn beside it. After the close, a margin in shots shows only between players with the same number of rounds; otherwise the card's "1 of 3 rounds" stands alone and Won by reads "Unequal rounds".

**Corrections**: fold shows "Corrected by coach" under the round.
