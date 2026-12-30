# States and copy

Sample data: Finley GC, Oct 1, 68 (−4), Pinehurst qualifier round 2, Coach
Reyes. Words in {braces} are filled from data. Copy uses sentence case, no
exclamation marks, and never blames the player.

## Posting (Round complete sheet)

| State | Button | Note slot under the scorecard | Back to 18 |
| --- | --- | --- | --- |
| Ready | Post round | Check the card, then post. {Coach Reyes and the Pinehurst qualifier} get your {68} the moment it saves. | Enabled |
| Posting | (spinner) Posting | Pre-post line stays | Disabled |
| Posted | (check) Posted | Three lines, each with a check: "{68} saved to your rounds" · "Round {2} of the {Pinehurst qualifier}" · "{Coach Reyes} can see it now" | Disabled |
| Slow (15 s, still posting) | (spinner) Posting | **Taking longer than usual.** It's saved on this phone. If you leave, it waits for you in Rounds. | Disabled |
| Didn't post | Try again | **Your round didn't post.** It's saved on this phone. Try again when you have signal. | Enabled |
| No signal at tap | Saved on phone | **No signal.** Your round is saved on this phone and posts by itself when you're back online. | Enabled |
| Posted later by itself | — | Toast on whatever screen is open: "Your {68} at {Finley GC} posted." Tapping it opens the review, settled. | — |
| Already posted (duplicate) | — | Goes straight to the existing round's review, settled. No error. | — |

Variants of the pre-post line and results:

- No qualifier: "Check the card, then post. Coach Reyes gets your 68 the moment
  it saves." Result line 2 is dropped.
- No coach: "Check the card, then post. The Pinehurst qualifier gets your 68 the
  moment it saves." Result line 3 is dropped.
- Neither: "Check the card, then post." Only line 1 shows.
- Coach name unknown but a coach exists: "Your coach" in place of the name.

Server messages that already exist in the hook (for example "This round was
updated on another device. Please reload.") show in the failed card's second
line in place of "It's saved on this phone…", with the bold line kept as "Your
round didn't post."

Remove today's copy: "Posting round", "Saving {n} shots, updating your stats and
writing the round recap. Keep this screen open.", "Round posted", "Keep this
screen open."

## Summary (top of Round review)

| Part | Loading | Landed | Failed |
| --- | --- | --- | --- |
| Score | — (from the card on the phone) | 68 / −4 | — |
| Qualifier row | — (ready at open, see DATA-CONTRACT) | {Pinehurst qualifier} · "{2nd} of {8} after {two} rounds" · figure {2nd}, under it "Up {3}" / "Down {1}" / "Same" | Row left out |
| Qualifier row, first round of the qualifier | — | "{4th} of {8} after one round" · figure {4th}, nothing under it | Row left out |
| Scoring average row | "Updating your season" (shimmer) | "{71.9} this season, from {72.4}" · figure {71.9}, under it "−0.5" or "+0.3" | "Couldn't update yet. **Try again**" |
| Scoring average, first counted round of the season | "Updating your season" | "{68.0} to start your season" · figure {68.0} | as above |
| Scoring average, round doesn't count (for example 9 holes) | Row left out | — | — |
| Coach row | — | {Coach Reyes} · "Can see it now" · check | — |
| Round read | "Reading your round" (shimmer) | The read text (today's debrief) | "The round read didn't load. **Try again**" |
| Round read, still writing after 20 s | "Still reading your round. It'll be here next time you open it." | — | — |

"Try again" is a 44 pt inline button in the primary green. It retries only its
own row.

Offline when the review opens (posted earlier, signal lost now): the average row
shows "Updates when you're back online"; the round read shows "Reads when you're
back online". No Try again until signal returns.

## Accessibility labels

- Button while posting: "Posting round". Live region (polite) announces "Round
  posted" on Posted, "Your round didn't post" on failure, "Saved on this phone.
  It will post when you're back online" offline.
- Qualifier figure: "2nd of 8, up 3 places".
- Average figure: "Scoring average 71.9, down 0.5".
- Count-ups expose only the final value to VoiceOver.
