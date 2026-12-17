# Ask option A: motion and Reduce Motion

Behind `clubhouse_coachhelm_ask_v2` (off). The rows of MOTION.md that this
build can draw. The home's mark, greeting, cards or pill, and starters rise
8 pt and fade in, 50 ms apart. A message you send rises into place; the
follow-ups rise 6 pt, 120 ms apart, after the answer. The plan's week strip
fades its days in left to right, 30 ms apart, then the dashed block. When a
plan lands, the block drops 6 pt onto its day over 560 ms and that day's date
pulses once. A card whose time changed glows once, a green ring fading over
1.6 s. On a desk the "What I read" panel slides in from the right over 420 ms.
Three new beats are tokens (`--ch-ask-dur-land`, `-panel`, `-glow`); Animations
off zeroes them. No new keyframes: all of it is the existing `ch-arrive`.
Reduce Motion turns each into the 180 ms fade, with no rise, drop, scale or
slide. Not in this step: the time sheet's slide (the shared sheet keeps its
own), the wheel's turn, the big figure's count-up, bars growing from the axis,
the trend line drawing, and the tournament rows (step 12).
