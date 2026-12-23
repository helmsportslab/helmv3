# Open decisions

Each has my recommendation. None blocks the first PRs.

1. **Hold after Posted before the sheet grows.** 1.3 s lets the three lines
   read. Shorter (0.9 s) feels faster but the third line barely lands.
   *Recommend 1.3 s.*
2. **Qualifier "before" place.** Snapshot on the phone when the Round complete
   sheet opens, or compute on the server with this round removed. *Recommend the
   snapshot for v1; it's free and covers the only open that animates.*
3. **Season average wait.** Poll up to 12 s, then show Try again. Or wait longer
   quietly. *Recommend 12 s; most rebuilds finish in 2–4 s.*
4. **Practice rounds.** Show the "What this round changed" card with just the
   average and coach rows, or leave the card out. *Recommend showing it; the
   average is the news for a practice round.*
5. **Coach name.** Head coach only, or every coach on the team ("Coach Reyes and
   Coach Lin"). *Recommend head coach, falling back to "Your coach".*
6. **The posted-later toast.** Toast only, or also a notification in the bell.
   *Recommend toast plus a bell item, since the player may have closed the app.*
7. **Haptic on the place roll.** A light select tick when the place lands.
   *Recommend yes, qualifier rounds only, and only when the place moved.*
8. **Back to 18 during posting.** Disabled (this spec) or hidden. *Recommend
   disabled; the layout doesn't move.*
9. **Count-up and cascade.** These go against the repo's older motion rule; Nick
   asked for them ("Restore and push", Dec 12). *Recommend keeping them, arrival
   only, with reduced motion off.*
