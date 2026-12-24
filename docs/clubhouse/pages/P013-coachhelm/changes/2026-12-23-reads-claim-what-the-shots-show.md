# CoachHelm — 2026-12-23 — reads claim what the shots show

Eleven fixes where a read, a score or a line said more than the data behind it.

- **Short game leaves (CH-C53).** "How close it finished" averages only shots
  that finished on the green, and gives missed greens as a count beside it.
- **Our own notes (CH-C54)** are out of three reads' words. A test fails if they
  come back.
- **Downhill putts (CH-C55)** need 30 putts, 8 misses and 15 level putts to
  compare with before a read. The read says the gap is smaller past 6 feet, not
  that there is none.
- **Sand (CH-C56)** says which half costs saves only when the shots show it. It
  blames the putt only when the bunker shot is clearly good enough, and it never
  calls a half "fine".
- **Track record (CH-C61, CH-C62).** Three answers stand apart: still true, got
  better, was wrong. The score counts reads that were not wrong, so a player who
  got better is no longer a miss. Under ten checks there is no score, only "1 of
  the 10 checks needed so far".
- **"Scoring better" and "scoring worse" (CH-C8)** leave out a player whose
  newest round is older than the recent window, and each name carries its dates.
- **What CoachHelm is (CH-C6).** "CoachHelm is AI and can be wrong" shows on
  every size in Ask, and over a player's own reads.
- **The phone's message bar** stands on the page's edge, 16px (20px on a large
  phone). It was 12px.
- **A player's plan (EAR-C44)** names the coach who made it. With two coaches it
  could name the other one.
- **Qualifier order (QUAL-C26).** Ask says that players level on to par and
  strokes are tied and the coach's rule decides, not "more rounds played".

Reads already saved keep their old words until
`scripts/coachhelm/retire-overstated-reads.sql` is run, which needs Nick's yes.
It leaves alone any read a coach acknowledged, addressed, resolved or dismissed.

When a read asks which way a putt missed, it now asks about the same putts it
counts: a putt of exactly 10 ft belongs to the 5 to 10 ft read, not the 10 to 15
ft one.
