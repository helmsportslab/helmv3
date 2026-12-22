# Clubhouse redesigns: implementation brief

From Nick (owner), via his Clubhouse design channel, Dec 12 2026. You are
implementing three packaged redesigns in GolfHelm (njrini99-code/helmv3). His
bar is Apple: native-feeling, calm, premium. Repo design rules must not water
these designs down. Where a rule conflicts, the package says so and the package
wins. Accessibility floors still hold (44pt targets, contrast, Reduce Motion).

## Where the packages are

All on the branch of draft PR #2980 (`gh pr checkout 2980`, docs only), next to
this file:

1. `docs/clubhouse/section-menu/`: SPEC, MOTION, components (TSX/TS + CSS; not
   type-checked), open decisions.
2. `docs/clubhouse/team-hub/`: SPEC (per tab, coach + player, file paths,
   routes, data, build order), MOTION, components, OPEN-DECISIONS,
   prototype.html, SCREENS.md.
3. `docs/clubhouse/notifications/`: SPEC (card anatomy per kind), MOTION, data
   contract, PLACEMENT, OPEN-DECISIONS, components, prototype.html, screens/
   (PNGs). `git pull` before each piece.

## Pictures

`prototype.html` in each package is the visual source of truth. Open it locally
(Chrome DevTools), screenshot at iPhone 390 and desktop 1440, light and dark,
into `/tmp/clubhouse-ref/<feature>/` before you build. Shoot your build the same
way and fix every visible difference.

## Visual language (all three)

- Solid ivory cards, ivory gradient (never plain white), fine edge, soft shadow.
- NO gloss/glass/sheen (rejected as "looks AI"). NO cards with a thick coloured
  left border.
- Forest-green "Up next" card with a brass countdown pill. Icons in filled
  forest-green squares (pale green in list rows).
- Heavier, deliberate type scale; Instrument Sans; phone body text targets 7:1
  contrast.
- Header: real helm-and-ball logo, calm green bar, floating three-line menu
  button, bell. New ship's-wheel CoachHelm icon (section menu package).
- Use the repo kit: ui/ components, --ch-* tokens, lib/motion.ts, Lucide. No new
  primitives.

## Motion (Nick's choices, keep them)

- Sheets: Slide entrance, iOS curve, no bounce, open 520 ms.
- Tiles cascade from 150 ms after open, 35 ms apart. Numbers count up over 520
  ms.
- Swipe-to-close follows the finger. Countdown digits roll. Three-line button
  morphs to X.
- Reduce Motion: everything becomes a 180 ms fade.
- Repo motion rules ban cascade + count-up; Nick overrode ("Restore and push").
  Build them; comment citing PR #2980.

## Build order

### A. Section menu

Drawer from the three-line button; replaces today's section menu.

### B. Notifications bell panel (mobile)

- Opens one card at a time. Swipe left = mark read. Swipe right = keep until 6
  AM tomorrow (stays unread and counted, under "Kept until tomorrow").
- More, or tapping the card, grows it in place to the full view. Drag down
  closes; when its content is scrolled to the top, a drag from anywhere on the
  card closes it. × / scrim / Esc also close.
- "All" opens the full list. Per-kind cards: message, event, join request, stat,
  score, form.
- Settings: rename "Recruiting updates" to "Team updates"; on/off switch per
  kind.
- Detailed cards need new server fields: write the migration, DO NOT apply it
  (needs Nick's yes). Fallback: title + body.
- Accept/Approve just open the right page for now. Briefing says "Newest N min
  ago" until the app stores bell-last-opened.

### C. Team hub, "Next up" (desktop + mobile)

- Home, Announcements, Travel, Documents, Tasks; coach and player views.
- Every empty, first-run, loading and error state, worded exactly as the package
  says.
- Tab switch: indicator slides, content slides in from the direction moved, each
  tab keeps its scroll position. In-tab: count-ups, finished items slide out.
- Defer "Remind them", Plan a trip, Assign a task (open decisions).

## How to work

- One branch per feature off main: feat/clubhouse-section-menu,
  feat/clubhouse-notifications, feat/clubhouse-team-hub. Small commits;
  type-check, lint, tests green.
- Push and open each as a DRAFT PR linking its package and PR #2980.
- Merging, migrations and deploys: AGENTS.md "Invariants". Never flip a flag
  without Nick's yes. Behind a flag is fine if the repo has the pattern.
- Find the components/routes each package replaces in today's Clubhouse; reuse
  data hooks, don't fork.
- Check each screen at 375 or 390 and desktop, light and dark. Don't test every
  iPhone size.
- Ambiguous spec: pick what's closest to the prototype, note it in the PR, keep
  going.

## Report to Nick when each PR is up

- PR link
- Side-by-side screenshots: build vs prototype at 390 and 1440
- What doesn't match yet and why
- Anything waiting on his yes (migrations, flags)
