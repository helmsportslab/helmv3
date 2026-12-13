# Top bar: build hand-off (desktop and iPhone)

Nick's picks from the top bar rounds on 2026-12-13, packaged for a build:

- **Desktop: option 2, Team switcher.** The top of the sidebar becomes a team
  switcher led by the brass Glyph
  ("Varsity / Demo University Golf", up-down chevron). The top bar keeps the
  sidebar toggle, the breadcrumbs, a
  centred "Search or ask CoachHelm" field with ⌘K, and the actions. It is
  designed for a wide window, not copied
  from the phone.
- **iPhone: Two groups.** Only the top bar changes. The menu button and the
  brass Glyph sit in one group on the
  left, CoachHelm and the Bell in one group on the right, and the page title
  between them. The tabs and the
  section menu built on 2026-12-12 (on `main` via #2986) stay as they are.
- **Desktop glass: search and notifications.** Opening either blurs and dims the
  whole app; the only sharp thing on
  screen is the glass panel. Nick asked for it in his words: "When you click the
  screen blurs and only thing that
  can be seen is the premium glass of those option menus for desktop." Phone
  search and the phone Bell sheet are
  not changed.

Live prototype (owner-only link):
<https://claude.ai/artifact/Ny5PWTFdTVVwMyFAje6TBy>. It has a working 1440 x 900
desktop you can open search and notifications in (⌘K, arrows, Enter, Esc,
Light/Dark, Reduce motion). A copy is in
`prototype/index.html`; it loads its pictures from `screens/` and its font from
the artifact.

Status: **ready to build, not built.** Nothing under `src/` changed. Start with
[IMPLEMENTATION-BRIEF.md](IMPLEMENTATION-BRIEF.md): build order, flags (all
off), data rules, tests and the frame
checklist.

## Read in this order

| File | What it settles |
| --- | --- |
| [IMPLEMENTATION-BRIEF.md](IMPLEMENTATION-BRIEF.md) | How to build it: order, files, flags, data contract, tests, frame checklist. |
| [SPEC.md](SPEC.md) | Desktop Team switcher, iPhone Two groups, every state of the glass search and Bell, copy, keyboard, contrast. |
| [MOTION.md](MOTION.md) | Glass in and out, page blur, Bell card slide, Reduce Motion and Reduce Transparency. |
| [PLACEMENT.md](PLACEMENT.md) | Which files in today's shell each piece goes into and what it replaces. |
| [OPEN-DECISIONS.md](OPEN-DECISIONS.md) | The sidebar call (settled) and the calls the build follows unless Nick says otherwise. |
| [components/](components/) | `HelmGlyph.tsx`, `top-bar.css` (desktop), `phone-top-bar.css`, `glass.css`, `tokens-proposed.css`. |
| [SCREENS.md](SCREENS.md) | Every rendered frame in `screens/`, what it shows. |

## What was checked and what was not

- Checked: every frame in `screens/` was rendered in WebKit (WebKitGTK) from the
  real Clubhouse preview routes on
  `main` at 58758e0 with the proposal injected, at 1440 and 1280 wide for
  desktop and 390 x 844 for iPhone, in light
  and dark, and looked at. Text contrast was measured against the worst case
  (glass over the dark green frame);
  numbers are in SPEC.md section 6. The prototype page was checked at 1440 and
  at 390 wide (no sideways scroll).
- Not checked: real Safari on a Mac, a real iPhone, Chromium (not available in
  the build sandbox), and keyboard
  focus order in the real app. In WebKitGTK `backdrop-filter` did not paint,
  which is why the spec blurs the app
  itself (SPEC.md section 4). The components have not been type-checked or run.
