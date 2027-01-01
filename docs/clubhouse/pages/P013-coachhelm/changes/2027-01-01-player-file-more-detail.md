# 1 Jan 2027: player file, Your reads and the read page, more detail

Shared brass parts (`ui/Brass`) and new widgets, all on data the pages already
load.

- **Top read, read page head and read pop-up:** the gap scale (`GapScale.tsx`)
  draws the player, the team where the viewer may
  see it, and the Tour, with the distance named. A read that isn't measured
  against the Tour gets no Tour mark.
- **Last 10 rounds:** pins against par with the last five's and the five
  before's average (`data/coachhelm-file-form.ts`). The
  newest and the best open their rounds.
- **Where the strokes go:** each part says how many open reads are about it and
  opens the first; the team's mark shows where it is on file.
- **Reads:** what each is worth in strokes a round, on one scale down the list.
- **On the scorecard** (read page): the rounds either side of the player's usual
  figure, practice left out. The card shows only
  when the difference is clear; otherwise one line in What was measured says so.
- **Empty plan, no reads, closed read:** each says what comes next. A player can
  ask CoachHelm about the top read; a closed read lists the open ones.
