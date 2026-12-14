# UI Constitution check: GolfHelm Clubhouse (2026-12-12)

Scope: `src/clubhouse/**`, `src/clubhouse/styles/*.css`,
`src/app/golf/(dashboard)/dashboard/**`, plus the shared files the Clubhouse
depends on (`src/app/globals.css`, `src/app/layout.tsx`, `public/manifest.json`,
`ios/App/App/Info.plist`, `src/lib/notifications/**`, the sign-out route). Read
against `docs/design/UI_CONSTITUTION.md` Articles I-XXVI and Appendix A, with
`design/refresh/DESIGN_LANGUAGE.md` and `docs/design/taste-memory.md`.

Method: static reading of `main` at `b0a82e274defeea7059767f9aac40fbdf34e756c`
(no browser, no device, nothing run). Every Breach below was checked in code at
the cited path:line and counted with `rg`. "Covered" means an existing draft in
`/home/claude/issues/` or a row of ORIENTATION "Known issues by tab" / the
contradictions table already holds it. "New" breaches have a `CONST_*` draft.
"Not drafted" breaches are real but minor or an owner call; they are listed so
they are not lost.

Verdicts: Pass, Breach, NC (not checkable statically; "needs device" where only
a device can decide), n/a (process articles).

| Article | Rule (short) | Verdict | Evidence (b0a82e2) | Covered / New |
| --- | --- | --- | --- | --- |
| I | Text and UI contrast thresholds | NC (partial Pass) | Dark glass over white computes about 7.5:1 for `#f1ecdf` text; full sweep needs rendered pages | Contradictions table "contrast"; DARK_KEY |
| I | `prefers-contrast: more` | Pass | `tokens.css:1671` block; also `auth.css:408`, `hub.css:2248,2833`, `shell.css:3130`, `coachhelm-thread.css:110` | — |
| I | `forced-colors` | Pass | 67 rules in 47 files | — |
| II | 1.4.4 Resize text / Dynamic Type | Pass (recorded deviation) | Chrome capped at XXL, reading to AX3 (owner NA-9; `tokens.css:353-359,1763`) | — |
| II | 1.4.10 Reflow at 320 / 1.4.12 Text spacing | NC (needs run) | Needs W-run at 320 px and the text-spacing bookmarklet | — |
| II | 1.3.4 Orientation | Breach | `public/manifest.json:8` `portrait-primary`; iPhone native portrait only (`Info.plist`) while `lib/phone-query.ts:5` builds a sideways layout | New: CONST_IPAD |
| II | 2.1.4 Character key shortcuts | Breach | `shell/command/shortcuts.ts:163-190`, `CommandLayer.tsx:145-219`, `Calendar.tsx:873-876`, `LiveView.tsx:107`, `coachhelm/read/ReadPage.tsx:114`; no off switch in `Preferences.tsx` | New: CONST_KEYS |
| II | 2.2.2 Pause, stop, hide | Breach | 9 infinite loops `auth.css:204-243`; pause only on reduced motion or hidden tab (`GolfScene.tsx:121-135`) | New: CONST_LOOP |
| II | 2.4.11 Focus not obscured | NC (needs device) | Sticky bars and sheets need a keyboard pass on device | — |
| II | 2.5.7 Dragging movements | Breach (one surface) | Phone reorder `settings/phone/Reorder.tsx:37,248-258`, Move up/down only on `:focus-visible` (`base.css:212-221`). Calendar (editor) and Practice builder (`Builder.tsx:688-689`) Pass | New: CONST_DRAG |
| II | 2.5.8 Target size | Breach | Small segmented keys and small buttons | Covered: TAP; contradictions "tap target" |
| II | 3.3.8 Accessible authentication (paste, password managers) | Pass | `Input` `kind` sets autocomplete on all 8 email/password fields; no paste blocking | — |
| II | Reduce Motion honoured | Pass | 73 `prefers-reduced-motion` rules in 38 files; motion-gate ratchet | — |
| III | Minimum text size | Pass | No literal size under 11 px; smallest token `--ch-type-11` (`tokens.css:373`); one SVG `fontSize={10}` in a viewBox (`RoundZones.tsx:559`, scaled, unverified) | Contradictions "min text" |
| III | One set of type roles | Breach | Roles disagree between docs and tokens | Covered: DOCS; contradictions "type roles" |
| III | Tabular figures, balanced wrapping | Pass | `tabular-nums` 481; `text-wrap: balance/pretty` 169 | — |
| III | No all-caps labels | Pass | `text-transform: uppercase` 0 | — |
| III | Inputs at 16 px (no iOS zoom) | Pass | `controls.css:1583-1590` `max(16px, …)` | — |
| IV | Colour from tokens only | Pass | raw-colour ratchet; `tokens.css` generates DESIGN_LANGUAGE tables | — |
| IV | Dark mode keys and elevations | Breach | Dark keys and elevations | Covered: DARK_KEY; contradictions "elevations", "green heads" |
| IV | Glass only on floating navigation | Breach (owner call) | Glass on Messages menus and previews: `messages-overlays.css:11,110,352,503`, toasts `messages.css:4221`; contradicts `tokens.css:716` comment and DESIGN_LANGUAGE.md:206 ("Never behind data, sheets or menus") | Not drafted (Messages v2 spec may intend it; owner decision) |
| V | Radius steps | Pass | 1 raw radius against 1609 token uses | — |
| V | Spacing tokens | Pass | raw-space ratchet | — |
| V | Components adapt to their column | Pass | `@container` 153 rules in 34 files | — |
| V | Stable scroll width | Pass | `scrollbar-gutter` `shell.css:19` | — |
| VI | One icon family, no emoji in UI | Pass | 358 `lucide-react` imports, no other library; no emoji in UI strings | — |
| VI | Charts readable and honest | Breach | Chart issues on CoachHelm | Covered: CH_CHARTS |
| VI | Thick coloured side borders (tell) | Pass | Only `rounds.css:2992` (transparent) and `hub.css:553` (dashed) | — |
| VII | `viewport-fit=cover`, safe areas, no zoom lock | Pass (static); NC device | `layout.tsx:104-121`; `100vh` only `settings.css:833` | Needs device: safe areas, keyboard, toolbar colour |
| VII | Scroll containment | Pass | `overscroll-behavior` 55 rules | — |
| VII | Pitfall: `user-select: none` on the body | Breach | `globals.css:3534-3546` body none in the app; re-enabled only for `p`, `h1-h6`, inputs (`:3548-3563`), golf removes `span` (`:3564-3571`); Clubhouse `.selectable` 0, `user-select: text` 0 | New: CONST_SELECT |
| VII | Bottom tab bar | Breach (doc conflict) | Tab bar spec conflict | Covered: contradictions "tab bar" |
| VIII | Hover only behind a hover-capable pointer | Pass (minor) | 357 `:hover` rules, 349 inside hover media; 8 bare: `auth.css:640` (autofill), `calendar.css:531,534,537,546,4138` (past-event `:not(:hover)`, can stick after tap), `qualifiers.css:3943,4033` | Not drafted (minor) |
| VIII | Keyboard shortcuts can be turned off or remapped | Breach | as Article II 2.1.4 | New: CONST_KEYS |
| VIII | Dialog dismissal on pointer-down, visible close | Pass | `Modal.tsx:142` (backdrop pointerdown), `:168` (close button) | — |
| IX | Reduced motion | Pass | as Article II | — |
| IX | Anything over 5 s can be paused | Breach | as Article II 2.2.2 | New: CONST_LOOP |
| IX | No layout-property transitions, no ease-in, sane durations | Pass | 0 layout-property transitions; 0 `ease-in`; over 550 ms only `ch-drain 8s` timers (`coachhelm-ask-v2.css:79,1015`) | — |
| X | Empty states say what will appear and offer the action | Breach (partial) | 173 `EmptyState` calls, 94 without an action (excluding restricted/danger), 9 page-size: `PracticeHours.tsx:416`, `TeamHub.tsx:758,774`, `hub/parts.tsx:818`, `live-parts.tsx:121`, `TeamRoster.tsx:117`, `Compare.tsx:170`, `TourNotice.tsx:37`, `WhatsNew.tsx:155` | Covered in part: TOURN_EMPTY, CAL_LIST, HUB_LATEST; remainder not drafted (needs per-screen judgement) |
| X | Placeholders are not labels | Breach | Placeholder-as-label | Covered: PLACEHOLDER |
| X | Toasts long enough, pause on hover/focus, errors stay | Pass | `gesture-rules.ts:25` 5000 ms; `Toast.tsx:94-101` | — |
| X | Busy buttons keep their name | Pass | `Button.tsx:66-70,152,179` (`aria-busy`) | — |
| XI | Speed of first view | Breach | Home performance | Covered: HOME_PERF |
| XI | Core Web Vitals in the field | NC (needs field data) | — | — |
| XII | Show AI in the product's own components, not sparkle style | Breach | as Article XIII sparkles | New: CONST_SPARKLE |
| XII | Container queries, modern CSS | Pass | as Article V | — |
| XIII | Sparkles for AI (tell) | Breach | 17 uses in 12 files, 5 meanings (`Sidebar.tsx:169`, `StatsPlayer.tsx:316,394`, `ImportSchedule.tsx:457`, `Preferences.tsx:29,33`, `Welcome.tsx:30,46,213` …) | New: CONST_SPARKLE |
| XIII | Gradient text (tell) | Breach (minor) | `ui.css:1820-1835` `.ch-znbig` (`Zone.tsx:69`); `rounds.css:4071-4081` `.ch-rzpair` (`RoundReview.tsx:891`) | Not drafted (minor) |
| XIII | Meaningless stat cards, placeholder copy | NC | Needs screen-by-screen review | Covered in part: SG, SEASON |
| XIV | How to critique a screen | n/a | Process | — |
| XV | Scroll padding, font smoothing | Pass | `scroll-padding` 12, font smoothing 4 | — |
| XV | Hairlines at 3x, hitches | NC (needs device) | — | — |
| XVI | Building UI with Claude | n/a | Process | — |
| XVII | Benchmark behaviours (segmented semantics, dialog dismissal) | Pass | `Segmented.tsx:135-148` tabs/radio semantics; `Modal.tsx:142` | — |
| XVIII | Microcopy: no "successfully", "...", exclamation marks, OK/Yes/No/Submit | Pass | 0 of each in UI strings | — |
| XVIII | True minus, no "−0", em dash for no data | Pass | `lib/format.ts:6,24-29`; `lib/golf/format-to-par.ts:20-21` | — |
| XVIII | Errors: case then action, no "please", no "something went wrong" | Breach | 19 "Please" strings (onboarding 11, auth 6), 5 "Something went wrong"/"unexpected error"; `error-copy.test.ts:21` regex misses "check your internet connection" (5) | New: CONST_COPY |
| XVIII | Server-written copy (push, email) follows the same rules | Breach | `golf-message-fanout.ts:102-105` sender name falls back to email; 10 Title Case titles in `push.ts`; "Please RSVP" `:155`; hyphen minus `:172`; generic `:243-244` | New: CONST_PUSH |
| XIX | Sparkle standing in for the action (fading) | Breach | as Article XIII | New: CONST_SPARKLE |
| XIX | Clear glass everywhere (fading) | Breach (owner call) | as Article IV glass | Not drafted |
| XX | Haptics: native only, mapped, user can turn off | Pass (feel needs device) | `lib/haptics.ts` `CH_HAPTICS`, pref-gated | Needs device: haptic feel |
| XXI | Say it is AI and can be wrong; feedback on answers | Breach | 0 AI disclosures in Ask (`chat/Home.tsx:110`, `Ask.tsx:420`); only Settings (`CoachHelm.tsx:332`); no answer feedback (reads have `Corrections.tsx`) | New: CONST_AI |
| XXI | Named progress, Stop, Retry, sources | Pass | `Composer.tsx:410` "Stop generating"; Retry; `chat/parts/Sources.tsx:20` | — |
| XXII | No breakpoint on a real iPad width; medium band | Breach | `lib/phone-query.ts:5-7` split at 820/821 (iPad Air and 10th gen portrait = 820, mini = 744 get the phone); tablet tier `shell.css:4283-4290` names only 834 and 1024 | New: CONST_IPAD |
| XXII | Landscape good or locked deliberately | Breach | as Article II 1.3.4 | New: CONST_IPAD |
| XXIII | Devices list, sign out everywhere, data export, deletion disclosure | Breach | `Account.tsx:278` "Signs you out on this device." but the route signs out globally (`sign-out/route.ts:45`, `lib/sign-out.ts:28,35-41`); delete confirm `Account.tsx:321`, `AccountPhone.tsx:70` has no timeline or what is kept; no export, no devices list | New: CONST_TRUST |
| XXIII | "Who can see this" on private surfaces | Pass (Ask, player) | `chat/Home.tsx:110` "Only you and your coaches see this." | — |
| XXIII | Permissions asked in context | Breach (doc conflict) | Push permission timing | Covered: contradictions "push timing" |
| XXIII | Minors: neutral age gate, age signal | NC | Product says "College golf" (manifest); whether minors use it is an owner/legal question | — |
| XXIV | Everything outside the app (push, email, store) | Breach | as Article XVIII push; `email.ts:500` "Someone" | New: CONST_PUSH |
| XXIV | Measure with real people | n/a | Process | Covered: TRACKING |
| XXV | Numbers formatted consistently (to par, no data) | Pass | `format-to-par.ts:20-21`, `format.ts:24-29` | — |
| XXV | Strokes gained, season figures, records | Breach (covered) / Pass | SG and SEASON drafts; record labels respected (`BestCard.tsx:77`) | Covered: SG, SEASON |
| XXV | Charts on a phone | Breach | — | Covered: CH_CHARTS, CH_HEAD, CH_OPTIONF |
| XXVI | Building UI with AI | n/a | Process | — |
| App. A | Device rows (safe areas, keyboard, VoiceOver, Dynamic Type at AX sizes, 3x hairlines, glass in Safari, CWV) | NC (needs device) | — | — |

## Needs device (not decidable from source)

Safe areas and the home indicator; keyboard covering inputs and sheets; Safari
toolbar colour; scroll hitches; VoiceOver order and names; focus not obscured by
sticky bars (2.4.11); reflow at 320 px and text spacing (1.4.10, 1.4.12, need a
W-run); Dynamic Type at the largest sizes; hairlines at 3x; Core Web Vitals
field data; haptic feel; glass legibility in Safari; the CONST_SELECT and
CONST_DRAG behaviour in the native app; the CONST_IPAD layouts on a real iPad
Air.

---

## Section copied into ORIENTATION.md

## UI Constitution compliance (2026-12-12)

Static check of `main` at `b0a82e2` against `docs/design/UI_CONSTITUTION.md`,
article by article (full table: `research/constitution-check.md`). Counts are
rows in that table: Pass / Breach / Not checkable (NC). n/a = process article (4
rows, not counted).

| Article | Pass | Breach | NC | Breaches |
| --- | --- | --- | --- | --- |
| I Contrast | 2 | 0 | 1 | (contrast sweep needs rendering; DARK_KEY covers dark keys) |
| II Accessibility | 3 | 5 | 2 | #2879 (1.3.4), #2874 (2.1.4), #2880 (2.2.2), #2875 (2.5.7), #2864 (2.5.8) |
| III Typography | 4 | 1 | 0 | #2869 (type roles) |
| IV Colour, depth, materials | 1 | 2 | 0 | #2867; glass beyond navigation (owner call, no issue) |
| V Space, layout, shape | 4 | 0 | 0 | — |
| VI Icons, imagery, data | 2 | 1 | 0 | #2861 |
| VII Native feel, phone | 2 | 2 | 0 | #2881; tab bar (contradictions table) |
| VIII Native feel, desktop | 2 | 1 | 0 | #2874 |
| IX Motion | 2 | 1 | 0 | #2880 |
| X States, content, forms | 2 | 2 | 0 | #2853, #2854, #2856 (empty states, rest not filed); #2866 |
| XI Speed | 0 | 1 | 1 | #2868 |
| XII Modern trends | 1 | 1 | 0 | #2882 |
| XIII Vibe-coded tells | 0 | 2 | 1 | #2882; gradient text in two places (minor, no issue) |
| XIV Critique | — | — | — | n/a |
| XV Feel nobody audits | 1 | 0 | 1 | — |
| XVI Building with Claude | — | — | — | n/a |
| XVII Benchmark behaviour | 1 | 0 | 0 | — |
| XVIII Words and voice | 2 | 2 | 0 | #2878, #2873 |
| XIX Hot and fading | 0 | 2 | 0 | #2882; glass (owner call) |
| XX Haptics and sound | 1 | 0 | 0 | — |
| XXI AI features | 1 | 1 | 0 | #2876 |
| XXII Tablets and landscape | 0 | 2 | 0 | #2879 |
| XXIII First minute and trust | 1 | 2 | 1 | #2877; push timing (contradictions table) |
| XXIV Outside the app | 0 | 1 | 0 | #2873 (process row n/a) |
| XXV Numbers and stats | 1 | 2 | 0 | #2863, #2865, #2861, #2860, #2862 |
| XXVI Building with AI | — | — | — | n/a |
| Appendix A device rows | 0 | 0 | 1 | needs device |
| **Total** | **33** | **31** | **8** | |

Breach rows count each article where a rule fails, so one issue can appear under
two articles (for example #2874 under II and VIII). Distinct new issues from
this check: 10 (#2873, #2874, #2875, #2876, #2877, #2878, #2879, #2880, #2881,
and #2882).
Known and not filed: Messages glass beyond navigation (owner call), gradient
text in `.ch-znbig` and `.ch-rzpair`, five bare `:hover` rules in Calendar, and
94 empty states without an action that need per-screen judgement.
