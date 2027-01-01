# P002 — Changelog

## 2027-01-01 — More detail and brass on Home

Nick, 1 January: "They need more brass. They need more widgets and detail", "I
need more detail and intentionality on each screen".

- Order, both roles and both sizes: Up next, Today's plan, This week, Waiting on
  you or From your coach, scoring, the game,
  Players (coach), rounds.
- This week names its events. Desktop: seven dated columns with each event by
  time. iPhone: seven days, then the next three
  events after the one Up next shows, trips too. An evening that runs past
  midnight (before 5 AM) is on its own day only.
- A schedule that didn't load has one Try again, on This week. Greens, putts and
  the other rates say "Didn't load" when
  their read failed, never "needs more rounds".
- Waiting on you lists its five kinds, clear ones too, each opening its screen.
  A kind that didn't load says so. Its pop-up
  lists the events players haven't accepted. From your coach names the asks.
- New: The team's game and Your game (four parts against the Tour), and Players
  (the five leading the season).
- Team scoring and Scoring carry supporting figures and a ring on the lowest
  point. Recent rounds carry greens, putts and
  strokes gained, and are three scorecards side by side on a coach's desktop.
- A round's pop-up counts its birdies, pars, bogeys and worse.
- Accept and Got it name the record they save, so one failure's Try again is
  never cleared by another's save.
- Brass is the shared material (`ui/Brass.tsx`, `styles/brass.css`): Up next
  wears the lead card's double keyline, every other card a brass seat with its
  icon, and Waiting on you the brass rim while something waits. Inside a card
  brass marks one thing: today, the newest point, the Tour's line, first place,
  a count that waits, the chosen range.
- On a desktop, Waiting on you with nothing in it still lists the kinds it
  watches, each clear. Par is named on the chart's axis.
- High contrast mode keeps the Tour's line, the bars, the scorecard marks and
  today.
- With no practice today, Today's plan shows the week's next practice and opens
  it on the calendar. A coach keeps New plan.
- Team scoring's line is read against the team's average, named on the axis; the
  lowest day says its score.
- The team's game and Your game: losses in amber, gains in green, "Tour" over
  the line. The bars leave the line once, when the
  card comes into view; with reduced motion they are simply there.
- Players: amber marks only the longest silence once half the card is quiet.
- A row that opens something washes under the pointer and the finger, and its
  card stays still.
- Loading cards have the loaded cards' own shapes. On a desktop, a card that
  didn't load keeps its outline.
