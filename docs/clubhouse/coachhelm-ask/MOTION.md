<!-- markdownlint-disable MD013 -->
# Motion

Tokens are today's (`src/clubhouse/styles/*.css`): `--ch-dur-press` 110, `quick` 180, `base` 260, `release` 280, `marks` 360, `reveal` 520. Easing `--ch-ease-ios` cubic-bezier(0.32,0.72,0,1), `--ch-ease-out` (0.22,1,0.36,1), `--ch-ease-io` (0.65,0,0.35,1). Values marked **new** have no token today.

Rules: transform and opacity only, except the ring (stroke-dashoffset) and the strip blocks (left/width inside a fixed track). Nothing bounces past its end except where it says "settle". Every animation is interruptible: a new tap finishes the old one at its end state.

## Home

| What | Animation | Duration | Delay | Easing |
| --- | --- | --- | --- | --- |
| Greeting, what changed, questions | Fade + 8 px rise, in order | base 260 | 50 ms apart | ios |
| Suggestion chips while typing | Crossfade text | quick 180 | 0 | out |
| Any press | Scale 0.96 | press 110 | 0 | ios |

## Asking

| What | Animation | Duration | Delay | Easing |
| --- | --- | --- | --- | --- |
| Send | Message rises 8 px into place, fades in; Send morphs to Stop | quick 180 | 0 | ios |
| Thinking title | Fade in | 150 **new** | after send | out |
| Each step | Pending → current (pulse, light sweep 1.4 s loop **new**) → done (check pops 0.6 → 1) | marks 360 | each step lives at least 400 ms **new** (`readLife`) | out |
| Read chips | Fade + 4 px rise | quick 180 | 60 ms apart | out |
| Stop | Steps freeze, Stop morphs back to Send | quick 180 | 0 | ios |
| Thinking → answer | Steps collapse into the work line | base 260 | 0 | ios |
| Words | Fade in by phrase, ≤ 40 words/s | `REVEAL_CLEAR` 200 per phrase | streaming pace | out |
| Block | Waits for the last word, then fades in with an 8 px rise, complete, into a place it keeps | reveal 520 | after the words | ios |
| Bars, marks | Grow from zero / from the axis | marks 360 | 70 ms apart | out |
| Big figure | Count up | 900 **new** | with the block | io |
| Trend line, plan timeline | Draws left to right (stroke) | reveal 520 | with the block | io |
| Sources and keys | Fade in | base 260 | 240 after the block | out |
| Follow-ups | Fade + 6 px rise | base 260 | 120 ms apart, after the block | ios |
| Thumb rated | Fills, small pop to 1.15 and back, "Thanks" fades | quick 180 | 0 | ios |

Order (Nick, 22 Dec 2026): the work, the words, the block, the sources, the follow-ups. Each arrives under what is already on the page and nothing is ever added above it, so nothing a coach is looking at moves. A visual the model made before its words waits for them; a read's card never stands in for it meanwhile. A coach at the live edge is taken to the top of a tall block, not past it.

## Tasks

| What | Animation | Duration | Delay | Easing |
| --- | --- | --- | --- | --- |
| Card arrives | Fade + scale 0.98 → 1 + 10 px rise | reveal 520 | after the headline | ios |
| Edit a row | Row opens in place, value pills slide in | base 260 | 30 ms apart | ios |
| Card updates after edit | Changed value crossfades; card glows once (green ring fades) | quick 180; glow 1.6 s **new** | 0 | out |
| Confirm press | Scale 0.96, spinner while it plans | press 110 | 0 | ios |
| Holding | Buttons crossfade to ring + Undo; ring runs down linearly | `UNDO_HOLD_MS` 8000 | 0 | linear |
| Done | Ring becomes a check that pops (spring settle), line crossfades | base 260 | 0 | ios settle |
| Undo | Card content crossfades to the undone line; event chip lifts off | quick 180 | 0 | ios |
| Failed / out of date | Head icon swaps; loss tint fades in, no shake | base 260 | 0 | out |
| Approve both (desktop) | Both cards hold under one ring | 8000 | 0 | linear |

## Practice plan to calendar

| What | Animation | Duration | Delay | Easing |
| --- | --- | --- | --- | --- |
| Chip "Add it to the calendar" | Dips, becomes the coach's message | press 110 + quick 180 | 0 | ios |
| Thinking steps (plan, Thursday, roster) | As Asking | 360 each, ≥ 400 life | | out |
| Week strip | Days fade in left to right, Thursday marked | base 260 | 30 ms apart | ios |
| Dashed practice block | Fades in on Thursday | base 260 | after days | out |
| Land | Block fills green, drops 6 px onto the day with a small settle; Thursday date pulses once | 560 **new** | on confirm | ios settle |
| Holding / done | As Tasks | 8000 / 260 | | |

## Changing the time

| What | Animation | Duration | Delay | Easing |
| --- | --- | --- | --- | --- |
| Edit press | Scale 0.96 | press 110 | 0 | ios |
| Time sheet | Slides up over a dimmed chat (0 → 40%) | 500 **new** (Apple sheet) | 0 | ios |
| Wheel turn | Items move 36 pt per step | 500 **new** | 0 | ios |
| Ends follows Starts | Ends value crossfades; Length caption stays | quick 180 | with the wheel | out |
| Block slides on the strip and on the card | Left moves by the new start | 550 **new** | with the wheel | ios |
| Clash | Overlap hatch fades in; panel rises 8 px | base 260 | after the slide | ios |
| "End at 5:30" | Block trims; hatch fades out; panel crossfades to "Fits" | 550 trim, 180 panel | 0 | ios |
| Done | Sheet slides down; card re-renders; new time glows once; "Was" fades in | release 280; glow 1.6 s | 0 | ios |
| Replaced card (typed edit) | Old card collapses to one line | base 260 | 0 | ios |

## Desktop

| What | Animation | Duration | Delay | Easing |
| --- | --- | --- | --- | --- |
| What I read panel | Slides in from the right; column margin moves with it | release 280 + 140 = 420 | 0 | ios |
| Search anywhere | Glass panel fades + scales 0.98 → 1; app blurs | base 260 | 0 | ios |
| Cards side by side | Arrive 60 ms apart | reveal 520 | 60 | ios |

## Reduce Motion

Every move becomes a plain fade (`--ch-dur-crossfade-rm` 180). No rise, scale, sweep, draw, count-up, slide or settle. The Undo ring stays, because it carries meaning; it shows the seconds as a number too. Bars and lines appear at full length. The wheel jumps.

## Tournament from a qualifier

| What | Animation | Duration | Delay | Easing |
| --- | --- | --- | --- | --- |
| Thinking steps | Each step lights; chip fades in | each ≥ 600 | in order | ios |
| Board dots | Dots drop onto the strip by score | 70 apart | after the headline | out |
| Board rows | Rows rise 8 px and fade in; ticks draw | 420 | 40 apart | ios |
| Cut line | Dashed line draws left to right | base 260 | after rows | out |
| Tap a name | Tick draws or clears; "N picked of 8" counts | quick 180 | 0 | ios |
| Card reveal | Card rises | reveal 520 | 0 | ios |
| Confirm lands | Fri, Sat, Sun fill on the strip in turn; 8 s ring | land 560 **new** · 8 s | 120 apart | ios |
| Invites | A check lands on each face | 240 **new** per player | in turn | out |
| Question change | Next question slides in from the right; dot fills | 420 **new** | 0 | ios |
| Choose an option | Segment, chip or row fills green, check draws | press 110 + quick 180 | 0 | ios |
| Answered collapse | Question card folds to the five answers | base 260 | 0 | ios |
| Trip card | Fact rows rise | reveal 520 | 60 apart | ios |
| Announce it toggle | Switch slides; message preview expands or collapses | base 260 | 0 | ios |
| Add lands | 8 s ring; then done line and the Team Hub preview rise | 8 s · reveal 520 | 0 | ios |

Reduce Motion: every row becomes a 180 fade; dots and checks appear in place; questions crossfade; the switch jumps.
