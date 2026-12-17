<!-- markdownlint-disable MD013 -->
# Motion

Every timing maps to an existing token in `tokens.css` / `lib/motion.ts` where one exists. New values are marked **new** and need sign-off (Open decision 4).

Easing tokens: `--ch-ease-ios` cubic-bezier(0.32,0.72,0,1), `--ch-ease-out` (0.22,1,0.36,1), `--ch-ease-io` (0.65,0,0.35,1). Springy overshoot used below is **new**: cubic-bezier(0.34,1.4,0.64,1).

## First paint (once per visit)

| What | Animation | Duration | Delay | Easing |
| --- | --- | --- | --- | --- |
| Fact tiles | count up from 0 | 900 ms | tiles 0, 60, 120, 180 ms | ch-ease-out |
| Rounds-in ring | stroke draws | 1100 ms | 350 ms | ch-ease-out |
| Widgets | rise 8 pt + fade | 520 ms (reveal) | 0, 60, 120 ms | ch-ease-out |
| Race plot dots | slide in from −2 along x | 900 ms | 80 ms | ch-ease-out |
| Insights | rise 6 pt + fade | 500 ms | 120 + 90 ms each | ch-ease-out |
| Zone heads and cards | rise 10 pt + fade, cascade | 620 ms | 45 ms per card, max 12 cards then all at once | ch-ease-out |
| Round dots | pop in | 350 ms | 45 ms each | springy (new) |

## New round since last seen

Runs once per round per coach. Order:

1. 0 ms: board paints in the order the coach last saw (rebuilt from `created_at`, see DATA-CONTRACT).
2. 120 ms: banner drops in, translateY −14 → 0, scale .96 → 1, 520 ms, springy.
3. 300 ms: every card that moved slides to its new slot (FLIP). Climbers lift: translate, then at 45% scale 1.035 with the lift shadow, then settle, 1100 ms, ch-ease-ios. Others slide without lift, 900 ms, 80 ms later. This extends `useRankSlide`; `rankMovers` (LIS) decides who moves.
4. A newly scored card (first round) enters from below: translateY 40 → −6 (scale .94 → 1.035, lift shadow) → 0, 1100 ms, 300 ms delay.
5. Rank chip ("↑2") holds for `RANK_CHIP_MS` (1500 ms) at full color, then steps to quiet.
6. Widgets, ring and race dots tween from old values to new, 900 ms, ch-ease-out.
7. The new round dot fills with a 1 s pop (springy, 350 ms delay); the card flashes its tint once (1.8 s ease-out, `useChangedWash` is 520 ms today, so this is **new**).

Realtime updates while the screen is open run steps 3 to 7 without the banner; the banner only reports rounds that arrived while the coach was away.

Rules kept from `useRankSlide`: no slide while scrolling, while a sheet is open, or under reduced motion.

## Interaction

| What | Animation | Duration | Easing |
| --- | --- | --- | --- |
| Card press | scale .98 | 110 ms (press) | ch-ease-ios |
| Fold open/close | grid-template-rows 0fr ↔ 1fr, content fades + rises 6 pt | 420 ms / 300 ms fade, 180 ms delay | ch-ease-ios |
| Chevron | rotate 180° | 350 ms | ch-ease-ios |
| Insights expand | same as fold | 420 ms | ch-ease-ios |
| Live dot | pulse ring | 2 s loop | (0.2,0.7,0.3,1) |
| Skeleton shimmer | gradient sweep | 1.4 s loop, linear | |
| Empty-state icon | bob 4 pt, twice then stops | 2.6 s | ease-in-out |

## Reduced motion

With `prefers-reduced-motion: reduce`:

- No count-up, cascade, lift, slide, pop, bob or pulse. Values and order appear final.
- Fold and insights open instantly.
- Banner appears without movement. Changed cards keep the "New" tag and rank chip, so nothing is lost.
- Skeletons show a static fill.
