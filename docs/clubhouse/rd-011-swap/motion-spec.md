<!-- markdownlint-disable MD013 -->

# Clubhouse motion spec for the restyle (RD-011, G2-C2-V2-A2)

His words, Dec 23, 4:46 PM ET: "What? You're not redesigning anything" / "Just do the motion". Nothing here changes a layout, a card or a drawing.

**Status of the values.** Everything is from ui-issues' final motion doc (RD-014, <https://claude.ai/artifact/V3sWVTrpTR7tpMhY3p1cgt>) unless it says *proposal*, which is design's. Neither has been tried on a phone. Reference numbers like I-3 are that doc's.

## 1. The clock

| Token | Spring (drags, sheets) | Same thing in CSS (1.5x) | Used here for |
| --- | --- | --- | --- |
| press | 0.12 s, bounce 0 | 180 ms | touch down |
| quick | 0.2 s, bounce 0 | 300 ms | fades, chips, tab pill, color |
| standard | 0.35 s, bounce 0 | 525 ms | pages, cards, tab content, charts, counts |
| sheet | 0.4 s, bounce 0, 0.2 s after a flick | 600 ms | sheets, pop-ups |
| celebrate | 0.5 s, bounce 0.3 | real spring only | a birdie mark, nothing else here |

CSS curve: `cubic-bezier(.29, .51, .03, 1)`. It has covered 97% of the distance at two thirds of its time, so 525 ms looks finished at 350 ms.

Rules for every row below:

- Everything in one move starts on one frame and shares one duration and curve.
- Transform and opacity only. A line may also use `stroke-dashoffset`. No filter, clip, blur, width or height.
- Space is held first. Nothing below a part moves because the part arrived.
- A new tap wins: the running motion turns from where it is, never waits, never replays.

## 2. Loading turning into content

The app's own steps stay (`lib/use-busy.ts`): nothing new for 150 ms, then the placeholder, held at least 300 ms.

| Step | What happens | Timing |
| --- | --- | --- |
| Tap | The row or card presses and the page starts moving on the next frame, onto the placeholder | press, then standard (I-7) |
| 0 to 150 ms | Bar, title and section strip are there. Nothing else | as today |
| 150 ms | Placeholder shows at once. No shimmer, no pulse | as today |
| Data lands during a slide | Hold the swap until the slide ends (I-8) | — |
| Swap | Placeholder fades out while content fades in, same frame, **no travel** | quick. Replaces today's 110 and 180 ms |
| With the swap | Main figures count and the main line draws, first visit only | section 4 |
| Data in before 150 ms | No placeholder. Cards cascade on the first visit, otherwise they are simply there | section 4 |
| Late parts (class line, badges, a waiting section) | Their space is already held; they fade in | quick (I-6) |
| Coming back to a tab | Old figures stay. Only a changed figure rolls | standard (I-15) |
| It fails | Placeholder fades to the notice in the same box | quick |

**A charts answer in CoachHelm has no placeholder.** His earlier decision Q-153 in the code: a visual arrives whole (`AnswerCard.tsx:303`). Keep it.

**The placeholder needs the new card.** On desktop today's big placeholder block draws as a rule and two lines (`shell.css:873`). With this mix the content is a raised card, so a card would pop in out of nothing. Give `.ch-skel--block` the card's surface, corner and edge.

**Where it jumps, with the mix on** (sample data, Safari type browser, iPhone size unless said; how far the matching card moves when content lands). This adds to I-2. I stopped measuring when the ask became motion only, so screens not listed are not cleared.

| Screen | Jump |
| --- | --- |
| Qualifiers list | main card 63 px down |
| CoachHelm Team | hero 46 px down and 155 px taller |
| Team Hub, player | pass card 59 px up and 100 px taller; desktop 27 px up |
| Stats, coach | cards 24 px down; the top chart card is 28 px taller. Desktop up to 43 px |
| A player's stats, coach | cards 24 px down; desktop 24 to 34 px |
| Home, coach and player | cards 10 px down, the strip about 27 px. Player desktop up to 48 px up |
| Practice home | next plan 30 px down |
| Team rounds, What's new | 26 px down |
| Qualifier detail | race 24 px up, cards 10 px down |
| No jump found | Live, Messages list, Settings top card |

## 3. What moves on each part

Trigger words: **first visit** = first time this session, drawn by the app and not already painted by the server. **Change** = the value changed while you watch. Anything not listed stays still.

### Cards and controls

| Part | Trigger | What moves | Timing | Reduce Motion |
| --- | --- | --- | --- | --- |
| Card you can open (name plate) | touch down | The face sinks 4 px. Its thick bottom edge stays where it is, so it looks pressed in, not shoved down. No scale | press; back up on quick | darker tint, no sink |
| Button | touch down | scale to .97 | press | tint |
| Row, tab, link | touch down | tint only, never scales | press | same |
| Segment | tap | green pill slides, label color with it | quick | pill fades at the new place |
| Tab or segment content | tap | old fades out, new fades in, same place, height taken at once | quick | same fade, no wait |
| Card opening a page | tap | the page pushes in, and pops back faster | standard in, quick back | page fades |
| Row to player or round | tap | the name coin or figure travels into the same one on the next page | standard, same clock as the push | page fades, nothing travels |
| Pop-up, sheet | tap | sheet rises, the blur behind fades in with it on the same frame | sheet in, quick out | both fade |
| Card added or removed in a list | change | it fades; the others close the gap by transform | standard | fade, others jump to place |
| Section menu | open | panel and contents as one piece, blur or dim behind on the same frame. Swipe it shut with the finger | sheet in, quick out | fades |

**Shared element fallback.** Don't use View Transitions for this: they need iOS 18 and the app supports 16. The app already has its own version that runs everywhere, `lib/share-morph.ts` (a copy of the figure flies, transform and opacity). Extend that. With no matching figure on the next page, the push plays alone.

### Charts and tables

| Part | Trigger | What moves | Timing | Reduce Motion |
| --- | --- | --- | --- | --- |
| Trend line | first visit | the line draws left to right; each open ring fades in as the line reaches it; the last filled point and its figure last | standard, section 4 | whole chart, one fade |
| Stretched ribbon chart (`Ribbon` in `ShsBlocks.tsx`) | first visit | fades in. Today it wipes with a clip, which RD-014 rules out | quick | final |
| Trend line | change, new range | line and rings glide from old places to new. No redraw | standard | crossfade |
| Trend line | finger on it | marker follows the finger 1:1, figure swaps with no count | none | kept |
| Ruler bar (ranking, distance, strokes gained) | first visit | bar grows from its zero; the ring on its tip fades in when the bar gets there | standard; ring on quick | final |
| Ruler bar | change | bar and ring glide together to the new value | standard | final |
| Dashed bar (few shots) and hatched bar | first visit | fades in. Never grow it: scaling stretches the dashes and hatching | quick | final |
| Bars across players | first visit, change | as ruler bar | as above | final |
| Season range | first visit | range line fades in, then this season's dot | quick, together with its card | final |
| Season range | change | dot glides | standard | final |
| Miss rings | first visit | rings are there; the worst side's fill fades in | quick | final |
| Miss rings | tap a side | tint on that side, its shots fade in below in held space | press, then quick | same fades |
| Distance table, player board, any table | first visit | nothing of its own. It comes with its card, never row by row | — | — |
| Any table | sort | rows glide to their new places | standard | crossfade |
| Any table | change | only the changed figure rolls | standard | swaps |
| Live board, qualifier board | someone moves up | rows glide; the changed score rolls | standard | order swaps, tag stays |
| Scorecard, hole strip | first visit | nothing of its own | — | — |
| Scorecard | a hole is saved | the digit rolls, then the ring or square fades in | standard, quick | swaps |
| Birdie or better | the hole is saved | that one mark pops | celebrate | no pop |
| Graph paper, ruler ticks, axis names, footnotes | — | never move | — | — |

## 4. Design's proposal: cascade, count-up and chart draw

RD-014 has no timing for these three. Nick likes the first two ("Restore and push", Dec 12; Team Hub tiles and counts, Dec 17; "all the premium shit", Dec 16). The app has five cascades today with five timings. This is one.

### Cascade (proposal)

- Each card rises 8 px and fades in. Standard, 30 ms apart, top to bottom, left to right.
- Five steps at most: card 6 onward goes with card 5. Last card starts at 120 ms, looks finished at 470 ms, fully still at 645 ms.
- A page's first view in a session only, and only when no placeholder was showing. Never after a push, on a tab switch, on Back, on a refresh, or below the first screenful.
- After a placeholder: no cascade at all, just the one fade. The cards are already in place, and moving them would be the jump we are removing.

| Today | Now | Becomes |
| --- | --- | --- |
| Team Hub tiles | 150 ms + 35 each, 10 px, 520 ms | the one cascade |
| Team Hub tabs | 60 + 40 each, 10 px, 460 ms | crossfade (tab content) |
| Strokes ledger | 60 + 40 each, 10 px, 460 ms | the one cascade |
| Team rounds | 40 each up to 200, 8 px, 360 ms | the one cascade |
| CoachHelm answer sections | 80 each up to 480, 8 px, 260 ms | the one cascade, only for a live answer |
| Section menu | 150 + 35 each, 520 ms, and counts | none |

**Section menu: none of this.** The panel and everything in it arrive together on one clock, sheet timing (I-3). Figures are final on open (I-19). This replaces the menu cascade he asked to restore on Dec 12, so tell him when he sees it.

### Count-up (proposal)

- Main figures only: Home, Stats team and player, Rounds season, Team Hub counts. This is the list already allowed in the code, nothing new.
- Starts with its card, not 120 ms later. Standard, so it stops with the card.
- Whole numbers from 0. A decimal of 20 or more from 90% of itself (74.3 starts at 66.9), as today.
- First visit only. After that a change rolls the changed digits.
- Width held from the first frame, final figure read out by VoiceOver from the first frame (`ui/HeroCount.tsx` does both).
- Never in tables, charts, CoachHelm answers, scores or anything live. A half-counted score is a wrong score.
- Round posted: the total counts once as the card settles, with the `posted` haptic.

### Chart draw (proposal)

- Starts 60 ms after its card. Standard. Fully still by 705 ms at the latest, looks finished by 530 ms.
- First visit, one draw per chart. A chart further down draws when a quarter of it is on screen, once.
- Bars in one chart grow together, not one by one.

**One limit for all three:** everything on a page has stopped by 705 ms, and any touch or scroll sends it straight to its final frame.

```css
:root {
  --ch-cascade-rise: 8px;      /* proposal */
  --ch-cascade-step: 30ms;     /* proposal */
  --ch-cascade-max: 4;         /* proposal: delay = min(i, 4) * step */
  --ch-draw-lag: 60ms;         /* proposal */
}
/* Reduce Motion and Animations off: rise 0, step 0ms, lag 0ms. Delays too, or items still wait (I-14). */
```

## 5. Reduce Motion, animations off, VoiceOver

- **Reduce Motion:** no travel, scale, rise, count, draw or roll. One opacity fade for the whole page or part, no delays. Dragging still follows the finger and settles with no bounce. Haptics stay.
- **Animations off** (the app's setting): final frame at once, including delays.
- **VoiceOver:** focus goes to the new heading or pop-up when it changes, not when motion ends. Final figures are the read text. Nothing is said only by motion: a changed rank keeps its tag, a changed score keeps its mark.

## 6. Haptics

No soft or rigid. Light: button that commits, a sheet reaching a stop, pull to refresh passing the line. Selection: segments and each point while scrubbing a chart. Medium: birdie or better, picking up a row. Success or error: when the answer to a save comes back. `holed` and `posted` stay as they are. Silent: cascade, count-up, chart draw, page tabs, opening a page or pop-up.

## 7. For the builder

1. **Drop the entrance in my mix stylesheet.** The `lk-*` keyframes in `mix-g2-c2-v2-a2.css` (a 900 ms line reveal and dots 85 ms apart) were for the playground. Use section 4.
2. The mix's press rule moves the whole card 4 px, edge included. Hold the edge still (section 3).
3. Put the new values in `lib/motion.ts` and `tokens.css` as one named exception each. Fold in `CH_HUB_SLIPS`, `CH_HUB_NEXT`, `CH_STATS_LEDGER`, `TEAM_CASCADE`, `CH_SECTION_MENU`, `CH_HERO_COUNT`, `CH_LINE_DRAW`. `check.mjs`, `motion-gate.test.ts`, `motion-durations-pinned.test.ts` and `DESIGN_RULES.md` name those today: update them to the approved values together, don't loosen them.
4. Reuse `firstView`, `useFirstViewDraw`, `useGlide` (`lib/motion-glide.ts`), `useHeroCount`, `DigitRoll`, `useBusy`, `useBusyReveal`, `share-morph.ts`. No new package needed.
5. Springs go to CSS as the curve above, not `linear()`: shipped iPhones don't run that off the main thread.

## 8. Open

- **For ui-issues:** (a) the length of the Reduce Motion fade; the code uses 180 ms today. (b) `celebrate` bounces, and the house rule says nothing overshoots; it needs a named exception. (c) RD-014 says the haptics plugin has no soft or rigid. The code has its own native player with both (`lib/haptics.ts`, `lib/native/helm-haptics.ts`), with a fallback on older installs. I left them out as asked.
- **Later, for Nick, with something to feel:** the cascade, count-up and draw timings, and the menu losing its cascade.
- **Not checked:** a real iPhone, 60 or 120 frames a second, haptics. No motion here has been built or run.
