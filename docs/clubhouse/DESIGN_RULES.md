# Clubhouse design rules

Reference, read on demand: the owner decisions (D-numbers), motion doctrine and screen rules that code
comments and tests cite. Moved here from `.claude/rules/clubhouse.md` on 9 Dec 2026 so it no longer
loads into every Clubhouse session. Code and tests outrank it where they disagree.
For how Clubhouse looks, `design/refresh/DESIGN_LANGUAGE.md` is the source and
its order of authority decides; this file keeps the owner decisions and the
motion and haptics doctrine, which that file's §8 must match.

## Nick's current rules (newest wins)

| Rule | Since |
| --- | --- |
| A pop-up is just its own screen, with the page blurred behind it. Built so far for desktop search and the bell (`styles/glass.css`); phone sheets still use a plain dim. | 22 Dec 2026 |
| Less ivory: more colour contrast, warm neutrals, green highlights. | 21 Dec 2026 |
| No feature flag on a redesign. It replaces the old page and merges when it matches the picked design. | 17 Dec 2026 |
| Build only from what is in the app: no made-up features or content. A redesign offers four options, and desktop is designed from the real desktop page. | Dec 2026 |
| On the phone, sections open from the section menu, which replaced the strip. No bottom tab bar. | 13 Dec 2026 |
| Compare with Tour, never with a college division. | 16 Nov 2026 |
| No card with a thick left border. | 24 Oct 2026 |
| Seasons turn over on 1 August. | 24 Oct 2026 |

## Clubhouse (the from-scratch GolfHelm UI)

`src/clubhouse/` is a new UI tree built from the handoff in `design/handoff/`
(the Fairway Clubhouse Edition spec). It is the only coach and player UI: the
owner retired Fairway's coach and player screens. **The Fairway
rules in `design-system.md` do not apply here, and Fairway code must never be
reused here.** An earlier redesign layered new styles on top of Fairway and the owner
rejected the result; this tree exists so that cannot happen again.

- **Never import** `@/components/fairway/**`, `@/lib/fairway/**`,
  `@/lib/redesign/**`, `fairwayScope` or `.fairway-ds`. Never read `--fw-*` or
  any non-`--ch-*` custom property. Shared non-UI plumbing is fine: session,
  Supabase loaders, `@/lib/utils/capacitor`.
- **Styling:** plain CSS files, with every selector under `.ch-*` or
  `[data-ui="clubhouse"]` and tokens from `src/clubhouse/styles/tokens.css`.
  No Tailwind utilities in Clubhouse markup. Each page stylesheet has its own
  class prefix (`.ch-rsu-`, `.ch-cal-ft`): `clubhouse:check` fails when two
  page stylesheets anchor the same class.
- **Design system:** `design/refresh/DESIGN_LANGUAGE.md` (laws, surfaces, colour, type,
  the one toggle, charts, banned list). Its token tables are generated from `tokens.css`
  (`node scripts/clubhouse/design-language.mjs`); `clubhouse:check` fails on drift.
- **Doctrine:**
  - Red is for errors only (MOTION-AND-VISUAL 4.7, Nick 15 Nov 2026, retiring D-42's under-par red): an error or a destructive action, plus the pin flag and a penalty stake as drawn on the course. Under par is the gain: `--ch-score-under` and its family read the gain tokens. Gains are green; losses are amber. Champagne means attention (a due date, a career-scoped personal best). Category colours (`--ch-cat-*`, one per strokes-gained leg) say which thing, never better or worse: they mark a leg's label, key, line and dot, never a card fill or edge, and always beside the leg's name (`DESIGN_LANGUAGE.md` §3, design lead 12 Dec 2026). A best read from a window of rounds is labelled "Best score", never "Personal best", until it is career-scoped.
  - Instrument Sans for display, body and data; JetBrains Mono for keyboard hints only (`lib/fonts.ts`). Sentence case: no tracked uppercase, no serif.
  - Tabular numbers everywhere. Use a true minus `−`, `E` for even and `—` for no data.
  - Motion follows one vocabulary (RD-011 and the RD-014 motion research, 2026-12-23): five values, each a spring and its CSS length at 1.5 times it: press 0.12 s / 180ms (a touch down), quick 0.2 s / 300ms (release, toggles, the pill, color, anything closing), standard 0.35 s / 525ms (a page push, cards, tab content), sheet 0.4 s / 600ms (0.2 s after a flick; sheets, trays and popups opening) and celebrate 0.5 s with bounce 0.3 / 750ms (rare wins only), from `CH_MOTION`, the `--ch-dur-*` tokens and `CH_DUR` / `CH_DUR_MS`; base and release are quick and reveal is standard under their older names; marks 360ms (chart marks) stays; the Reduce Motion fade has its own 180 ms (`--ch-dur-fade`, `CH_FADE_MS`); the section menu moves on 380 ms (`--ch-dur-menu`); two named beats: a tapped Back pops over 300 ms (`--ch-dur-pop-back`, `CH_POP_BACK_MS`, quick) and the command palette's open `--ch-dur-palette` 100 ms (`CH_PALETTE_MS`); one curve; and two loading beats. One curve carries everything no finger drags, `cubic-bezier(0.29, 0.51, 0.03, 1)` (`CH_CURVE`), under its two role names `--ch-ease-ios` (travel) and `--ch-ease-out` (a press going down and things leaving); springs are kept for drags and sheets that can be interrupted. The older iOS curve (`CH_EASE_HELD`) stays only on the iOS keyboard's ride. There is no ease-in anywhere, the desktop crossfade's old page included (`--ch-ease-vt-out` is ease-out); loading waits `--ch-dur-busy-delay` and holds a skeleton `--ch-dur-busy-min` (`CH_BUSY`): every wait goes through `useBusy` (`lib/use-busy.ts`), nothing new for 150 ms, then a static skeleton shaped like the content (no shimmer, no pulse) held at least 300 ms, then a 180 ms fade (MOTION-AND-VISUAL 3.9). Springs are five `CH_SPRINGS` kinds (smooth, settle, pop, reveal and gesture), all bounce 0: settle and pop are the quick spring, the rest the sheet spring; a released gesture finishes on `gesture`, `CH_SPRING`'s physics, critically damped. Every other motion token is retiring and may only lose uses (`src/clubhouse/__tests__/motion-gate.test.ts`). Nothing a tap opens overshoots: the old `(0.34, 1.3, 0.64, 1)` curve is gone, and the `--ch-*-spring-*` tokens are the iOS curve on a D-64 beat. Springs reach CSS only as sampled `linear()` strings from `chSpringCurve`, and only where the engine accelerates them; stylesheets author no `linear()`. Where it does not (WebKit before 27.3, `chLinearAccelerated` in `lib/motion.ts`), `chSpringCurve` settles on the iOS curve instead, over 2.25 / v seconds (v the release speed in progress per second), 200 to 520 ms, so it leaves at the finger's speed. That settle is a helper pending real-iPhone proof (motion audit, B1; D-list 1 and 2), not a pinned doctrine number; `?chSettle=linear` or `?chSettle=cubic` A/Bs it on a device. The press is `useChPress` (`lib/press.ts`, MOTION-AND-VISUAL 3.8): a finger's press waits 50 ms (the delay lives only there) and every press shows at least 110 ms; a button or the shared chip goes to scale 0.97 over press on `--ch-ease-out` and back over release on the iOS curve; a row, option or menu item takes the linen wash `--ch-sel` in over press and out over release on the iOS curve, and a desk row's hover is the same wash, at once. The press has depth (owner, 16 Dec 2026: "The tactile press feedback I like a lot, like the button being indented with touch and bouncing back up… any opportunities you see do em and make em buttery"): a filled key (`ui/Button`, not a ghost) and a card that opens something carry the press well (`styles/ui.css` `.ch-press-well`), an inset shade inside the face whose opacity fades in over press on `--ch-ease-out` while the face carries `data-ch-pressed` and out over release on the iOS curve, the scale's own beats; only opacity moves (never an animated box-shadow, F6), it never answers `:active`, so it waits out the 50 ms with the scale and a scroll never lights it, and the hit area never changes. A key with the well steps its elevation down while pressed (its ring only, `--ch-primary-shadow-sunk`, `--ch-btn-secondary-shadow-sunk`). A tile that opens a page (the section menu's tiles, the roster's leader cards) scales with `data-ch-press-scale=".97"` and takes the well; a full-width card (Up next, stats summary cards) takes the well alone and still never scales (CH-1606); rows, list items, tabs and links never scale (F02). A list row arrives and leaves only through `ui/ListPresence.tsx`: an insert rises 8 px over the base beat on the iOS curve, a remove shrinks to 0.96 over the quick beat and the rows around it close over the base beat (3.5). A kept keyframe lives in `styles/motion.css` (3.12). Routine first-paint staggering is retired but for the one first-view cascade below: content is visible immediately, and `shell/RouteFrame.tsx` plus `styles/shell.css` own the whole-page crossfade. Use `useChReducedMotion`: under Reduce Motion anything that travels becomes a 180 ms fade (3.11), and Animations off swaps immediately. Pushed phone screens retain their separate `PhoneScreen` transition; auth course choreography follows its own tokens and contract. What moves and can be interrupted or thrown (sheets, pushed screens, the segmented pill, a swap's incoming copy, the nav plate) rides the D-64 springs on those durations, `CH_SPRINGS` through `chSpring`/`chSpringCurve` in `lib/motion.ts`, bounce 0 (S3.1), and a released sheet finishes on the `gesture` spring (Apple's 0.5 s, bounce 0), while a released back swipe finishes from where it is in at most 525 × (1 − progress) ms on the one curve and never shorter than 35% of 525 (about 184 ms); a fast flick carries its release speed into the finish and ends sooner, down to that floor; no haptic (MOTION-AND-VISUAL 3.3). No count-ups or routine staggers, and no first-paint draw-ins on charts or graphics (Q-153) except one: a bar chart's first view in a session grows its bars from the origin the chart gives them (the par line, a zero) on the standard beat, 60 ms after their card, once per screen per session (`useFirstViewGrow`, `lib/motion-glide.ts`), never on a revisit, never for a line chart, never under Reduce Motion or Animations off, and never over bars the server drew; a window change glides the marks over the standard beat; anything else is drawn in place, and only a value that changes afterwards may move (MOTION-AND-VISUAL 3.7). One exception (owner; `docs/architecture/coachhelm-visual-playbook.md` §3): a CoachHelm chat visual that arrives in a LIVE Ask answer (`screens/coachhelm/chat/visual/CoachComposition.tsx`) rises in, block by block 80 ms apart, on the base beat, its line draws over the reveal beat and its bars grow on the base beat; decided once at mount, never under reduced motion or Animations off, never for a thread restored from history, opacity, transform and path length only, and numbers are never counted up. `ui/charts/Line.tsx` takes it only through its opt-in `drawIn`. A second (owner, "there should be an animation of your shots"): the rounds course view (`screens/rounds/track/CourseView.tsx`, `HoleMap` `play`) settles the hole in on the reveal beat as it opens, then plays the hole's shots once, each drawing along its path over the reveal beat after the last lands, a ball travelling it and the landing number popping in on the base beat; decided at mount and on a hole change, never under reduced motion or Animations off, opacity, transform and path length only, and the shot screen's own map (`frame="wide"`) never plays. A third: the completion tick, `ch-check-window` and `ch-check-ink` in `styles/motion.css`, draws over the marks beat (360 ms) on the iOS curve, once per earned commit (a round posted, a plan finished), never on a revisit. A fourth: the brand entrance plays once per app launch, in at most 1.2 s, with no overshoot and only the two curves, never under Reduce Motion or Animations off. A fifth: the Team board's hole flight (HoleMotion, `screens/coachhelm/team/**`) plays only on a real new event, never on an arrival or a revisit, and a draft flying home lands within 520 ms of the tap. A sixth (owner, 13 Dec 2026, `docs/clubhouse/team-hub/MOTION.md`): Team Hub's figures (`screens/hub/next/HubFigure.tsx`) count up once from zero on the standard beat, starting with their card, Team Hub's one named count-up; a figure that changes afterwards counts from the old value to the new over the marks beat; never under Reduce Motion (shown at once) or Animations off, and the final value is always in the label. Its cards enter with the shared first-view cascade below and its tabs crossfade (RD-011). A seventh (owner's choice, 2026-12-13, signed off 2026-12-14, `docs/clubhouse/team-stats-ledger/MOTION.md`): the team Strokes ledger (`screens/stats/ledger/**`, flag `clubhouse_team_stats_ledger`) plays once per session on its first view: its cards enter with the shared first-view cascade below; its figures (`LedgerHero.tsx`, `PillarWidget.tsx`) count up from zero on the standard beat and end on the exact figure; the trend line draws at 60 ms over 525 ms and its event pins fade in as it finishes; the gap ring fills over 360 ms; the "Where the strokes go" bars grow together from the Tour line at 60 ms over 525 ms; on the one curve, transform, opacity and stroke-dashoffset only (`CH_STATS_LEDGER` in `lib/motion.ts`); under Reduce Motion one 180 ms fade of the body, under Animations off the final frame, and the final figure is always in the label. Earned change (motion audit, decisions 2, 3 and 9): a few named widgets may move when their value changes after mount (`lib/changed-value.ts`), never on first paint, never under Reduce Motion or Animations off. A named hero figure (the team scoring average, practice hours, a player's SG total, a standing, and a player's season figures on Rounds: the scoring average, its score to par and the counted rounds, MO-3, and Run's times that a move of the rest of practice changed, PRAC-9; and the section menu’s tile figures (`shell/SectionMenu.tsx`, owner 12 Dec 2026), which also rise once from zero as the menu opens, its one named count-up, never under Reduce Motion or Animations off, `CH_SECTION_MENU` in `lib/motion.ts`) may roll its changed digits (`ui/DigitRoll.tsx`): transform only, 300 ms on the one curve, never while scrubbing, the final value always in the text; a roll is not a count-up, since each changed digit travels once from the old figure to the new. The season figures roll once per new value since the last view on this device (`persistKey`), after the new counted round has risen into its month (`screens/rounds/counted-rise.ts`). A named goal ring may fill (`stroke-dashoffset`, 360 ms, iOS curve) once per new value since the last view, and the success haptic fires only when the goal is crossed. A new live event may pulse its dot 2 to 3 times (180 ms up, 300 ms down, `.ch-pulse` in `styles/motion.css`), then rest; no infinite loop. A record shows one chip with no layout shift and no second haptic: its row is reserved, the chip fades in over the quick beat and its glyph scales 0.8 to 1 over the release beat. The full live set, pinned by `src/clubhouse/__tests__/motion-durations-pinned.test.ts`: a phone push or pop with motion on starts no view transition (the 15 Nov production audit, S4.4, S4.8), but a phone section switch from the section menu crossfades (owner, 17 Dec 2026, from his iPhone recordings: the old page returned and the new one snapped in): the menu stays up from the tap until the new address commits and the new page arrives already drawn back under it (`shell/SectionMenu.tsx`), then the old page is held until the new page, or its skeleton, is drawn and the two crossfade (`chNavCrossfades`); a desktop sidebar item and any other swap show the new page, or its route skeleton's frame, in the first frame (the skeleton's blocks follow after 150 ms), a sideways tab switch that is its own address (Practice's Plans · Drills · Groups · Templates, `chSwitchTo` in `lib/nav-motion.ts`) holds the old page and crossfades at any width, its skeleton drawing the real title, key and held tabs so they stand still, a pushed phone screen waits for its content and one painted frame before it slides and the page beneath draws back (`shell/PhoneScreen.tsx`), a filter or search change takes the rows it removes out of the layout at once (`ui/ListPresence.tsx` cut), and a drill-in pushes on the live page (`lib/nav-motion.ts`, `shell/use-route-swipe.ts`) over 525 ms on the one curve, `--ch-ease-ios`, and a tapped Back pops over 300 ms on the same curve (`--ch-dur-pop-back`, quick: an exit is shorter than its entrance), as does the browser's Back (a popstate, `playPop`), the page beneath drawing back 30% under a 0.075 black dim, the page pushed in taking no taps until it lands (E-2, `data-ch-arriving`), and each figure the row marks `data-ch-share` (a team round's score and course, a roster row's figure and coin; one per key, 2026-12-16) travels into the same figure on that page over the push, two ghosts crossfading on transform and opacity (E-6, `lib/share-morph.ts`, the Web Animations API, never a view transition; no target, plain push); a desktop page change crossfades with no gap, 120 ms out and 180 ms in together (owner decision 3, A10), Back and Forward included (E-8, `playDeskHistory`), and only a crossfade holds the route skeleton back 150 ms; Reduce Motion crossfades a page change over 180 ms; the script smooth spring settles in 592 ms (CSS has no spring durations); in the app the one loop is the working indicator, on the working beat (`--ch-dur-typing` 1200 ms, `--ch-ease-typing`), and only while work runs, with one owner exception (23 Dec 2026, CoachHelm Ask, RD-010): while a turn is thinking, two loops run on its status line, both on transform and opacity only: a darker ink passes across the words (`ch-ask-think`, `--ch-ask-dur-think` 1.8 s, linear, a moving veil over words that never move) and its dot pings (`ch-ask-ping`, `--ch-ask-dur-ping` 1.4 s); under Reduce Motion or Animations off the words stand still in the secondary ink; under Reduce Motion the working indicator is still (the signed-out auth course and onboarding keep their own loops, held by the motion ratchet, which only falls); the command palette opens in at most 100 ms with opacity and scale 0.98 to 1 only (no content motion), and closes in 180 ms, except that the desktop search, the glass panel that replaced it (13 Dec 2026, `docs/clubhouse/top-bar/MOTION.md`), opens over 320 ms (`--ch-gl-in`) and closes in the same 110, its rows still; the Stats busy dim holds off 150 ms and then holds at least 300 ms, as Ask's chat switch does (`--ch-dur-busy-delay`, `--ch-dur-busy-min`, A11); a CoachHelm view switch moves the one switch at once and shows the next view's skeleton in place of the view, its blocks after 150 ms, held at least 300 ms (`screens/coachhelm/SwitchFrame.tsx`, N13C-67); on a desk the top bar's last crumb, hidden while the page's own title is in view, comes in as that title goes under the bar, a quick-beat fade with a 4 px rise on the iOS curve, and a page that opens already scrolled shows it at once (D16, `shell/large-title.tsx` `watchCanvasScroll`). Change one only together with this text and that test.
  - An eighth (owner, 2026-12-16): after listing "Animated statistics 9/10",
    "Physics-based motion" and "Materials and lighting", Nick said
    "Alright let's get all the premium shit in there". That lifts the limits
    above (no count-ups, no line draw-ins, large surfaces never scale, S1.5's
    no lit rim) for four named things, and only these:
    - Hero figures count up once per screen per session, on the first view a
      client renders: Home's figures (`screens/home/ScoringTile.tsx`), the Stats team and player hero figures (the scoring
      average, a player's SG total) and the Rounds season figures. From 0, or
      from 90% of a decimal figure of 20 or more, from 0 over 525 ms on
      the one curve, ending exactly on the figure (`CH_HERO_COUNT` in
      `lib/motion.ts`; `lib/hero-count.ts`, `ui/HeroCount.tsx`, DigitRoll's
      `countIn`). Tabular figures under a hidden copy of the final text, so
      the width never moves; the final figure is always the accessible text.
      A figure that already rolls its changes keeps its DigitRoll roll after.
    - The main Stats trend lines and the player scoring trend draw in once
      per screen per session: the line along its length from 60 ms over
      525 ms on the one curve, its wash fading in with it and each point as
      the line reaches it (`CH_LINE_DRAW`; `useFirstViewDraw` in
      `lib/motion-glide.ts`, `ui/charts/Line.tsx`'s `firstView`).
      Stroke-dashoffset and opacity only, except the Ribbon: its stroke does
      not scale with its stretched drawing, so it only fades in, on quick
      (`data-ch-draw-quick`; RD-011: a ribbon never wipes or grows).
    - Both: never under Reduce Motion or Animations off, never on a revisit
      in the session, and never over a page the server drew. The first view
      is spent whatever happens: a server-drawn view, Reduce Motion or a
      chart with no data uses up the session's one play, so it never plays
      later. A new value mid-count shows at once; nothing rolls from it.
    - A full-width card that opens something (Home's Up next, the Stats
      summary cards) scales to 0.98 under the finger through the shared press
      (`data-ch-press-scale=".98"`, `lib/press.ts`), with its wash; this
      changes CH-1606. Rows, tabs, options and links still never scale.
    - Glass bars and sheets carry a specular top edge, one token
      (`--ch-glass-specular`: an inset 1 px highlight, lower in dark), read
      through the shared sheet shadows (`--ch-elevation-sheet`, and
      `--ch-crh-sheet-shadow` for the phone's drawn sheet) and the desk's
      frosted new-round dock, and off under Reduce Transparency. The desk's
      glass overlays already draw one (`--ch-gl-shadow`).
  - A ninth (RD-011, 2026-12-23; it replaces the Team rounds entrance of
    2026-12-17 and the Team Hub and Strokes ledger card rises): one first-view
    card cascade, the same on every screen (`lib/cascade.ts`, `CH_CASCADE`,
    `--ch-cascade-*`).
    - On a screen's first view in a session, each card on the first screenful
      rises 8 px and fades in on the standard beat (525 ms), 30 ms apart, top
      to bottom and left to right; card 6 onward goes with card 5. A chart in
      a card starts its draw 60 ms after that card (`--ch-draw-lag`); a chart
      further down draws once, when a quarter of it is on screen.
    - Never on a return, a refresh, a tab switch, a server-drawn page, after a
      push, below the first screenful, under Reduce Motion or with Animations
      off. A page that showed a placeholder has no cascade, just its one fade.
    - Everything has stopped by 705 ms, and any touch or scroll jumps to the
      final frame.
    - The section menu has no stagger. Count-ups stay on main figures only.
    - A CoachHelm live answer keeps its own entrance until Ask is restyled.
      Pinned in `motion-durations-pinned.test.ts` and `lib/__tests__/cascade.test.ts`.
  - Type is nine roles (MOTION-AND-VISUAL 4.3, Nick 15 Nov 2026), scaled by `--ch-type-k`: large title, title, headline, body, callout, footnote, caption, the hero figure (600, 44 phone and 56 desktop) and the row figure. A new rule reads a role; the numeric steps it replaces only fall (`src/clubhouse/__tests__/legacy-type-roles.test.ts`). Sizes sit on 12 steps (mot-08's 11 plus the desktop large title's 30): 11, 12, 13, 14, 15, 16, 17, 20, 22, 28, 30 and 34 px, written as `calc(N * var(--ch-type-k))` or `Npx`; weights on 400, 500, 600 and 700. Big figures of 40px and up are free. Pick the nearest step, never a half pixel. `src/clubhouse/__tests__/look-feel-pass-css.test.ts` pins it; SVG chart labels sized in drawing units are outside it.
  - Haptics follow v2 (D-70) as one map, `CH_HAPTICS` in `lib/haptics.ts`, under UI Constitution Article XX (haptics pass, 13 Dec 2026; haptics v2, second pass the same day): selection (`select`) ticks for a picker, a segment, a switch, a choice and a scrub, only when the value changed (a scrub's detents at most 12 a second, 83 ms apart, and no one-shot tick while one runs); light impact (`press`) for a primary key that commits with no outcome haptic after it (opted in with `feel="press"`: `Button` has no default feel, and a link key never plays one); `threshold` (rigid 0.75) for a threshold crossed mid-gesture (a pull passing its trigger, a swipe arming, a stepper reaching its end); `lift` (heavy 0.6) for a long press lifting a menu or a peek and a drag picked up; medium (`commit`) for a dragged item dropped and a shot logged; `snap` (rigid 0.5) for a drag snapping to a detent, a slot or an end stop (a sheet landing on its other detent, a slider's end, a calendar drop, a time line's latest mark); `settle` (soft 0.8) for a sheet dragged shut; `success` for a write the person made that landed; `warning` for a destructive action on its confirm (never as the question opens, a swipe that opens the confirm included: a confirm sheet opens silent, and a useAction with `destructive` plays the warning as the write lands) and for a write refused while offline; `error` for a write the person made that failed. Two signatures, `holed` (a hole's save landing with the ball holed) and `posted` (a round posted, with the drawn check's ink), play wherever the binary has haptics v2 (shipped on by default, 14 Dec 2026; Settings' "Signature haptics", shown with the motion lab, turns them off on a device); everywhere else they play `success`. Nothing on scroll, hover, navigation or a network drop, and silent too: opening a sheet, menu or confirm, plain taps, typing (a typing-pause check included), a clipboard copy, a form refusing a save (its inline error and focus say it), a permission's answer, a key whose write then plays its own outcome, and anything an effect or a banner draws. One haptic per moment: a touch kind plays at once as the strongest asked for in the same task and drops an equal or weaker one within 30 ms; an outcome waits a 30 ms window, takes over a touch kind still queued, plays as the strongest (error, warning, signature, success) and drops an identical outcome repeated within 150 ms. On haptics v2 (the native `helmHaptic` handler) each haptic is one fire-and-forget message to a kept, prepared generator, and a touch down prepares it (`lib/haptic-prepare.ts`); an older binary keeps @capacitor/haptics, each kind playing its `legacy` stand-in. A bare impact is banned: only `lib/haptics.ts` reaches the native bridge, and a call names a kind from the map.
  - Drill-ins and Home (owner picks MO-7, 11, 12, 13, 15 and 16; pinned with the motion set above by `src/clubhouse/__tests__/motion-durations-pinned.test.ts`): a player's stats (`?player=`) is a page of its own (`chNavPath`), so opening one from Team stats, Home or Roster pushes and its Back pops; a Settings section pushes and pops on the shell's push and pop (525 ms and 300 ms on the one curve, the list drawing back 30% under the 0.075 dim); the shared figure widens: a pushed `PhoneScreen` with `share` flies the figure its row marked over its own push (a roster row's average or strokes gained into the profile's This season), and a control holding no figure takes its card's, the first `data-ch-share` on show in the nearest `data-ch-share-scope` (Home's Open recap carries the latest round's score into the review's hero); paging Home's latest rounds slides the round 12 px the way it was paged (`ui/Swap` `kind="slide"`), and a `ui/Swap` under Reduce Motion crossfades over 180 ms on ease-out (3.11), swapping at once only with Animations off; switching Team stats' Players between Avg and SG slides only the players who changed place (`lib/use-flip-rows.ts`, the marks beat on the iOS curve).
  - No emoji and no exclamation marks.
- **Haptics:** only through `src/clubhouse/lib/haptics.ts`.
- **Phone:** iPhone only. The owner's phone board (`… - Mobile.html` in
  `design/handoff/`; v1 boards in `design/handoff/mobile/`) is the phone spec; without one, write the draft in
  `docs/clubhouse/phone/<screen>.md` first and build from it, noting in the PR
  that no owner board exists. It is never a shrunken desktop.
  Follow `docs/clubhouse/MOBILE.md`, and never commit a native config that
  points anywhere but production.
- **New design:** follow `docs/clubhouse/README.md` step by step. The
  screen checklist is `docs/clubhouse/SCREENS.md`.
- **Tracker:** `docs/clubhouse/PROGRESS.md`. Move a gate only with evidence.
  Each page also has a manifest (`config/clubhouse/pages/`), six page docs
  (layout in `docs/clubhouse/README.md`) and numbered contracts (D-60, D-68, D-69);
  after a catalog change run `node scripts/clubhouse/registry.mjs sync`.
- **Before you report work done,** run `npm run clubhouse:shots -- check` and
  `npm run clubhouse:check` (it also gates changelogs and the VERIFY
  screenshot logs, below).
- **Reviews:** when a reviewer is useful, use `clubhouse-design-reviewer`
  (`.claude/agents/clubhouse-design-reviewer.md`) against current runtime owners,
  page contracts and handoff screenshots.
  Reviewer agents are optional and risk-based.
- **Shared exemplars:** `src/clubhouse/AGENTS.md` indexes current Modal, Menu,
  Button, FormLine, Surface, PhoneScreen and route-transition owners. Follow
  their live implementations and current styles, rather than stale comments
  or unmodified handoff timings.

## Docs and screenshots in the same change

`clubhouse:check` fails a page whose implementation files changed since the
merge-base with `origin/main` (tests exempt) but which logged nothing.
It runs in CI (Static checks, full history) and reads uncommitted files too, so
a red gate can be another session's work in progress.

Log a change as a new file, never by editing a shared log: a page's entry is
`docs/clubhouse/pages/<P###-slug>/changes/<YYYY-MM-DD>-<slug>.md`, and a shared
piece (a file under `src/clubhouse/ui`, `lib` or `styles` that no page owns, or
a component several pages name) gets one entry in `docs/clubhouse/changes/`,
not one on each page. Each branch adds its own file, so parallel branches never
conflict on a log; the page `CHANGELOG.md` files keep the older history and
an edit to one still satisfies the gate.

- **Visible change:** a change file holding one entry (the `## YYYY-MM-DD`
  block in `docs/clubhouse/templates/CHANGELOG.md`), plus before and after
  screenshots.
- **Naming:** `npm run clubhouse:shots -- name --page P### --surface <kebab>
  --role coach|player|none --viewport 390 --state <kebab> --phase
  before|after|baseline|evidence` prints the path, in the local gitignored store
  `.helm/screenshots/clubhouse/<P###-slug>/<YYYY-MM-DD>/`:
  `P###__surface__role__viewport__state__phase__sha7.png`. Then
  `clubhouse:shots -- record <file> --route <route>`.
- **Log:** one row per file in the page's VERIFY.md `## Screenshots` (label =
  file name, phase, commit, what it shows). Never invent rows.
- **Screenshots go in the PR description, never in git.** A capture left in a
  scratch dir (`clubhouse:shots -- check` warns) is filed with
  `clubhouse:shots -- import <file> --page P### ...`.
- **Gallery:** `clubhouse:shots -- gallery [--page P###]` builds a local HTML
  gallery per page (before and after side by side, filter by role and
  viewport) and opens it; `record` and `import` rebuild it.
- **Links:** each PAGE.md "Related" block and `docs/clubhouse/AUDITS.md` are
  generated by `registry.mjs sync`. A new audit or plan doc is registered in
  `config/clubhouse/audits.json` first; `clubhouse:check` fails an unregistered
  one and any relative markdown link under `docs/clubhouse/` that does not resolve.
- **Behavior or state change:** also CONTRACT.md and the catalog, then
  `node scripts/clubhouse/registry.mjs sync`. A gate that moves in `PROGRESS.md`
  moves with evidence; the manifest `status` stays true.
