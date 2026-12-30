# The UI Constitution

Premium, native and aesthetic apps on mobile and desktop

Dec 1, 2026 · @Nick Rini

Working on a Clubhouse screen? Start with the short version,
[DESIGN_GUIDE.md](DESIGN_GUIDE.md). This is the evidence behind it.

## Preamble

An app built fast with AI can look as premium as one built slowly by hand. This constitution says what that takes on the phone and on the desktop, why, and how to check it.

It has two kinds of article, and they carry different weight:

- **Standards** are must-meets. They come from published, testable sources (WCAG 2.2, Apple and Google platform guidelines, Core Web Vitals) and they are tested automatically wherever a machine can decide them. Contrast comes first, because nothing else matters if people cannot read the screen.
- **Craft principles** are guidance with evidence behind it. They leave room for taste: a principle says what tends to work and why, never which colour, font or radius to pick. Break one on purpose, not by accident.

Every article ends with how to check it: a tool, a measurement or a short manual test, and the engine it holds for (Playwright WebKit, real Safari, a real iPhone, or Chromium). A finding without its engine is not evidence.

Three beliefs run through all of it:

1. Legibility before beauty. Contrast, size and touch targets are not stylistic choices.
2. Restraint, plus one distinctive moment. Premium products repeat a small set of values and spend their boldness in one place.
3. Native means behaving like the platform: its gestures, its keyboard, its safe areas, its preferences. Not copying its look.

## Article I. Contrast

Everything people must read or operate meets WCAG 2.2 contrast in every theme and every state, measured on the pixels that actually paint. WCAG 2 is the blocking floor; APCA is the perceptual check, advisory until WCAG 3 settles. The September 2026 WCAG 3 draft still lists its contrast method as "to be determined" ([WCAG 3](https://w3c.github.io/wcag3/guidelines/)).

### The thresholds

| What | Floor | Source |
| --- | --- | --- |
| Body text, including placeholder text | 4.5:1 | [WCAG 1.4.3](https://www.w3.org/TR/WCAG22/#contrast-minimum) |
| Large text: 24 px and up, or 18.66 px bold and up | 3:1 | 1.4.3 |
| Controls, input borders, toggles, selected indicators, meaningful icons, chart marks, focus rings | 3:1 against adjacent colours, in every state | [1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast) |
| Focus | Visible (2.4.7); not hidden by sticky bars or the keyboard (2.4.11, AA); ideally a 2 px area changing by 3:1 (2.4.13, AAA) | [2.4.11](https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum) |
| Colour alone | A hue difference counts only with 3:1 of lightness difference; errors need a non-colour cue | [1.4.1](https://www.w3.org/TR/WCAG22/#use-of-color) |
| Exempt | Disabled controls, logos, pure decoration. Brand colours are not exempt anywhere but the logo | 1.4.3 |
| APCA, advisory | Body text Lc 75 minimum, 90 preferred; other text Lc 60; headlines Lc 45; placeholder and disabled Lc 30; below Lc 15 is invisible. Smaller and thinner text needs more | [APCA in a nutshell](https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell.html), [apca-w3](https://github.com/Myndex/apca-w3) |
| A stretch target | 7:1 for phone body text (WCAG AAA 1.4.6): read outdoors, in sunlight, on a golf course | 1.4.6 |

### The hard cases

- **Glass and blur.** Contrast depends on whatever scrolls behind. Test against worst-case backdrops (white, black, a busy photo). Glass must pass with transparency on, because Safari web pages cannot detect Reduce Transparency ([Chrome on prefers-reduced-transparency](https://developer.chrome.com/blog/css-prefers-reduced-transparency)); add a scrim or raise opacity until it does ([Apple materials](https://developer.apple.com/design/human-interface-guidelines/materials)).
- **Text on images, video and gradients.** Measure the worst part of the background, not the average; use a scrim.
- **Dark mode.** Elevate with lighter greys instead of pure black, and desaturate accents ([Material dark theme](https://m2.material.io/design/color/dark-theme.html), [Apple dark mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode)). Check both themes separately: a colour that passes on light often fails on dark.
- **States.** Hover, pressed, selected, error, focus and disabled each get measured, not just the resting state.
- **Thin weights and small sizes.** They need more contrast than the ratio suggests; this is where APCA earns its place.
- **Wide gamut.** P3 and OKLCH colours are converted to sRGB for the ratio; check the converted value ([Jon Plummer](https://jonplummer.com/2026/03/28/oklch-apca-and-wide-gamut-luminance)).
- **Charts.** Adjacent series need 3:1 against each other or a second cue (labels, patterns), and should be checked with colour-blindness simulation ([Chrome CVD](https://developer.chrome.com/docs/chromium/cvd)).

### User preferences

Respond to `prefers-contrast: more` (iOS Increase Contrast) by strengthening text, borders and separators ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-contrast)). Respect `forced-colors` (Windows High Contrast) by using system colours and keeping focus and selection visible ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors)). CSS `contrast-color()` can pick readable text for a given background ([WebKit](https://webkit.org/blog/16929/contrast-color)).

### How to test it

Computed-style checkers such as axe's `color-contrast` cannot see images, gradients, overlays, blur or opacity stacks. They report those as "incomplete", and most pipelines quietly drop them ([axe rules](https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md)). So:

1. **Measure painted pixels.** Take one screenshot as painted and one with the text hidden. Grade each text run against the 5th-percentile background, and fail hard if the 1st percentile drops below 3:1.
2. **Cover the matrix.** Both themes, every state, at rest and scrolled, phone at pixel ratio 3, and Increase Contrast on.
3. **Never drop axe's "incomplete".** Send it to a review queue.
4. **Know each engine's blind spot.** Playwright WebKit did not paint `backdrop-filter` blur in our tests (headless or headed), so test glass in Chromium with injected backdrops and confirm in real Safari or on an iPhone. WebKit matches `forced-colors` but does not force the colours, so test that in Chromium.
5. **Block on WCAG 2; report APCA.** Use APCA's size-and-weight lookup rather than one floor for every text kind.

Tools: axe-core, IBM Equal Access, Chrome DevTools' contrast and APCA readouts, [Polypane](https://polypane.app/color-contrast), [Stark](https://www.getstark.co/support/getting-started/using-the-contrast-checker), [colorjs.io](https://colorjs.io/tests/contrast).

## Article II. Accessibility and platform standards

These are the must-meets after contrast. Each has a published threshold, and most can be tested by a machine. **Decides** means automation can pass or fail it alone; **Flags** means it can only raise a finding for a person to judge.

| Standard | Requirement and threshold | Test | Machine |
| --- | --- | --- | --- |
| [WCAG 1.4.4 Resize text](https://www.w3.org/TR/WCAG22/#resize-text) + [Apple Dynamic Type](https://developer.apple.com/design/human-interface-guidelines/typography) | Text works at 200%, and at the largest iPhone text sizes, with nothing clipped or overlapping | Render at a larger root size; look for clipped text and sideways scroll | Flags |
| [1.4.10 Reflow](https://www.w3.org/TR/WCAG22/#reflow) | No sideways scroll at 320 CSS px wide | Load at 320 px; compare scrollWidth with clientWidth | Decides |
| [1.4.12 Text spacing](https://www.w3.org/TR/WCAG22/#text-spacing) | Nothing breaks at line-height 1.5, paragraph spacing 2×, letter spacing 0.12em, word spacing 0.16em | Inject that CSS, rerun the clipping checks | Decides |
| [2.5.8 Target size](https://www.w3.org/TR/WCAG22/#target-size-minimum) | Targets at least 24×24 CSS px, or spaced so a 24 px circle fits | axe `target-size` | Decides |
| [2.5.5 Target size, enhanced](https://www.w3.org/TR/WCAG22/#target-size-enhanced) + [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility) | 44×44 for touch: WCAG AAA, and Apple's default hit area | Measure every interactive box on the phone layout | Decides |
| [Apple HIG text size](https://developer.apple.com/design/human-interface-guidelines/accessibility) | No text under 11 pt; body 17 pt by default on iOS | Scan rendered font sizes | Decides |
| [2.4.7 Focus visible](https://www.w3.org/TR/WCAG22/#focus-visible) + [2.4.11 Focus not obscured](https://www.w3.org/TR/WCAG22/#focus-not-obscured-minimum) | Keyboard focus always visible, and never hidden under a sticky bar or the keyboard | Tab through every screen; check the ring exists and is on screen | Flags |
| [2.5.7 Dragging movements](https://www.w3.org/TR/WCAG22/#dragging-movements) | Every drag (reorder, swipe row, calendar) has a tap alternative | Manual: do every drag action without dragging | Manual |
| [1.3.4 Orientation](https://www.w3.org/TR/WCAG22/#orientation) | Not locked to portrait or landscape unless essential | Rotate the device | Flags |
| [2.2.2 Pause, stop, hide](https://www.w3.org/TR/WCAG22/#pause-stop-hide) + [Apple Reduce Motion](https://developer.apple.com/design/human-interface-guidelines/accessibility) | Motion lasting over 5 s can be paused; motion reduces when the user asks | Record animations with reduced motion on and off | Decides |
| [1.1.1](https://www.w3.org/TR/WCAG22/#non-text-content), [1.3.1](https://www.w3.org/TR/WCAG22/#info-and-relationships), [3.3.2](https://www.w3.org/TR/WCAG22/#labels-or-instructions), [4.1.2](https://www.w3.org/TR/WCAG22/#name-role-value) | Every control has a name, role and label; images have text alternatives | axe on every screen and state | Flags |
| [4.1.3 Status messages](https://www.w3.org/TR/WCAG22/#status-messages) | Toasts, errors and "saved" are announced without moving focus | VoiceOver pass | Manual |
| [1.3.5 Input purpose](https://www.w3.org/TR/WCAG22/#identify-input-purpose) + [3.3.8 Accessible authentication](https://www.w3.org/TR/WCAG22/#accessible-authentication-minimum) | Fields declare `autocomplete`; password managers and paste work at sign-in | Check attributes; sign in with a password manager | Decides |
| [3.2.6 Consistent help](https://www.w3.org/TR/WCAG22/#consistent-help) + [3.3.7 Redundant entry](https://www.w3.org/TR/WCAG22/#redundant-entry) | Help sits in the same place on every screen; never ask for the same thing twice in one flow | Manual walk of each flow | Manual |
| [Apple safe areas](https://developer.apple.com/design/human-interface-guidelines/layout) | Nothing important under the Dynamic Island, the notch or the home indicator | Real Safari or Simulator, both orientations | Flags (only real Safari reports the insets) |
| [Core Web Vitals](https://web.dev/articles/vitals) | LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1, all at the 75th percentile of real visits | Field data first; lab runs only flag | Flags |
| [NN/g response times](https://www.nngroup.com/articles/response-times-3-important-limits/) | Feedback within 0.1 s; a spinner from about 1 s; a progress bar past 10 s | Measure tap-to-feedback | Flags |
| iOS input zoom | Inputs at 16 px or larger, or Safari zooms the page on focus | Scan input font sizes | Decides. Long-observed Safari behaviour, but Apple does not document it |
| [Baymard line length](https://baymard.com/blog/line-length-readability) | Body text around 50–75 characters a line (WCAG 1.4.8 AAA: at most 80) | Measure rendered line lengths | Flags |
| [Baymard forms](https://baymard.com/blog/) | Visible labels, not placeholders; one column; mark both required and optional fields; inline validation | Manual form review | Manual |

Two lessons from applying this to a real product. First, make the standards block and let taste report: teams often do the opposite, blocking merges on house style while contrast and accessibility checks only warn. Second, a feature that is built but never rendered by a test drifts: large text, Increase Contrast, status messages and autocomplete are the usual casualties.

## Article III. Typography

Type is most of what a product UI paints, so a few well-tuned text styles do more for perceived quality than any other choice. Which typeface is yours to choose; how it is set is not arbitrary.

- **A small scale.** About 5–7 text styles on any one screen, each with its own size, line-height and tracking, drawn from the product's full set (Apple's iOS set has eleven) ([Material type scale](https://m3.material.io/styles/typography/type-scale-tokens), [Apple typography](https://developer.apple.com/design/human-interface-guidelines/typography)).
- **Tracking from the font's own table, in em.** It does not simply tighten as size grows. Apple's system font is tightest around 17 pt and loosens again from about 22 pt; Inter tightens steadily ([Inter dynamic metrics](https://d.rsms.me/inter-website/v3/dynmetrics/)).
- **Line-height falls as size rises:** about 1.5 for body, 1.1–1.2 for display ([Practical Typography](https://practicaltypography.com/line-spacing.html)). Layouts must survive WCAG 1.4.12's spacing overrides (a standard, Article II).
- **Measure.** Reading columns around 65 characters; Butterick allows 45–90 ([line length](https://practicaltypography.com/line-length.html)).
- **Hierarchy from one or two of size, weight and colour,** not all three at once; weights from Regular to Bold.
- **Numbers.** Tabular figures (`font-variant-numeric: tabular-nums`) for anything that updates or lines up; locale-aware formatting with [Intl.NumberFormat](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat).
- **Wrapping.** `text-wrap: balance` for headings and `pretty` for body ([WebKit](https://webkit.org/blog/16547/better-typography-with-text-wrap-pretty/)).
- **Optical sizing.** For variable fonts with an opsz axis, leave `font-optical-sizing: auto` on ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/font-optical-sizing)).
- **Minimums.** No text under 11 pt; body 17 pt by default on iOS; form fields 16 px or more on phones; never disable pinch zoom (standards, Article II).
- **Loading without a jump.** WOFF2 only, `font-display: optional` or `swap`, and a fallback sized to match with `size-adjust` ([web.dev](https://web.dev/articles/css-size-adjust), [font best practices](https://web.dev/articles/font-best-practices)).
- **Font smoothing.** `-webkit-font-smoothing` is non-standard and macOS-only; it mainly thins light text on dark backgrounds ([MDN](https://developer.mozilla.org/en/docs/Web/CSS/-webkit-font-smoothing)). Use it deliberately, not everywhere.

**How to check.** Count the distinct size and weight pairs that paint (the inventory, Article XIV). Render at the largest text size. Measure rendered line lengths. Look at 3x for kerning and weight.

## Article IV. Colour, depth and materials

Calm neutrals, one accent with a job, and depth that comes from a single light source read as premium. Contrast rules all of it (Article I).

- **Colour built perceptually.** Define palettes in OKLCH so equal steps look equal ([Evil Martians](https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl)). Name colours by role (surface, content, border, accent, danger), not by hue.
- **One accent, used sparingly; tinted neutrals.** Greys with a trace of the brand hue feel considered; pure greys feel default. A category colour is not an accent: a fixed hue that names a kind of data (Health's categories, Fitness's rings, Calendar's calendars) follows that thing everywhere, on its label, key and marks, never on a surface, and always beside its name ([Apple color](https://developer.apple.com/design/human-interface-guidelines/color)). Keep it apart from the meaning colours (good, bad, error, attention), and give each category set an owner decision.
- **Dark mode designed, not inverted.** Raised surfaces get lighter; accents get softer and less saturated ([Apple dark mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode), [Material tone-based surfaces](https://material.io/blog/tone-based-surface-color-m3)). Switch with `light-dark()` and `color-scheme` ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/light-dark)).
- **Native controls in your colours.** `accent-color` and `color-scheme` theme checkboxes, radios and scrollbars ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/accent-color)); iOS support is unverified.
- **Wide gamut on purpose.** Display P3 accents can be more vivid on modern screens ([WebKit](https://webkit.org/blog/10042/wide-gamut-color-in-css-with-display-p3/)); check their sRGB fallback for contrast.
- **Separation, in this order:** space, then fill, then a hairline, then a shadow. Each step adds noise.
- **Shadows from one light, in layers.** A tight contact shadow plus a soft ambient one, slightly tinted, as a few elevation tokens ([Vercel guidelines](https://vercel.com/design/guidelines)).
- **Glass only on navigation,** legible on its own, never on content ([Apple materials](https://developer.apple.com/design/human-interface-guidelines/materials)). iPhone Safari supports neither `prefers-reduced-transparency` nor `corner-shape`, so glass must pass contrast with no fallback ([caniuse](https://caniuse.com/mdn-css_at-rules_media_prefers-reduced-transparency)).

**How to check.** Inventory the distinct colours and shadows that paint. Screenshot both themes side by side. Grayscale test for hierarchy. Glass over a white, black and photo backdrop.

## Article V. Space, layout and shape

Grouping by space is the cheapest way to make a screen calm, and consistent corners make a product feel engineered.

- **One spacing scale.** Space inside a group about half the space between groups, so proximity does the grouping (Gestalt).
- **Density by input.** Touch rows at 44 pt or more; denser rows only where a mouse or trackpad is the input ([Apple layout](https://developer.apple.com/design/human-interface-guidelines/layout)).
- **Consistent edges.** One page inset on the phone; text, icons and row content share left edges. Align optically where geometry looks wrong (icons, play triangles, round shapes).
- **Responsive by container.** Components adapt to their container with container queries, not only to the window ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries)).
- **A small set of radii.** Few sizes, used by role ([Material corner scale](https://m3.material.io/styles/shape/corner-radius-scale)).
- **Concentric corners.** A rounded element inside a rounded container gets the outer radius minus the padding; Apple and Material both say this ([WWDC25](https://developer.apple.com/videos/play/wwdc2025/356)).
- **Capsules for pill shapes,** and squircles only as a progressive extra: `corner-shape` works in Chrome but not iPhone Safari ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/corner-shape)).
- **Hairlines at device pixels.** One device pixel looks crisp at 3x; how 0.5 px and 0.33 px borders render on iPhone is worth checking yourself, not assuming.

**How to check.** The inventory for distinct spacing and radii. A 3x screenshot for hairlines and corner nesting. Resize from 320 px to 2560 px.

## Article VI. Icons, imagery and data

One icon family, real images cropped with care, and charts with almost no chrome.

- **One icon family** with a consistent stroke and grid ([Lucide design guide](https://lucide.dev/guide/design/icon-design-guide), [SF Symbols](https://developer.apple.com/design/human-interface-guidelines/sf-symbols)). Size icons to the text's cap height (the CSS `cap` unit helps) and align them optically.
- **State by fill:** outline at rest, filled when selected. Never emoji as UI icons (Article XIII).
- **Images.** Declare an aspect ratio so nothing shifts; art-direct crops per layout with `<picture>`; serve AVIF or WebP ([MDN responsive images](https://developer.mozilla.org/en-US/docs/Web/HTML/Guides/Responsive_images), [AVIF support](https://caniuse.com/avif)); show a blurred placeholder while loading.
- **Real content.** Real photos, avatars and data beat stock illustration every time.
- **Charts in product UI.** Minimal gridlines and axes, direct labels instead of legends, consistent scales across related charts, sparklines for trends, tabular numbers, and an accessible alternative such as a table or keyboard stepping ([Apple charts](https://developer.apple.com/design/human-interface-guidelines/charts)). Series need contrast and a non-colour cue (Article I).

**How to check.** Count icon families and stroke widths in use. Look for layout shift while images load. Run the colour-blindness simulation on every chart.

## Article VII. Native feel on the phone

A web app feels native when it respects the phone's edges, keyboard, gestures and settings, not when it imitates iOS chrome. Support below is as of Safari 27.2 (stable) on 2026-12-01. Since iOS 26, any site added to the Home Screen opens as a web app, so all of this applies to every site.

| Do | How | Pitfall |
| --- | --- | --- |
| Draw to the edges, keep content inside the safe area | `viewport-fit=cover`; pad bars with `env(safe-area-inset-*)` ([WebKit](https://webkit.org/blog/7929/designing-websites-for-iphone-x/)) | Never `maximum-scale=1` or `user-scalable=no`: Android honours it, which blocks zoom and fails WCAG 1.4.4 |
| Size to the visible screen | `svh` / `dvh` instead of `100vh`; track the keyboard with `visualViewport` (or the Capacitor Keyboard plugin) | The keyboard changes neither unit |
| Colour the browser chrome on purpose | Safari 26+ ignores `theme-color` and takes its toolbar colour from the html/body background and from solid fixed bars at the edge; keep the meta tag for Android | A closed overlay left in the DOM can tint the toolbar: hide it with `display: none` |
| Real press states, no sticky hover | Wrap hover styles in `@media (hover: hover)`; give every control an `:active` state; set `-webkit-tap-highlight-color: transparent` | Hover styles that stick after a tap |
| Thumb-sized targets | 44 pt (Apple) or 48 dp (Material) recommended; 24 px is the WCAG floor | Icon buttons drawn at 24 px with no padding |
| Inputs the keyboard understands | Font at least 16 px; `inputmode`, `autocomplete`, `enterkeyhint`, `autocapitalize` | Under 16 px, iOS zooms the page on focus |
| Scroll that stays where it belongs | `overscroll-behavior: contain` on sheets and inner scrollers | `user-select: none` on the body breaks copy and VoiceOver |
| Sheets that behave like iOS | Build on `<dialog>`; animate `translate`; always show a Close button (WCAG 2.5.7); skip your own transition when `hasUAVisualTransition` is true during a swipe-back | Capacitor's web view has edge-swipe back off by default |
| Haptics | Capacitor Haptics in the app | `navigator.vibrate` never works on iOS; the hidden-switch trick reportedly stopped in iOS 26.5 (single source) |
| Honour system settings | `prefers-color-scheme`, `prefers-reduced-motion`, `prefers-contrast`, Dynamic Type via `font: -apple-system-body` or rem scaling | Safari cannot read Reduce Transparency |

**How to check.** Playwright WebKit with an iPhone profile covers layout, targets, input sizes and sideways scroll. It cannot show safe areas, the keyboard, toolbar colour, rubber-banding or haptics: use the iOS Simulator or a real iPhone for those, in both orientations and as a Home Screen app. The Home Screen status-bar inset bug ([WebKit 301994](https://bugs.webkit.org/show_bug.cgi?id=301994)) was reopened on the iOS 27 beta, so check it on each iOS release.

## Article VIII. Native feel on the desktop

On the desktop, premium means the keyboard is a first-class input, the layout uses the width, and the platform's own controls do the work. The phone layout stretched wide is the most common desktop tell.

| Do | How | Pitfall |
| --- | --- | --- |
| Visible, unobscured focus | `:focus-visible` rings; `scroll-padding` so sticky bars never cover the focused element (WCAG 2.4.11) | Safari skips links and buttons on Tab unless "Press Tab to highlight each item" is on: test with it on |
| A command palette | Cmd/Ctrl+K, opening instantly with no animation; show platform-correct shortcut symbols | Single-key shortcuts need a way to turn them off (WCAG 2.1.4) |
| Use the width | Multi-pane layouts (sidebar, list, detail) driven by container queries; cap line length near 75 characters | A centred phone column floating in white space |
| Stable scrollbars | `scrollbar-gutter: stable` | Layout jumps when content starts to scroll; test with macOS set to always show scrollbars |
| Hover that informs | Hover states on everything clickable; tooltips after a short delay, instant for the next one; never tooltips as the only label | Tooltips on touch devices |
| Right-click and drag | Context menus that match the long-press menu on the phone; drag and drop with a keyboard alternative | A custom context menu that blocks the browser's own for text |
| Platform controls | Popover and anchor positioning for menus and tooltips (Safari 26), `commandfor` buttons (Safari 26.2), customizable `<select>` (Safari 27.0), `field-sizing: content` (Safari 26.2), the native switch input, `accent-color` and `color-scheme` | Rebuilt div controls that lose keyboard and screen-reader behaviour |
| Instant navigation | The Navigation API (Safari 26.2) and View Transitions (Safari 18.0 within a page, 18.2 across pages), with reduced-motion fallbacks ([WebKit](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/)) | Animations that delay the next page |

Still coming: Safari 27.3 (beta) adds `interactive-widget`, `popover=hint`, `closedby` and Adaptive Dark Mode. Animating to `height: auto` (`interpolate-size`) is only in Safari Technology Preview. Check [WebKit's release notes](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) before relying on any of these.

**How to check.** Keyboard-only walk of every screen in Safari and Chrome; resize from 1024 to 2560 px wide; macOS scrollbars set to always show; Windows High Contrast in Chromium.

## Article IX. Motion

Premium motion is fast, comes from where things live, and can be caught mid-flight. Only two parts are standards: motion must reduce when the user asks, and anything auto-playing for over 5 s must be pausable ([WCAG 2.2.2](https://www.w3.org/TR/WCAG22/#pause-stop-hide), [Apple](https://developer.apple.com/help/app-store-connect/manage-app-accessibility/reduced-motion-evaluation-criteria)). Everything else is craft, with the leaders' values as a starting point, not a law.

| Principle | Values from the leaders |
| --- | --- |
| Every motion needs a reason: feedback, orientation or continuity; delight rarely | Nothing on actions used 100+ times a day, keyboard actions or tab switches |
| Show the press immediately | Under 100 ms; scale about 0.97 over 100–160 ms, ease-out |
| Duration grows with distance | Feedback 100–160 ms; menus 150–250 ms; toasts and list inserts about 260 ms; sheets and page pushes about 500 ms; nothing a tap starts runs past about 550 ms |
| Exits are shorter than entrances | About 0.6×: popups 180 in / 110 out; sheets 520 in / 280 out |
| Enter on a decelerating curve | Strong ease-out, or the iOS curve `cubic-bezier(0.32, 0.72, 0, 1)`. Never ease-in for UI; linear only for spinners and progress ([Material tokens](https://m3.material.io/styles/motion/easing-and-duration/tokens-specs)) |
| Springs for anything interruptible, no bounce by default | Apple's default spring: 0.5 s, bounce 0; up to 0.15 only where a gesture's momentum earns it ([WWDC23 Animate with springs](https://developer.apple.com/videos/play/wwdc2023/10158)) |
| Every animation can be interrupted, and release carries the finger's speed | Gesture velocity becomes the spring's initial velocity ([WWDC18 Designing fluid interfaces](https://developer.apple.com/videos/play/wwdc2018/803)) |
| Gestures commit on distance or speed | Sheets: 25% of height or 0.4 px/ms ([Vaul](https://vaul.emilkowal.ski)); toasts: 45 px or 0.11 px/ms ([Sonner](https://sonner.emilkowal.ski/toast)); rubber-band past an edge with coefficient about 0.55 |
| Things come from where they live | Popovers grow from their trigger starting at scale 0.96–0.97, never from 0; modals stay centred |
| Stagger sparingly | 30–60 ms steps, about 300 ms total; none on a normal page load; no parallax |
| Reduce Motion is a different design, not zero motion | A 150–200 ms crossfade instead of movement; loops stop |
| Animate only transform and opacity, and measure hitches | Hitch ratio under 5 ms/s in the lab, at most 10 ms/s in the field ([Apple hitches](https://developer.apple.com/documentation/xcode/understanding-hitches-in-your-app), [WWDC20](https://developer.apple.com/videos/play/wwdc2020/10077)) |

**On the web.** CSS `linear()` approximates a spring without JavaScript. `@starting-style` animates elements in from `display: none`, and View Transitions give shared-element continuity between screens. Composited CSS animations run at 120 Hz on ProMotion iPhones. JavaScript that moves things each frame (finger drags, JS springs) is held to 60 Hz inside an iOS app's web view, and the app cannot change that ([WebKit explainer](https://webkit.github.io/explainers/animation-frame-rate)). So prefer CSS for anything that does not track a finger.

**How to check.** Record each animation's duration, curve and properties in WebKit with Reduce Motion on and off. Flag anything animating layout properties, anything over 550 ms from a tap, and anything moving on first paint. Measure hitches on the real iPhone (Instruments, Animation Hitches): smoothness cannot be proven in a simulator.

## Article X. States, content and forms

The screens people judge a product by are rarely the happy path: they are the wait, the empty list, the error, the undo. Design every state on purpose.

**Waiting**

- Show nothing for waits under about a second; a loader appears after 150–300 ms and, once shown, stays at least 300–500 ms so it does not flash. Past 10 s, show progress and a Cancel ([NN/g response times](https://www.nngroup.com/articles/response-times-3-important-limits/), [progress indicators](https://www.nngroup.com/articles/progress-indicators/)).
- Skeletons copy the final layout. Their real job is stopping the page from jumping; evidence that they make waits feel shorter is mixed ([NN/g skeletons](https://www.nngroup.com/articles/skeleton-screens/)).
- Show the result before the server confirms, with visible rollback, a retry and protection against double submits.

**Empty, error and undo**

- Empty states say what goes here and offer the first action ([NN/g](https://www.nngroup.com/articles/empty-state-interface-design/)).
- Errors say what happened and how to fix it, keep what was typed, and offer recovery ([NN/g error messages](https://www.nngroup.com/articles/error-message-guidelines/)).
- Undo instead of confirming routine deletes. Confirm only what cannot be undone, with a specific button label such as "Delete round", not "OK" ([NN/g](https://www.nngroup.com/articles/confirmation-dialog/); WCAG 3.3.4 for legal, financial and data deletion).
- Toasts: short, one at a time or stacked, long enough to read, reachable by keyboard and announced to screen readers ([Sonner](https://sonner.emilkowal.ski/toaster), WCAG 4.1.3).

**Forms** (standards: WCAG 3.3.1, 3.3.2, 3.3.3)

- Visible labels above fields; placeholders only for examples ([NN/g](https://www.nngroup.com/articles/form-design-placeholders/)).
- One column ([Baymard](https://baymard.com/blog/avoid-multi-column-forms)).
- Validate when the user leaves a field, then on every keystroke once it is wrong: reward early, punish late. Never flag an empty field the user only passed through ([Baymard inline validation](https://baymard.com/blog/inline-form-validation)).
- On submit, move focus to the first error. Keep the button's label during submit and show progress inside it.
- Mask inputs (phone, card) only in ways that never fight typing or paste ([Baymard](https://baymard.com/research-articles/input-masking-form-field)).

**Content**

- Verbs on buttons ("Save round"), sentence case, no exclamation marks needed to sound friendly.
- Numbers, dates and currency through [Intl](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl); relative time for recent events, absolute dates on hover or tap.
- Design for worst-case data: long names, zero, huge counts, missing photos, non-Latin text. Truncate with a way to read the rest.
- Real content in every review, never lorem ipsum.

**How to check.** Throttle the network and force each state (empty, error, offline, slow, partial). Fill every form wrong, then right, with the keyboard only. Feed every list worst-case data.

## Article XI. Speed as a premium signal

Nothing reads as premium if it is slow. Speed is the one craft quality with a published standard: Core Web Vitals at the 75th percentile of real visits ([web.dev](https://web.dev/articles/vitals), [thresholds](https://web.dev/articles/defining-core-web-vitals-thresholds)).

| Metric | Good | What it feels like |
| --- | --- | --- |
| LCP, largest contentful paint | ≤ 2.5 s | When the page looks ready |
| INP, interaction to next paint | ≤ 200 ms | Whether taps feel instant ([web.dev](https://web.dev/articles/inp)) |
| CLS, cumulative layout shift | ≤ 0.1 | Whether things jump under your finger ([web.dev](https://web.dev/articles/optimize-cls)) |

- **Measure real users, split by browser.** Safari reports LCP and INP since 26.2 but not CLS ([WebKit](https://webkit.org/blog/17640/webkit-features-for-safari-26-2/), [web.dev](https://web.dev/blog/lcp-and-inp-are-now-baseline-newly-available)). Google's public field data never includes iPhone, so for an iPhone-first product you must collect your own. Whether a Capacitor app's web view reports these the same way is unverified.
- **Feedback within 100 ms** of every tap: a pressed state, even before the work finishes ([RAIL](https://web.dev/articles/rail)).
- **Instant navigation.** Prefetch likely next screens, keep the previous screen's state, and use View Transitions for continuity ([WebKit](https://webkit.org/blog/16967/two-lines-of-cross-document-view-transitions-code-you-can-use-on-every-website-today)). Never let an animation delay the next screen.
- **No jumps.** Reserve space for images, embeds and late-arriving data; match fallback font metrics.
- **Animate only transform and opacity.** On iPhone those run at 120 Hz; JavaScript-driven animation is held to 60 Hz by default ([WebKit explainer](https://webkit.github.io/explainers/animation-frame-rate)).
- **The Doherty threshold is often misquoted.** The 1982 paper does not say "400 ms"; its data runs from 3 s down to 0.3 s ([Laws of UX](https://lawsofux.com/doherty-threshold/)). Faster is better; there is no magic number below 100 ms feedback.

**How to check.** Field data per browser first. In the lab, throttle CPU and network, record a trace, and look for long tasks over 50 ms during taps. On the iPhone, Web Inspector's Timelines show frame drops.

## Article XII. Modern trends, 2025–2026

What lasts is structure, restraint and motion that responds to the hand; what dates is effect for its own sake. The clearest signal came from Apple itself: after Liquid Glass launched ([Apple](https://www.apple.com/newsroom/2025/06/apple-introduces-a-delightful-and-elegant-new-software-design/), [WWDC25](https://developer.apple.com/videos/play/wwdc2025/219/)), NN/g's critique "Liquid Glass Is Cracked" became its most-read article of 2025 ([NN/g](https://www.nngroup.com/articles/liquid-glass/), [top articles](https://www.nngroup.com/articles/top-articles-2025/)). iOS 26.1 added a Clear/Tinted setting, and iOS 27 added a transparency control and solid bars when content scrolls beneath. Keep what Apple kept.

| Verdict | Trends |
| --- | --- |
| **Durable** | Hierarchy from layout, grouping and size, not decoration. Floating navigation over content; never glass on glass; colour in content; one tinted primary action per screen. Concentric corners, capsule buttons, few radius sizes. OKLCH colour scales; calm neutrals with one accent; dark mode as an equal. Tabular numbers, tracking by size, balanced line wrapping. Interruptible springs, page transitions, native haptics, full reduced-motion support. Desktop: sidebar, list, detail pane and a Cmd+K palette ([Linear](https://linear.app/now/behind-the-latest-design-refresh), [Raycast](https://www.raycast.com/blog/the-new-raycast)). Phone: tab bar and sheets |
| **Use with care** | Frosted bars (the fill alone must pass contrast). Very vivid wide-gamut accents. Very large corners. High density. Serif display pairings. Scroll-triggered reveals ([WebKit](https://webkit.org/blog/17101/a-guide-to-scroll-driven-animations-with-just-css/)). Live 3D or WebGL. AI-generated layouts ([NN/g on generative UI](https://www.nngroup.com/articles/generative-ui/)). Film grain |
| **Dating fast** | Clear, refracting glass everywhere. AI sparkles and purple glow gradients. Gradient-mesh backgrounds. Bento grids as the default landing page. Constant wiggle and pulse. Custom cursors in product UI. Typewriter effects slower than the model |

**Sports and fitness apps** have converged on one to three hero scores that open into detail, a "what to focus on next" insight, and big glanceable screens for use mid-activity ([Whoop](https://www.whoop.com/thelocker/the-all-new-whoop-home-screen), [Oura](https://ouraring.com/blog/new-oura-app-experience/), [Strava](https://the5krunner.com/2025/07/16/strava-app-redesign/), [Arccos](https://support.arccosgolf.com/hc/en-us/articles/50224434519700-What-s-New-in-the-Arccos-App)). Arccos's own help centre has an article titled "The New App Feels Overwhelming, Where Do I Start": density is a risk even for the leaders.

**AI interfaces:** stream answers without making the layout jump, show what the agent is doing, and propose-then-confirm anything with side effects. Show AI work in the product's own components rather than a separate sparkle-branded style.

**Cautions for the web:**

1. Many trend demos only work in Chrome: SVG-filter refraction glass, true squircles ([corner-shape](https://caniuse.com/mdn-css_properties_corner-shape_squircle)) and [prefers-reduced-transparency](https://caniuse.com/mdn-css_at-rules_media_prefers-reduced-transparency). Check Safari before adopting.
2. Text on glass cannot be signed off once: its contrast changes with what scrolls behind (Article I).
3. Safari cannot read iOS's Reduce Transparency setting, so default glass must be legible without it; an app shell can pass it in from native code.
4. Blur costs scroll smoothness on iPhone: one or two glass layers at most, and never animate the blur.
5. AI-styled UI dates fastest of all.

Google's Material 3 Expressive research claims are Google's own, with Google's caveats ([Google](https://design.google/library/expressive-material-design-google-research)).

## Article XIII. The tells of vibe-coded UI

An app looks AI-made when its choices are defaults nobody decided, not because of any one style. Banned-style lists go stale: by 2026 the "anti-slop" look of cream backgrounds, serif headlines and orange accents had become a recognised AI tell itself ([Jim Nielsen](https://blog.jim-nielsen.com/2026/ai-aesthetic/)). In a 2026 scan of about 1,500 Show HN sites, 22% showed four or more AI patterns ([Adrian Krebs](https://www.adriankrebs.ch/blog/design-slop/)). So the test for any choice is: was it decided, written down and applied consistently?

| Tell | Why it reads cheap | Instead |
| --- | --- | --- |
| Purple-to-blue gradients | The framework's default indigo, unchosen ([dev.to](https://dev.to/alanwest/why-every-ai-built-website-looks-the-same-blame-tailwinds-indigo-500-3h2p)) | Give each colour a job; one accent, used sparingly |
| Gradient text | Decoration standing in for hierarchy; often fails contrast | Solid text; emphasis from size, weight and position |
| Inter, big rounded corners and heavy shadows everywhere | The stock component-kit look | A recorded type decision; radius and shadow scales chosen on purpose; layered shadows and nested radii that match ([Vercel](https://vercel.com/design/guidelines)) |
| Emoji as icons | Inconsistent weight, colour and alignment across platforms | One icon family, optically aligned to the text |
| Glass everywhere | Translucency with nothing behind it to reveal; hurts legibility | Use it only where layers really overlap (Article IV) |
| Centred hero, three identical cards, stat banner | The most common template on the web | Real product UI or data and one specific claim; vary the rhythm |
| Borders around everything, cards inside cards, coloured edge stripes | Noise that competes with content | Group with space first: "structure should be felt not seen" ([Linear](https://linear.app/now/how-we-redesigned-the-linear-ui)) |
| Badges and all-caps labels on everything | Every label shouts, so none is heard | [Labels are a last resort](https://www.refactoringui.com/previews/labels-are-a-last-resort) |
| Low-contrast grey body text | Looks refined in a mockup, unreadable in sunlight | Treat it as a bug (Article I) |
| Spacing that is random, or identical everywhere | No grouping, so no meaning | One scale, varied on purpose |
| Everything the same visual weight | The eye has nowhere to land | One primary action per screen |
| Sparkles for AI, stock art, placeholder copy, meaningless stat cards | Says "generated" before the user reads a word ([dev.to](https://dev.to/mrmatthogg/wherein-i-find-myself-concerned-about-sparkles-h63)) | Name the actual action; real data with context |

**Why it matters, from research.** People judge a page's visual appeal in about 50 ms ([Lindgaard et al. 2006](https://api.crossref.org/works/10.1080%2F01449290500330448)). Low visual complexity plus a layout typical of its category is rated most appealing ([Tuch et al. 2012](https://research.google/pubs/pub38315/); [Reinecke et al. 2013](https://kgajos.seas.harvard.edu/papers/reinecke13aesthetics.pdf)). Beauty raises perceived usability and credibility ([Kurosu & Kashimura 1995](https://chi1995.chistatic.hosting.acm.org/proceedings/shortppr/mk_bdy.htm); [Tractinsky et al. 2000](https://academic.oup.com/iwc/article-abstract/13/2/127/898608); [Stanford/Consumer WebWatch](https://advocacy.consumerreports.org/research/how-do-people-evaluate-a-web-sites-credibility)). But poor usability lowers perceived beauty, and beauty does not rescue it ([Tuch, Roth et al. 2012](https://research.google/pubs/is-beautiful-really-usable-toward-understanding-the-relation-between-usability-aesthetics-and-affect-in-hci/)). Easy-to-process, conventional designs feel good ([Reber et al. 2004](https://pages.ucsd.edu/~pwinkielman/reber-schwarz-winkielman-beauty-PSPR-2004.pdf); [Jakob's law](https://lawsofux.com/jakobs-law/)). Craftsmanship is a measured part of perceived beauty ([Moshagen & Thielsch 2010](https://www.uni-muenster.de/OWMS/uploads/drafts_thielsch/pdf/moshagen_2010.pdf)): the closest thing research has to a definition of premium.

**What practitioners mean by premium:** restraint, one distinctive brand moment, consistency as a system, every state designed, speed and interruptibility, honest materials ([Rauno Freiberg](https://rauno.me/craft/interaction-design), [Emil Kowalski](https://emilkowal.ski/ui/developing-taste), [Linear](https://linear.app/now/behind-the-latest-design-refresh), [Dieter Rams](https://www.vitsoe.com/us/about/good-design), [Apple WWDC26 "Principles of great design"](https://developer.apple.com/videos/play/wwdc2026/250/)).

## Article XIV. How to critique a screen

Run these in order on any screen, phone first and then desktop. They judge without prescribing a style, and a builder or an AI agent can run every one.

1. **Five seconds.** Show the screen for five seconds, hide it, and write what it is for and what to do next. If you cannot, the hierarchy failed ([NN/g](https://www.nngroup.com/articles/testing-visual-design/)).
2. **Blur.** Blur or squint. The primary action and the main content should still stand out, and groups should still read as groups ([NN/g squint test](https://www.nngroup.com/videos/squint-test/)).
3. **Grayscale.** Remove colour. If the hierarchy collapses, colour was doing the work of size, weight and space, and colour-blind users lose it too.
4. **1x versus 3x.** Look at a device-pixel screenshot at 100%, then zoomed. Hairlines, icon alignment, text rendering and shadow edges show their quality only at 3x.
5. **Worst-case content.** Long names, one-letter names, zero items, ten thousand items, missing photos, non-Latin text, the largest text size. Premium layouts survive their worst day.
6. **Side by side.** Put the screen next to the best app in its category at the same size (Apple Design Award winners for native feel; [Mobbin](https://mobbin.com/blog/mobbin-vs-refero) for shipped flows). Name three differences; fix the one that matters most.
7. **Remove one thing.** Delete one border, badge, colour or line of copy. If nothing is lost, leave it deleted.
8. **Inventory.** Count the distinct type sizes, colours, radii and shadows that actually paint. Not a pass or fail: a large count is a question, not a verdict.
9. **Was it decided?** For each typeface, colour, radius and motion, can someone say why? An unexplained default is the most common tell (Article XIII).
10. **Feel.** On the real device: tap everything, scroll fast, rotate, switch on dark mode, larger text, Reduce Motion and Increase Contrast. Smoothness can only be judged here.

Record findings with the screen, the state, the engine and a screenshot. A finding without its engine is not evidence.

## Article XV. The feel nobody audits

The moments that decide whether an app feels solid are rarely on a design board: the launch, a weak signal, the keyboard, content shifting after load, a notification. Most teams test none of them. Each item below has a way to measure it. Engines: W Playwright WebKit, S Safari or Simulator, D real iPhone, C Chromium.

| Factor | What goes wrong | How to measure |
| --- | --- | --- |
| Weak or half-working network | Saves hang with no timeout; the offline view only shows when the phone says it is offline, not when data is merely slow | W: delay and drop requests; S/D: Network Link Conditioner on real journeys |
| Tab and drill-in latency | Every switch waits on the server | p75 per route from field data, with a budget and an alert; S for tap latency; D timelines |
| Cold start | Wrong status-bar colour until the app hydrates; launch screen in the wrong theme; font swap after the splash; a deep link painting Home first | S: Simulator launch recorded on video; D: Instruments App Launch |
| Content jumping after load | Refreshes and realtime inserts move content under the finger; Safari reports no layout-shift data, so iPhone users' jumps are invisible | W: track the on-screen element's position across a forced refresh |
| The iPhone keyboard | Inputs hidden, docks snapping while the keyboard slides, configuration that silently does nothing | S: Simulator; D: a scripted keyboard pass |
| Notifications | Wrong design system's toast in-app, Title Case or placeholder copy, stale or missing badge, no grouping by thread | Copy lint; S: `simctl push`; D: real push |
| Long sessions | Memory growth until iOS kills the web process and in-progress work is lost | C: heap snapshots; S: memory timeline; D: Xcode memory gauge |
| Back and scroll restoration | Back lands at the top of a long list | W: scroll, drill in, go back, compare position |
| Drafts surviving a switch or kill | Typed work lost | W journey; static scan for forms with no draft |
| Battery and heat | Many blur layers and animations that never stop | W: gate that nothing animates at rest; D: Instruments Energy |
| Data waterfalls | Sequential database round-trips on page load | Count sequential read waves per route, with a nightly budget |
| Foreign UI leaking in | Another design system's toast, a manifest colour that mismatches the app, wrong status-bar glyphs on the Home Screen | Static test; W screenshot; S Home Screen launch |

The lesson: test the journey in the conditions people actually use it in. For a golf app, that means one hand, sunlight and one bar of signal on the course.

## Article XVI. Building UI with Claude

Claude's UI goes generic when it works blind and grades itself. It gets markedly better when it renders, looks with an outside signal, and chooses between real alternatives.

**Why it goes generic**

- **It samples the middle of the web.** Anthropic calls this distributional convergence: without direction, a model lands on the safe choices that dominate its training data ([Anthropic](https://claude.com/blog/improving-frontend-design-through-skills), [cookbook](https://platform.claude.com/cookbook/coding-prompting-for-frontend-aesthetics)).
- **Bans just move the default.** "Avoid a generic look" mostly trades one house style for another; Anthropic's own prompting guide names the new one (cream, serif display, terracotta accent) ([prompting guide](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5)). What works: name specific patterns to avoid, give a concrete alternative, or ask for several directions and pick one.
- **It praises its own work.** Anthropic's harness study found agents confidently praising mediocre design ([Anthropic engineering](https://www.anthropic.com/engineering/harness-design-long-running-apps)). General vision models rank design quality near chance. Self-revision without an outside signal barely helps.

**What fixes it**

1. **Render, look, fix, with an outside signal.** Screenshots in the target engine, layout and contrast probes, and keeping the best round rather than the last. In one study this roughly doubled accuracy ([WebGen-Agent, ICLR 2026](https://proceedings.iclr.cc/paper_files/paper/2026/file/86c408308bec72ecce4d86edf243634c-Paper-Conference.pdf)). Cap it at about three rounds.
2. **A design brief and recorded decisions.** The aesthetic direction, tokens and components go in as hard context, plus a decisions file the model reads every time ([Claude Code best practices](https://code.claude.com/docs/en/best-practices)).
3. **References, side by side.** A library of best-in-class screens at 3x, and the current screen next to them in every critique.
4. **Divergent options, chosen from renders.** Several structurally different directions on the real route with real data; a person chooses from screenshots.
5. **An independent critic with a rubric** (this constitution's critique method, Article XIV), calibrated on screens a person has already graded.
6. **One source of taste.** A single UI skill carrying these principles. Dozens of installed design skills prescribing different aesthetics fight each other and the product's own system.
7. **Gates only for standards.** Contrast, targets, axe and clipping block; taste is reported as an inventory and a critique ([Emil Kowalski on agents with taste](https://emilkowal.ski/ui/agents-with-taste)).
8. **Record the owner's verdicts.** Every accepted or rejected direction goes into a taste memory the next run reads.

**Known failure modes to check for:** CSS that does not work in Safari, desktop-first layouts, over-animation, card soup, missing states, "looks great" without having looked, and long files edited past the model's view.

## Article XVII. Benchmark behaviour, not looks

Copying a component library's look is easy; its behaviour is where it earns its reputation. When you compare your components with the best, compare what they do under a finger, a keyboard and a screen reader before you compare pixels.

| Component | What the best do | Reference |
| --- | --- | --- |
| Phone navigation | GolfHelm: the section menu, no bottom tab bar (Nick, 13 Dec 2026). Elsewhere: a bottom tab bar for top-level sections, reachable one-handed | [Apple tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [Material navigation bar](https://m3.material.io/components/navigation-bar/overview) |
| Buttons while busy | Stay focusable and announce "busy", so keyboard and VoiceOver users keep their place | [React Aria Button](https://react-aria.adobe.com/Button), [Geist](https://vercel.com/geist/button) |
| Menus | Disabled items are focusable or skipped consistently; arrow keys never get stuck | [React Aria Menu](https://react-aria.adobe.com/Menu), [Ariakit](https://ariakit.org/reference/focusable) |
| Toasts | A labelled region reachable by a shortcut; at least 5 s; the timer pauses on hover, focus and when the page is hidden | [React Aria Toast](https://react-aria.adobe.com/Toast), [Sonner](https://sonner.emilkowal.ski/toast) |
| Sheets | Medium and large detents; drag follows the finger; dismiss on distance or velocity | [Apple sheets](https://developer.apple.com/design/human-interface-guidelines/sheets), [Vaul](https://vaul.emilkowal.ski) |
| Dialogs | Outside dismissal decided on pointer-down, so a text selection dragged onto the backdrop does not close it | [Radix Dialog](https://www.radix-ui.com/primitives/docs/components/dialog) |
| Live announcements | One polite region; `role="log"` for chat | [MDN ARIA live regions](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions) |
| Segmented controls | Tabs semantics when they swap a panel, radio semantics when they set a value | [Apple](https://developer.apple.com/design/human-interface-guidelines/segmented-controls), [Material](https://m3.material.io/components/segmented-buttons/guidelines) |
| Press feedback | Native touch timing: highlight on press, cancel on scroll, no hover stickiness | [React Aria usePress](https://react-aria.adobe.com/usePress) |
| Loading | Show nothing for a fast load, then a skeleton that stays long enough not to flash; reveal and fail per section, not per page | [Apple loading](https://developer.apple.com/design/human-interface-guidelines/loading) |
| Charts | Keyboard stepping through points, a table alternative, uncertainty shown honestly | [Apple charts](https://developer.apple.com/design/human-interface-guidelines/charts) |
| Context actions | Right-click, Shift+F10, long press and a phone sheet all reach one menu | [Apple context menus](https://developer.apple.com/design/human-interface-guidelines/context-menus) |

Smaller details the best get right: one long-press duration across the app, help text that stays visible beside an error, indeterminate checkboxes, truncated text readable on touch, and CSS that works right to left.

**How to check.** For each component: tab to it, use it with arrow keys, use it with VoiceOver, interrupt it mid-animation, and make it busy. Record what happens next to the reference.

## Article XVIII. Words, voice and formatting

Premium copy is specific, short and calm. Words cost nothing to fix and are judged on every screen, so they are the cheapest premium signal there is.

**Microcopy (Standard).**

- **Buttons are verbs that name the result** ("Delete drill", not "OK" or "Submit"), and the verb stays the same through the flow ([Apple Writing](https://developer.apple.com/design/human-interface-guidelines/writing), [Apple Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [NN/g](https://www.nngroup.com/articles/confirmation-dialog/)).
- **Errors say what happened, then what to do,** next to the cause, keeping the input, without blame, "please", "invalid" or "oops" ([WCAG 3.3.1, 3.3.3](https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion), [NN/g](https://www.nngroup.com/articles/error-message-guidelines/), [GOV.UK](https://design-system.service.gov.uk/components/error-message/), [Polaris](https://polaris-react.shopify.com/content/error-messages)). Replace "Something went wrong" with the case: "You're offline. Your changes will save when you reconnect."
- **Confirm only the serious and irreversible,** name the object and the consequence ("Delete invoice #2466? This can't be undone."), and offer Undo instead of a dialog for everything else ([Apple Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts), [Material](https://m3.material.io/foundations/content-design/style-guide/ux-writing-best-practices)).
- **Success is a noun and a past-tense verb** ("Round saved"), no "successfully", no exclamation mark.
- **Empty states say what will appear and offer one action** ([Apple Writing](https://developer.apple.com/design/human-interface-guidelines/writing)).

**Voice and tone.** Voice is constant; tone moves with the moment ([Mailchimp](https://styleguide.mailchimp.com/voice-and-tone/)). In NN/g's study, trustworthiness explained 52% of willingness to recommend and friendliness only 8% more; a playful tone in a serious context lowered trust ([NN/g](https://www.nngroup.com/articles/tone-voice-users/)). So: conversational in structure, serious in substance. Quiet for errors, money, deletion and permissions; a little warmth for first-run and real milestones; never jokes in notifications. The best fitness brands speak about the person's data and say nothing when nothing warrants it.

**Capitalisation: pick one per element type.** Material, GOV.UK and Polaris use sentence case everywhere; Apple uses title case for buttons, alert buttons and notification titles. Apple's own Writing page says to choose a style per element type and keep it. Mixing styles within one element type is the only indefensible choice.

**Glyphs and numbers.**

- The true minus (−) for negatives, an en dash for ranges ("5–10"), the ellipsis character (…), curly quotes and apostrophes, a space before units with no plural abbreviations ("152 yd", "4 lb").
- Round once, at the printed precision, and decide colour and sign from the printed value: never "−0.0". Sign the deltas, not the absolutes. Use one precision for things compared side by side.
- Let `Intl` do the work: `signDisplay: 'exceptZero'`, `style: 'unit'`, `formatRange`, `RelativeTimeFormat` with `numeric: 'auto'`, `PluralRules`, `ListFormat` ([MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl)). One catch: in US English it prints a hyphen for negatives, so swap the `minusSign` part from `formatToParts`.
- No numeric-only dates and no ordinals ("June 1"); add the year when it isn't this year; "Yesterday" means the calendar day. In notifications, name the weekday rather than "today": about 20% of people read them on a later day ([Material](https://m3.material.io/foundations/content-design/notifications)).
- Give sports figures a spoken form: "+3" and "E" should read as "3 over par" and "even par".

**Notifications and email.** Short informative titles with no app name and no niceties; full sentences in the body; never truncate by hand; group by thread; Time Sensitive only for things happening within the hour ([Apple](https://developer.apple.com/design/human-interface-guidelines/notifications)). Email subjects front-load the content in about 40 characters ([NN/g](https://www.nngroup.com/articles/email-subject-lines/)).

**Names.** Name what you know and never invent: "Your coach" or "A teammate" beats "Someone", and an email address or ID must never reach a lock screen. Don't parse surnames from the last word of a name.

**AI-copy tells.** "Unlock", "Seamless", "Elevate", "Supercharge", "Welcome to X", emoji in buttons, stacked exclamation marks, title-case everything. Em-dash overuse is now a *fading* tell: Wikipedia files it as historical, and newer models over-use short sentences instead ([Wikipedia](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing)). The durable rule beneath every list: replace the adjective with the mechanism, the number or the constraint.

**How to check.** A string lint over UI *and* server-written copy (push, email, errors) for "Something went wrong", "Invalid", "Please" in errors, OK/Yes/No buttons, straight quotes, "...", a hyphen before a figure, "−0.0" and emoji in labels. [Vale](https://vale.sh/docs/) for a project style and banned terms, alex for inconsiderate wording, a reading-level check on help text ([WCAG 3.1.5](https://www.w3.org/WAI/WCAG22/Understanding/reading-level)), table tests for every number formatter, and snapshot tests of every push with optional fields missing. Then read it aloud, and again with VoiceOver.

## Article XIX. What's hot in late 2026, and what's fading

Article XII covers the lasting trends. This article is the December 2026 snapshot: what changed in the last year, what is winning, and what now looks dated. Each trend is marked **durable** (rooted in platform direction, research or a shipped standard) or **fashion** (likely to read as "2025–26" within two years).

**Where the platforms went.** Apple kept Liquid Glass but spent the year making it more legible: a tinted option (26.1), a solid Lock Screen clock (26.2), Reduce Bright Effects (26.4), and in iOS 27 a clear-to-tinted slider that defaults to the middle, plus toolbars that firm up when content scrolls under them ([MacRumors](https://www.macrumors.com/2026/06/10/how-liquid-glass-is-changing-in-ios-27/), [Six Colors](https://sixcolors.com/post/2026/09/ios-27-review-little-things-mean-a-lot/)). macOS 27 dropped most menu icons and brought back edge-to-edge sidebars ([Six Colors](https://sixcolors.com/post/2026/09/macos-27-golden-gate-review-bridging-the-tahoe-gap/)). On the web, same-document View Transitions are now in every major browser ([web.dev](https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available)). In AI, MCP Apps became the shared standard for interactive UI inside chat ([MCP blog](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/)).

**What's winning.** The 2026 Apple Design Award for visuals went to Tide Guide, for custom chart animation that explains the data; the Inclusivity award praised Dynamic Type and Increase Contrast done properly ([Apple](https://www.apple.com/newsroom/2026/06/apple-reveals-winners-of-the-2026-apple-design-awards/)).

| Trend | Verdict | Risk |
| --- | --- | --- |
| Translucent navigation layer only, user-tunable, opaque by default | Durable | Legibility without a fallback |
| Toolbars that firm up under scrolling content | Durable | Improves legibility |
| Maximal clear, refractive glass | Fashion, fading | Legibility; refraction is Chromium-only on the web |
| Animated symbols (draw on, variable progress, replace) | Durable, a system API ([WWDC25](https://developer.apple.com/videos/play/wwdc2025/337/)) | Must respect Reduce Motion |
| Custom chart animation as the hero visual | Durable when it explains data | Needs a table or text alternative |
| One daily score with a plain-language verb and its drivers | Durable | Colour must not be the only cue |
| Live Activities and Lock Screen glances for live sport | Durable, a platform API ([Apple Sports golf](https://www.apple.com/newsroom/2026/02/apple-sports-adds-golf-to-its-lineup/)) | Battery if updated too often |
| View Transitions for list-to-detail morphs | Durable | Needs a reduced-motion path |
| Springs with little or no bounce | Durable; bouncy springs are fashion | Low |
| Command palette on desktop | Durable | Low |
| Inline AI in the product's own components, with visible status | Durable | Live regions and focus order |
| Generative UI assembled per prompt ([Google Research](https://research.google/blog/generative-ui-a-rich-custom-visual-interactive-user-experience-for-any-prompt/)) | Emerging; durable only if constrained to a component set | Unpredictable layout and latency |
| OKLCH colour scales ([shadcn](https://ui.shadcn.com/docs/tailwind-v4)) | Durable | Check contrast on the clamped sRGB value |
| Warm or tinted neutrals with one accent | Pattern durable; the specific tint is fashion | Low |
| Big editorial titles in heavy sans | Durable as hierarchy; giant serifs are fashion | Must reflow at large text sizes |
| Grain, noise and live shaders | Fashion | Performance and banding |
| Bento grids | Durable for a real dashboard; fashion as a feature-list template | Reading order |

**What reads as dated now.** Purple-to-blue AI gradients and glow borders; Inter with large radii and big shadows used without a decision; the sparkle icon standing in for the action (NN/g found its meaning "widely and wildly varied" ([NN/g](https://www.nngroup.com/articles/ai-sparkles-icon-problem/)); label the action instead); clear glass with no fallback; an icon on every menu row; emoji headers; bouncy ambient motion; and typewriter streaming slower than the model. Most of this list rests on practitioner opinion; only the sparkle and glass-legibility findings are measured. Watch the next one too: the cream, serif and terracotta "anti-slop" look became a default in 2025–26, so it is the next look to date.

**Sports and fitness.** The best apps now pair a number with a verb (Apple Health's 0–10 Readiness with "Go For It", in beta as of December 2026 ([Apple](https://apple.com/newsroom/2026/09/apple-advances-health-and-fitness-capabilities-using-apple-intelligence/))), show what drives a score, split today from the long term, put the glance on the Lock Screen and Watch, offer a simpler view because full dashboards overwhelmed people (Garmin's opt-in "Essentials"), and keep AI narrative anchored to the numbers.

**How to adopt a trend without dating the product.**

1. Platform-owned layers (materials, symbols, Live Activities, View Transitions, Dynamic Type) age with the OS, which is good. Brand-owned layers (gradients, display fonts, grain, 3D) age on their own clock.
2. Adopt mechanisms, not looks: the slider, the opaque fallback and the firming toolbar from Liquid Glass, not the refraction.
3. Put every trend behind a token so it can be retuned when fashion turns.
4. Ship the fallback first. Apple's year shows the fallback becomes the default.
5. Spend novelty in one place, the signature moment, and keep the rest native and quiet.
6. Label, don't decorate.
7. Test a trend on the worst real screen (dense data, empty state, sunlight, largest text), not the hero shot.
8. Record why a look was chosen, so a later reviewer can tell a decision from a default.
9. Re-audit against the platform every year.

## Article XX. Haptics and sound

On a phone, touch and sound are part of the interface. Premium apps use them rarely and always with meaning.

- **Each haptic has a meaning (Standard).** iOS offers three families: *notification* (success, warning, error), *impact* (a physical collision, light to heavy) and *selection* (a value is changing). Use each only for its documented meaning, keep the mapping consistent, time it with what the eye sees, avoid overuse, and offer a way to turn them off ([Apple Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics)). Standard switches, sliders and pickers already play them.
- **Where premium apps use them:** picker and slider detents (selection); success or failure of a real write (notification, once); a confirmed destructive action (warning, on confirm, not when the dialog opens); pull-to-refresh passing its threshold and a sheet settling (one light impact). Not on every button, and never while typing.
- **The web has almost none on iPhone.** Safari has never supported `navigator.vibrate` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Vibration_API)); the one web-native haptic is `<input type="checkbox" switch>` on iOS 18+ ([WebKit](https://webkit.org/blog/15054/an-html-switch-control/)). An app in a native shell gets the full set through a bridge such as [`@capacitor/haptics`](https://capacitorjs.com/docs/apis/haptics).
- **Reduce Motion does not mean haptics off.** Haptics have their own system switches, which iOS applies for you; don't silence them because Reduce Motion is on.
- **Silence is the default for sound (Standard).** In silent mode only sound the person started may play; feedback must never rely on sound alone ([Apple Playing audio](https://developer.apple.com/design/human-interface-guidelines/patterns/playing-audio), [Apple Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback)). Premium product apps ship almost no UI sounds of their own.

**How to check.** List every haptic call with its meaning and confirm each matches its family; feel them on a real device; confirm nothing fires on every tap or while scrolling; confirm an in-app off switch exists.

## Article XXI. AI features that feel premium

Premium AI lives inside the work, says what it is doing, and is easy to stop, correct and check. Apple, Microsoft's 18 HAX guidelines, Google's People + AI Guidebook and the Shape of AI library agree on the essentials ([Apple Generative AI](https://developer.apple.com/design/human-interface-guidelines/generative-ai/), [Microsoft HAX](https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/), [Google PAIR](https://pair.withgoogle.com/guidebook-v2/chapters), [Shape of AI](https://www.shapeof.ai/)).

- **Say what it is and that it can be wrong** (HAX G1–G2). Disclosure is now law in places: the EU AI Act's Article 50 has required telling people they are talking to an AI since 2 August 2026 ([EU AI Act Service Desk](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50)).
- **Show the work in specific words.** "Finding substitutions for ingredients", not "Processing…" (Apple). Past about 10 seconds, show progress and a clear way to interrupt ([NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/)). Stream the answer: in one large field study the same text won far more preference votes when it unfolded on screen ([preprint](https://arxiv.org/html/2611.33050v1)).
- **Stop, edit, retry, regenerate and undo are first-class** (HAX G8–G9; Apple: put Edit, Undo, Retry near the output). Keep partial output when stopped; don't yank a reader who has scrolled up; reserve space so the first token doesn't shift the layout; announce sentences, not tokens, to screen readers.
- **Sources beat explanations.** Prose explanations raised reliance on wrong answers as well as right ones; clickable sources reduced over-reliance on wrong ones (CHI 2025, N=308 ([ACM](https://dl.acm.org/doi/full/10.1145/3706598.3714020))). Put a source a tap from every factual claim ("from your last 10 rounds"), and don't show a confidence number you haven't calibrated (Apple).
- **Errors and refusals** say what happened and what to do next, in plain language.
- **Make it part of the product.** Use the product's own components and data, put the feature where the task is, and ask for feedback on answers (HAX G15). A chat box bolted onto the side is the least premium form.
- **Minors:** name the AI on first use, say who can see the conversation, keep the tone factual rather than companion-like, never rank a minor against peers, and route any self-harm language to people and resources.

**How to check.** Walk every AI entry point for disclosure, a named progress step, Stop, Retry, Edit, sources and a feedback control; force a timeout, a refusal and a mid-stream stop; run it with VoiceOver.

## Article XXII. Tablets, landscape and the widths in between

Phone and desktop are the easy cases. The widths between them are where apps look stretched or squashed.

- **Design by available width, not by device (Standard).** iPadOS 26 windows can be any size and change while open, and `UIRequiresFullScreen` is deprecated ([WWDC25](https://developer.apple.com/videos/play/wwdc2025/208)). Use Material's breakpoints, compact under 600, medium 600–839, expanded 840–1199, large 1200+ ([Material](https://m3.material.io/foundations/layout/breakpoints/overview)), and container queries so each component adapts to its own column ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries)).
- **iPad portrait widths are not one number:** 744, 820, 834, 1024 and 1032 CSS pixels; landscape runs from about 1133 to 1376. A breakpoint placed exactly on one of them sends that iPad to the wrong layout. Large iPads also request the desktop site with a Mac user agent, so never sniff the user agent.
- **Avoid the stretched phone:** in the medium band, cap the reading width (about 600–720 px), turn lists into list-detail, and promote the bottom tab bar to a rail or sidebar from about 840. **Avoid the squashed desktop:** below about 1100, move the third column into a sheet before shrinking columns.
- **Pointer and keyboard on iPad (Standard).** The pointer adds to touch rather than replacing it ([Apple](https://developer.apple.com/design/human-interface-guidelines/pointing-devices)); honour standard shortcuts and let Full Keyboard Access reach every control. On the web, gate hover-only extras on `(hover: hover) and (pointer: fine)` and never hide anything behind hover alone (WCAG 2.1.1, 1.4.13).
- **Landscape:** make it good or lock it deliberately. Web content must not force one orientation unless that is essential (WCAG 1.3.4).

**How to check.** Screenshot every key screen at 600, 744, 820, 834, 1024 and 1180, portrait and landscape, and on a resized iPad window; look for stretched rows, orphaned columns and phone chrome on a large screen.

## Article XXIII. The first minute, permissions and trust

People decide whether an app is premium before they have used it: in the sign-up, the permission prompts and the first empty screen. Trust is part of the same judgement.

**Let people in first (Standard).** Apple: onboarding should be "fast, fun, and optional"; delay sign-in "for as long as possible"; teach by doing, not by slides ([Apple Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding)). Tutorials don't pay: in NN/g's study, people who sat through one did no better than those who skipped it, 91% against 94% ([NN/g](https://www.nngroup.com/articles/mobile-tutorials/)). Use contextual help at the moment of need instead.

**Ask for permissions in context (Standard).** Never at launch unless the app cannot work without it; ask when the person uses the feature. An explainer screen before the system prompt is allowed, but Apple says it gets one button, "Continue", never "Allow", and that button opens the system alert ([Apple Privacy](https://developer.apple.com/design/human-interface-guidelines/privacy)). Push opt-in on iOS is about one in two (an industry figure seen only second-hand); asking in context and provisional (quiet) notifications are the two levers.

**Sign-in.** Passkeys through autofill reach 93% sign-in success against 63% for other methods, in 8.5 seconds against 31.2 ([FIDO Alliance](https://fidoalliance.org/fido-alliance-launches-passkey-index-revealing-significant-passkey-uptake-and-business-benefits)). Password managers and paste must work (WCAG 3.3.8 ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum))). If the app offers third-party or social sign-in, App Review 4.8 requires Sign in with Apple or an equivalent privacy-focused option ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)).

**The empty first screen** says what will appear and offers the one action that fills it ([NN/g](https://www.nngroup.com/articles/empty-state-interface-design/)). Sample data can show the destination; a first small win beats a checklist of ten.

**Trust reads as premium.**

- A "who can see this" line on every private surface.
- A list of signed-in devices with "sign out everywhere" ([OWASP](https://owasp.deteact.com/cheat/cheatsheets/Session_Management_Cheat_Sheet.html)).
- Self-serve data export.
- Account deletion that starts in the app, says how long it takes, confirms when it's done and says what is kept, including content shared with others (App Review 5.1.1(v)).
- In-app release notes for what changed.

**Minors (law, as of 1 December 2026).**

- The amended US COPPA rule has been in full force since 22 April 2026 ([eCFR](https://www.ecfr.gov/current/title-16/part-312)).
- An age gate must be neutral: the FTC says a picker that only offers ages of 13 and over is not ([FTC COPPA FAQ](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions)).
- From 1 January 2027, California requires apps to request an age signal at download and launch ([AB 1856](https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260AB1856)); Apple's Declared Age Range API provides one ([Apple](https://developer.apple.com/documentation/declaredagerange)).
- California's AB 2246 replaced its design code and keeps high-privacy defaults for under-18s ([AB 2246](https://leginfo.legislature.ca.gov/faces/billTextClient.xhtml?bill_id=202520260AB2246)); the UK Children's Code applies to any service UK children are likely to use ([ICO](https://ico.org.uk/for-the-public/the-children-s-code-what-is-it)).
- Laws change: re-check these dates before relying on them.

**How to check.** Install fresh and time how long until the app shows real value; count the permission prompts before that point; confirm each prompt follows a related tap; sign in with a password manager and with paste; delete a test account and compare the stated timeline with the privacy policy.

## Article XXIV. Proving it with people, and everything outside the app

### Measure premium with real people

Expert review and automated checks are not proof. Cheap, credible measurement exists.

- **Two instruments for a small team.** UEQ-S: 8 items giving pragmatic and hedonic quality, with a published benchmark ([UEQ](https://www.ueq-online.org/Material/Handbook.pdf)). SEQ: one question after each key task ([MeasuringU](https://measuringu.com/evolution-of-seq/)). Run them in the product in about two minutes, aim for 20–30 answers per segment, and report confidence intervals, not single averages. Use SUS only to compare usability with other products ([MeasuringU](https://measuringu.com/interpret-sus-score)).
- **First impressions form in 17–50 ms** (Lindgaard; Tuch), driven by visual complexity and how typical the layout looks. A 5-second test, a first-click test and a preference test measure this directly; 5–10 people find problems, 25–50 give numbers ([NN/g](https://www.nngroup.com/articles/how-many-test-users)).
- **Behaviour beats opinion over time.** Use Google's HEART framework (goals, signals, metrics) ([Kerry Rodden](https://kerryrodden.com/heart)), frustration signals such as rage, dead and error taps, task times, and App Store ratings collected through Apple's own prompt, which shows at most three times a year ([Apple](https://developer.apple.com/design/human-interface-guidelines/ratings-and-reviews)).
- **AI judges are a pre-filter, not proof.** Multimodal models agree with experts on aesthetics but overrate usability, and score the same screen differently depending on how it is sent.
- **Testing minors** needs guardian consent plus the young person's own agreement; run it inside your own product, since third-party testing panels are adult panels ([NN/g](https://www.nngroup.com/articles/research-minors-consent)).

### Everything outside the app

These surfaces form first impressions before anyone opens the app, and most are specified by the platforms.

- **App icon.** Since iOS 26, layered Liquid Glass icons made in Icon Composer, with dark, clear and tinted variants; dark icons use a transparent background ([Apple App icons](https://developer.apple.com/design/human-interface-guidelines/app-icons)). Test recognition at the smallest size.
- **Launch screen.** Plain, matching the first frame, with no branding or text ([Apple Launching](https://developer.apple.com/design/human-interface-guidelines/launching)).
- **App Store page.** Most people see only the first two or three screenshots, so those carry the story ([Apple product page](https://developer.apple.com/app-store/product-page)); custom product pages and in-app events reach specific audiences ([Apple](https://developer.apple.com/app-store/custom-product-pages/)).
- **Link previews.** An `og:image` at least 900 px wide, no text baked into the image, and a page that answers crawlers without redirecting to a login ([Apple TN3156](https://developer.apple.com/documentation/technotes/tn3156-create-rich-previews-for-messages)). Shared links are often the first thing a new user sees.
- **Email.** One recognisable sender name, a dark-mode-safe design, a plain-text part, and the same words as the app.
- **Web app manifest and theme colour.** Safari 26 no longer reads `theme-color`; manifest colours still matter on Android and desktop installs ([W3C](https://www.w3.org/TR/appmanifest)).
- **Marketing site.** The same type, colour and words as the product, so the first visit and the first launch feel like one brand.

**How to check.** Send a shared link to yourself in Messages, Slack and WhatsApp; view the icon in light, dark, tinted and clear on a real Home Screen; open every email in Apple Mail and Gmail, light and dark; read the App Store page's first three screenshots alone, without captions.

## Article XXV. Numbers, stats and the moments people remember

In a stats product the numbers are the interface, and the few moments when something good happens are what people remember.

### Numbers

- **Tabular, lining figures for anything that changes in place or sits in a column** ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric)), right-aligned, with the same number of decimals per column. A true minus sign, one "no data" mark, and never a 0 for missing data.
- **Lead with one to three hero figures** and put the detail behind a tap. More than 70% of fitness-tracker use is a glance of about five seconds ([Gouveia et al.](https://research.utwente.nl/en/publications/you-have-5-seconds-designing-glanceable-feedback-for-physical-act/)). Numbers must scale with the user's text size like any text (WCAG 1.4.4).
- **Colour is never the only signal of better or worse (Standard).** Pair it with a glyph and words (WCAG 1.4.1 ([W3C](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)); [Apple Charts](https://developer.apple.com/design/human-interface-guidelines/charts)). Encode *better or worse*, not the sign: a lower score is good, a lower greens-in-regulation rate is bad. A column that mixes the two with sign and colour alone fails for colour-blind readers.
- **Say what it's compared against, every time** ("−0.8 vs your last 10"). Compare against the person's own baseline first, as Oura, Garmin and Apple do; a target or peer benchmark is the second layer.
- **Don't colour noise.** Mark a change as a gain or loss only once it clears a meaningful threshold, and show small samples muted with their size ("Early read · 6 rounds"). Apple's Health Trends wait for six months of data before showing an arrow ([Apple](https://support.apple.com/en-us/HT210343)).
- **A coloured band needs a word too.** Oura pairs each band with "Optimal", "Good", "Fair"; colour-only red/amber/green bands are the counterexample.

### Charts on a phone

- **Position on a common scale beats length, angle, area and colour** for accurate comparison (Cleveland and McGill, replicated by [Heer and Bostock](https://homes.cs.washington.edu/~jheer/files/jheer-crowdflower.pdf)). Prefer dots, lines and aligned bars to pies, rings and gauges; for "you against a target", a bullet graph ([Few](https://www.telerik.com/docs/default-source/blogs-docs/bullet_graph_design_spec-pdf)).
- Bars for a comparison at one moment, lines for change over time; bars start at zero or a meaningful origin. Few gridlines, direct labels instead of legends where there is room ([Datawrapper](https://www.datawrapper.de/blog/text-in-data-visualizations)), and sparklines for a trend inside a row ([Tufte](https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/)).
- **Title each chart with its takeaway.** The summary doubles as its accessible name.
- **Interaction (Standard):** let people scrub anywhere on the plot; never hide the key value behind a touch; give keyboard and screen-reader users a path through the points, a label per point and a table alternative ([Apple WWDC22](https://developer.apple.com/videos/play/wwdc2022/110340/)). Lines and marks need 3:1 contrast (WCAG 1.4.11).
- **Uncertainty:** plain error bars mislead, because people read values inside the bar as likelier; gradient and violin plots read better ([Correll and Gleicher](https://graphics.cs.wisc.edu/Papers/2014/CG14/)). If you draw a range, name it in plain words. Below a minimum sample, say what's needed instead of drawing a chart.

### Numbers in motion

Animate a transition so the eye can track what changed; it measurably helps ([Heer and Robertson](https://idl.uw.edu/papers/animated-transitions)). Don't count up from zero on first load: it shows false values and makes people wait ([Apple Motion](https://developer.apple.com/design/human-interface-guidelines/motion)). A short digit roll tied to a real change is fine, under about 300 ms, instant with Reduce Motion.

### Moments people remember

- **Design the end of each session on purpose.** In Kahneman's study, 69% of people chose to repeat a *longer* unpleasant trial because it ended more gently; memory tracks the peak and the end ([Kahneman et al. 1993](<https://ius.uzh.ch/dam/jcr:5ae9adc9-61ec-4174-b37c-4b752f36c23b/Kahnemann%20et%20al.%20-%20When%20More%20Pain%20is%20Preferred%20to%20Less%20(1993).pdf>)). Tests inside interfaces are mixed, so treat it as a strong hypothesis: use the end of a session to say one true, specific thing.
- **Celebrate only what was earned and is rare,** and keep it true. "Personal best" means the best ever, or a clearly scoped best ("Best this season"); never a filtered window under an all-time label. Apple spaces its milestones so each stays rare ([Apple](https://support.apple.com/en-us/108359)).
- **Celebration without cheese:** brief, precise feedback tied to the success, the standard success haptic, a crossfade under Reduce Motion, and one rare accent colour that means "look here" ([Apple Motion](https://developer.apple.com/design/human-interface-guidelines/motion), [Apple haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics)).
- **Duolingo is the loud end of the scale.** Its streak animations raised seven-day retention by 1.7% ([Duolingo](https://blog.duolingo.com/how-duolingo-streak-builds-habit)), and its streak-guilt mechanics have drawn criticism (not confirmed at a primary source). A restrained product, or one with young users, can keep the celebrated, shareable milestone and drop the guilt.
- **A season or year recap is the biggest brand moment in the category.** Spotify Wrapped 2025 reached over 300 million people and 630 million shares ([Spotify](https://newsroom.spotify.com/2026-02-10/spotify-q4-2025-earnings/)). Make it three to six true facts about the person, each with context, ending on one forward-looking line. Share cards are drawn from real data, private by default, and leave out minors' school and team names.
- **For a stats product, the signature is the number style itself:** one numeral treatment, one delta chip and one chart line, recognisable in a screenshot.

**How to check.** Turn on a colour-blindness filter and read every delta; set text to the largest size and look at the hero figures; scrub every chart with a finger, a keyboard and VoiceOver; check each "best" label against the all-time data; reload a stats screen and watch for count-ups.

## Article XXVI. Building UI with AI: the late-2026 landscape

Article XVI covers how to work with Claude on a screen. This article covers the wider field in December 2026: the tools, the benchmarks, what the evidence says actually raises quality, and the failure modes that are now measured. Tool names, rankings and products change monthly; every number here is dated.

### The tools have converged on one idea

Put the design system in the agent's context *as code*, and check the output against it.

- v0: "If a component, prop, or token cannot be verified from the sources, v0 should not use it" ([v0](https://v0.app/docs/design-systems-2)).
- Claude Design "checks its output against your design system, and makes corrections before you see it" ([Anthropic](https://claude.com/blog/claude-design-stays-on-brand-for-daily-work)).
- Figma's MCP server gives any agent the file's variables and the mapping from design components to real code components: "A screenshot tells an AI what something looks like, but structured design data tells it what something is" ([Figma](https://www.figma.com/resource-library/mcp-for-designers/)). In one fidelity test, tools reading Figma's structured data scored 88–93%; tools working from screenshots scored 72–75% ([EPAM](https://www.epam.com/insights/ai/blogs/best-vibe-coding-tools-v0-lovable-bolt-replit-and-figma-make)).
- Google's DESIGN.md is an open format for design direction (token values plus the reasoning in prose), with a command-line tool that lints and diffs it ([Google Labs](https://github.com/google-labs-code/design.md)).

**Standard:** use app builders and design generators to *explore*, and a coding agent in your own repo for *production*. Builders generate their own stack and their exports mostly go one way; never paste their output in without rebuilding it from your own components.

### What actually raises quality

1. **A closed set of real components beats a described style.** One study compared ways of giving an agent a design system: pre-built components reached 95% compliance, injected context 85%, a style guide in the prompt 71% ([CHI 2026](https://dl.acm.org/doi/10.1145/3772363.3798616), six real screens, 23 components; the component route used about twice the tokens). Give the agent an index of components with their props, variants, when to use each, and one rendered example per state, plus the rule *if it isn't in the index, don't use it; ask*.
2. **Semantic token names.** "A variable called `blue-500` tells agents nothing about when to apply it; `color/brand/primary` does" ([Figma](https://help.figma.com/hc/en-us/articles/38978644498199)). The design-token format reached its first stable version in October 2025 ([W3C](https://www.w3.org/community/design-tokens/2025/10/28/design-tokens-specification-reaches-first-stable-version/)). Keep the vocabulary small: an agent that can't find the right value invents one.
3. **Checks inside the agent's loop, not after it.** In a ten-screen test, screens that failed to compile went from 4 of 10 with design-system docs alone to 0 of 10 once a type check ran in the loop ([Nobori](https://kata.nobori.studio/articles/storybook-mcp-primer)); a design-system linter took violations to zero in one round across five models ([shadcn](https://github.com/shadcn-ui/lint), vendor evaluation). Docs tell the agent what is right; checks tell it when it is wrong.
4. **Write what good means before generating,** including the clarifying questions yourself: experts preferred agents that ask, but questions the model wrote itself made results worse, and questions experts wrote made them better ([Sketch2Code](https://arxiv.org/abs/2410.16232)).
5. **Explore wide, choose on rendered pixels, do the last mile by hand.** The designer who built Claude Design: "Ask for ten options, then remix… Make the last mile manual" ([Anthropic](https://claude.com/blog/how-the-product-designer-who-built-claude-design-uses-it)). Linear: "The form is there. The fit is not" ([Linear](https://linear.app/now/output-isn-t-design)). Motion and feel are where every practitioner keeps the human ([Emil Kowalski](https://emilkowal.ski/ui/train-your-judgement)).
6. **Visual diffs on every pull request, with a person signing off on the screens that changed** ([Chromatic](https://www.chromatic.com/docs/in-pull-request)). Generate baselines on the same machine image they are compared on ([Playwright](https://playwright.dev/docs/test-snapshots)).

### Benchmarks, read carefully

- At the top of the human-voted web-building leaderboard, Claude Fable 5.2 and Claude Opus 5.5 are statistically tied (1,822 and 1,820, 23 November 2026 ([WebDev Arena](https://arena.ai/leaderboard/webdev))). On Design Arena the order changes by board ([Design Arena](https://www.designarena.ai/leaderboard?board=mobile-dev&section=mobile-dev)). Treat gaps inside the confidence interval as ties and pick by the board that matches your output (mobile, multi-file), not the headline.
- App-builder rankings disagree with each other: the same builder is first on one board and tenth on another ([Design Arena Builder](https://www.designarena.ai/leaderboard/builder), [UI-Bench](https://uibench.ai/leaderboard)). The ranking depends on the prompts and the voters.
- **No benchmark tests Safari, WebKit, safe areas, the iOS keyboard, large text, reduced motion or how smooth it feels,** and none checks fidelity to *your* design system. The vendors' default agent browsers are Chromium-based; Playwright's WebKit is close to Safari but is not Safari ([Playwright](https://playwright.dev/docs/browsers)). For an iPhone product, an agent's default self-check is a smoke test, not evidence. Run your own small bake-off on your own screens each quarter.

### Model judges: good at looks, bad at everything else

- Models agree with experts on aesthetics but over-rate usability by one to three points ([HCII 2026](https://link.springer.com/chapter/10.1007/978-3-032-30549-7_12)).
- They are heavily swayed by order: one model picked the better of two real A/B-tested designs 16.6% of the time when it was shown first and 97.8% when shown second ([ACL 2026](https://aclanthology.org/2026.acl-long.2049)).
- What works: screenshots before, during and after an interaction, plus a checklist per task, reached about 91% agreement with experts ([EMNLP 2026](https://aclanthology.org/2026.emnlp-main.2229)).
- **Standard:** compare in pairs, run twice with the order swapped, and count only answers that agree; use a checklist of visible facts, not adjectives; let the model judge looks only, and test usability with tap tests and people.

### Failure modes that are now measured

| Failure | Evidence | Defence |
| --- | --- | --- |
| Buttons that do nothing | 48% of navigation failures in generated multi-screen apps, 75% for the strongest models; builds don't catch them ([MobileForge](https://arxiv.org/pdf/2607.28645)) | A test that taps every control and asserts something changed |
| Drift across pages | The visual gap concentrates in cross-page consistency: models re-implement navigation on each page (same paper) | Shared shell and primitives; a lint for raw values; visual baselines |
| Inaccessible custom controls | Rates vary by model from under 1% to 17% of generated form components; prompting for accessibility is not a dependable fix ([ASSETS 2026](https://dl.acm.org/doi/10.1145/3797867.3828975)) | Behaviour from proven primitives; axe, accessibility-tree snapshots and a keyboard pass |
| The default look | 88% of 73 sites from one builder fell into six archetypes ([arXiv](https://arxiv.org/html/2609.38183v1)) | Your own tokens and named references (Article XIII) |
| Invented packages | At least 5.2% of packages suggested by commercial models and 21.7% by open models did not exist ([USENIX Security 2025](https://www.usenix.org/conference/usenixsecurity25/presentation/spracklen)) | Review every new dependency; type-check in the loop |
| Open databases | 170 of 1,645 apps from one builder exposed data through missing row-level security (a disputed CVE) ([statement](https://mattpalmer.io/posts/2025/05/statement-on-CVE-2025-48757)); one in five organisations building this way had exposures ([Wiz](https://www.wiz.io/blog/common-security-risks-in-vibe-coded-apps)) | Database security advisors as a CI failure, policy tests, only publishable keys in the bundle ([Supabase](https://supabase.com/docs/guides/database/database-advisors)) |
| Insecure generated code | In October 2026 the average security pass rate was 62%, with cross-site-scripting defences passing only 18% ([Veracode](https://www.businesswire.com/news/home/20261029954519/en/Veracode-Finds-First-Meaningful-Gain-in-AI-Code-Security-Since-2025-as-Average-Pass-Rate-Hits-62)) | Security review of anything that renders user content |

### The playbook, ranked by quality per hour

1. Make the design system the agent's context, as code: semantic tokens, a component index with props and examples, and "if it isn't in the index, ask". Point to it from the agent instructions file.
2. Put type checks, a raw-value lint, axe, contrast and accessibility-tree snapshots inside the agent's loop.
3. Tap every control in a test.
4. Render in WebKit at phone size inside the loop; confirm in real Safari or the app's web view.
5. Write what good means first: the job, the context of use, the states, the signature, named references, and your own clarifying questions.
6. Explore three to five directions, choose on rendered pixels.
7. Use a model judge only in the shape that works (pairs, order-swapped, checklist, looks only).
8. Visual diffs on every pull request, signed off by a person.
9. Security gates on any AI-touched backend change.
10. Spend distinctiveness deliberately, and do the last mile (motion, haptics, feel) by hand on the device.

**How to check.** Ask an agent to build one screen from your index alone and count anything it used that isn't in the index; tap every control on the result; render it in WebKit at phone size; run a model judge twice with the order swapped and see whether it agrees with itself.

## Appendix A. Testing matrix

What should block a merge, and what should only report. Standards block; craft reports. Engines: W Playwright WebKit with an iPhone profile at 3x, S real Safari or Simulator, D real iPhone, C Chromium.

| Check | Threshold | Method | Engine | Role |
| --- | --- | --- | --- | --- |
| Text contrast | 4.5:1, large 3:1, both themes, every state | Painted pixels, 5th-percentile background, hard fail under 3:1 at the 1st percentile | W, C for glass | Block |
| Non-text and focus contrast | 3:1 against adjacent colours | Painted pixels on controls, borders, icons, rings | W | Block |
| Glass legibility | Fill alone passes 4.5:1 over white, black and photo backdrops | Injected worst-case backdrops | C, confirm on S or D | Block |
| APCA | Lc by size and weight | Same pixels, APCA lookup | W | Report |
| axe WCAG 2.2 A/AA | No violations; "incomplete" reviewed | axe on every screen and state | W | Block |
| Target size | 24 px minimum; 44 pt flagged | Measure interactive boxes | W | Block at 24, report at 44 |
| Text clipping and reflow | Nothing clipped at 200% text, 320 px wide, or WCAG text spacing | Layout probe | W | Block |
| Focus visible and not obscured | Ring present and on screen | Tab through every screen | W, S | Block |
| Reduced motion and pause | Movement replaced by fades; nothing loops past 5 s | Motion recording with the setting on | W | Block |
| Input zoom | Field text at least 16 px | Font scan | W | Block |
| Core Web Vitals | LCP 2.5 s, INP 200 ms, CLS 0.1 at p75 | Field data per browser | Field, D | Alert |
| Hitches | Under 5 ms/s lab, 10 ms/s field | Instruments, Web Inspector | D | Report |
| Nothing animates at rest | Zero running animations after settle | Animation census | W | Report |
| Content stability | Visible element stays put across refresh and realtime insert | Position probe | W | Report |
| Slow network | Every save shows progress, times out, retries | Delayed and dropped requests | W, S | Report |
| Visual inventory | None: a map | Count distinct type, colour, spacing, radius, shadow | W | Report |
| Pixel regression | Any changed pixel | Device-pixel screenshots against baselines | W 3x, C | Report |
| Critique | Article XIV | Independent critic with references | Screenshots from W and S | Report |
| Feel | Smooth, responsive, legible outdoors | Hands-on pass | D | Owner |

**Checks added by Articles XVIII–XXVI.**

| Check | Threshold | Method | Engine | Role |
| --- | --- | --- | --- | --- |
| Colour-only meaning | Every toned change or band also has a glyph and words | Scan toned cells and chips for a glyph and accessible text; colour-blindness filter pass | W | Block |
| Dead controls | Every tap changes the DOM, URL or an announcement | Tap every control on every fixture screen | W | Block |
| Copy lint | One capitalisation style per element type; true minus, en-dash ranges, curly quotes; no banned words | Text scan of UI strings, notifications and emails | Source | Report |
| Push and email rendering | Sender name consistent; nothing private on the lock screen; dark mode safe | Snapshot each notification and email in light and dark | S, mail clients | Report |
| Link previews | `og:image` at least 900 px, no login redirect for crawlers | Fetch shared URLs signed out as a crawler | Source | Report |
| Permission timing | No system prompt before a related tap; one-button explainer | Fresh install walk-through | S, D | Report |
| AI entry points | Disclosure, named progress, Stop, Retry, Edit, sources, feedback | Walk each entry point; force timeout, refusal and mid-stream stop; VoiceOver | W, S | Report |
| In-between widths | No stretched rows or orphaned columns at 600, 744, 820, 834, 1024 and 1180 | Screenshots portrait and landscape | W | Report |
| Haptics map | Each haptic matches its documented meaning; none on every tap | List calls with meanings; feel on device | Source, D | Report |
| Record labels | Every “best” matches the all-time or labelled-scope data | Compare labels with the data | Source | Block |
| Agent context | An agent builds one screen from the component index without inventing anything | Count components and tokens used that aren't in the index | W | Report |
| Model judge (if used) | Agrees with itself when the order is swapped | Pairwise, run twice, checklist per screen | Screenshots from W | Report |
| Perceived quality | UEQ-S and SEQ with confidence intervals, 20–30 answers per segment | In-product survey | Field | Report |

## Appendix B. Sources

Every article cites its sources inline. These are the primary ones, researched in November and December 2026. Where a claim rests on a single study or could not be confirmed at its source, the article says so.

**Standards:** [WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [WCAG 3 draft](https://w3c.github.io/wcag3/guidelines/) · [APCA](https://github.com/Myndex/apca-w3) · [Core Web Vitals](https://web.dev/articles/vitals) · [axe-core rules](https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md)

**Platforms:** [Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) · [WWDC18 Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803) · [WWDC23 Animate with springs](https://developer.apple.com/videos/play/wwdc2023/10158) · [WWDC25 Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/) · [Material 3](https://m3.material.io/) · [WebKit blog](https://webkit.org/blog/) · [MDN](https://developer.mozilla.org/) · [web.dev](https://web.dev/)

**Research:** [Lindgaard et al. 2006](https://api.crossref.org/works/10.1080%2F01449290500330448) · [Tuch et al. 2012](https://research.google/pubs/pub38315/) · [Reinecke et al. 2013](https://kgajos.seas.harvard.edu/papers/reinecke13aesthetics.pdf) · [Tractinsky et al. 2000](https://academic.oup.com/iwc/article-abstract/13/2/127/898608) · [Moshagen & Thielsch 2010](https://www.uni-muenster.de/OWMS/uploads/drafts_thielsch/pdf/moshagen_2010.pdf) · [WebGen-Agent 2026](https://proceedings.iclr.cc/paper_files/paper/2026/file/86c408308bec72ecce4d86edf243634c-Paper-Conference.pdf) · [NN/g](https://www.nngroup.com/) · [Baymard](https://baymard.com/blog/)

**Practitioners:** [Vercel Web Interface Guidelines](https://vercel.com/design/guidelines) · [Rauno Freiberg](https://rauno.me/craft/interaction-design) · [Emil Kowalski](https://emilkowal.ski/ui/developing-taste) · [Linear](https://linear.app/now/how-we-redesigned-the-linear-ui) · [Practical Typography](https://practicaltypography.com/) · [Dieter Rams](https://www.vitsoe.com/us/about/good-design)

**Building with AI:** [Anthropic, frontend design through skills](https://claude.com/blog/improving-frontend-design-through-skills) · [Anthropic, harness design](https://www.anthropic.com/engineering/harness-design-long-running-apps) · [Claude Code best practices](https://code.claude.com/docs/en/best-practices) · [Adrian Krebs, design slop](https://www.adriankrebs.ch/blog/design-slop/)

**AI and trust:** [Apple Generative AI](https://developer.apple.com/design/human-interface-guidelines/generative-ai/) · [Microsoft HAX guidelines](https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/) · [Google People + AI Guidebook](https://pair.withgoogle.com/guidebook-v2/chapters) · [Kim et al., CHI 2025](https://dl.acm.org/doi/full/10.1145/3706598.3714020) · [EU AI Act Article 50](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50) · [FTC COPPA FAQ](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions) · [FIDO Passkey Index](https://fidoalliance.org/fido-alliance-launches-passkey-index-revealing-significant-passkey-uptake-and-business-benefits)

**Data, moments and measurement:** [Apple Charts](https://developer.apple.com/design/human-interface-guidelines/charts) · [Heer & Bostock](https://homes.cs.washington.edu/~jheer/files/jheer-crowdflower.pdf) · [Correll & Gleicher 2014](https://graphics.cs.wisc.edu/Papers/2014/CG14/) · [Gouveia et al. 2015](https://research.utwente.nl/en/publications/you-have-5-seconds-designing-glanceable-feedback-for-physical-act/) · [Kahneman et al. 1993](<https://ius.uzh.ch/dam/jcr:5ae9adc9-61ec-4174-b37c-4b752f36c23b/Kahnemann%20et%20al.%20-%20When%20More%20Pain%20is%20Preferred%20to%20Less%20(1993).pdf>) · [UEQ handbook](https://www.ueq-online.org/Material/Handbook.pdf) · [MeasuringU](https://measuringu.com/evolution-of-seq/) · [HEART](https://kerryrodden.com/heart)

**Haptics, layout and outside surfaces:** [Apple Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics) · [Material breakpoints](https://m3.material.io/foundations/layout/breakpoints/overview) · [WWDC25 iPad design](https://developer.apple.com/videos/play/wwdc2025/208) · [Apple App icons](https://developer.apple.com/design/human-interface-guidelines/app-icons) · [Apple TN3156 link previews](https://developer.apple.com/documentation/technotes/tn3156-create-rich-previews-for-messages)

**Late-2026 landscape:** [Six Colors iOS 27 review](https://sixcolors.com/post/2026/09/ios-27-review-little-things-mean-a-lot/) · [Apple Design Awards 2026](https://www.apple.com/newsroom/2026/06/apple-reveals-winners-of-the-2026-apple-design-awards/) · [MCP Apps](https://blog.modelcontextprotocol.io/posts/2026-01-26-mcp-apps/) · [WebDev Arena](https://arena.ai/leaderboard/webdev) · [ArtifactsBench](https://aclanthology.org/2026.emnlp-main.2229) · [WiserUI-Bench](https://aclanthology.org/2026.acl-long.2049) · [MobileForge](https://arxiv.org/pdf/2607.28645) · [DESIGN.md](https://github.com/google-labs-code/design.md)
