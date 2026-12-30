# Design-sync notes: Helm Clubhouse UI

Target: the claude.ai Design System artifact "Helm Clubhouse UI" (`artifact.json`). First sync from code: 2026-12-02.

## How this repo builds as a design system
Clubhouse is not a package, so the converter runs in synth-entry mode: `config.json` `entry` points at a path that does not exist (`src/clubhouse/ui/.no-dist`), and the bundle is synthesised from `srcDir` (`src/clubhouse/ui`, charts included). Package dir is the repo root.

- `buildCmd` = `node .design-sync/build-types.mjs`. The sync scripts do not run it: run it yourself before every build or driver run (`node .design-sync/build-types.mjs && node .ds-sync/resync.mjs --config .design-sync/config.json --node-modules ./node_modules --out ./ds-bundle [--remote …]`). It:
  - emits declarations for `src/clubhouse/ui` with tsgo (`tsconfig.dts.json`) into `dist/types/` (gitignored) plus an `index.d.ts`; the converter reads props from there. Without it the converter picked up the stale `design/handoff/design-system/**/*.d.ts` and shipped wrong contracts.
  - writes `dist/ds-tokens/token-pages.css`: the light and dark `--ch-*` blocks of `src/clubhouse/styles/tokens.css` mirrored onto `:root` / `[data-mode="dark"]`, because the artifact's Colors/Type pages read tokens only from those selectors.
- `tsconfig.json` (sync only) maps `@/*` and stubs: `fs`/`stream`/`zlib` → `runtime/node-empty.js` (`next/link` pulls `gzip-size` through next's router), and `@sentry/nextjs` → `runtime/sentry-off.ts` (keeps the Sentry SDK out; the app inits Sentry in instrumentation files a design never loads, so the calls were no-ops anyway). `@/lib/error-logging` → `runtime/error-logging-off.ts`: `clubhouse/lib/track.ts` (SectionBoundary, ExportButton) would otherwise POST caught errors to `/api/log-error` on whatever origin hosts the design; the stub logs to the console only. Other network code left in the bundle is inert there: signals send only after the shell calls `configureSignals` (not bundled), `next/link` prefetch goes through the no-op router, Capacitor's fetch patch is native-only. Re-check with a grep for real `fetch(`/`sendBeacon` calls per module (`usePressPrefetch(` matches `fetch(` but is not one) when new lib code enters the bundle.
- `runtime/ClubhouseRoot.tsx` (the provider, exported on `window.Clubhouse`): `process` shim first, `runtime/clubhouse.css` (Google Fonts + the five Clubhouse sheets), the `[data-ui='clubhouse']` root, a no-op Next app-router context for `next/link`, `LazyMotion features={domMax}` (without it every `m.*` element — Menu, Modal, toasts — stays at its initial, often invisible state), and `ToastProvider`. `domMax` costs ~300 KB of the 1.25 MB bundle.
- `runtime/clubhouse.css` also imports `shell.css` (empty states, notices, skeletons, phone bar, large title) and `command.css` (tooltip, context sheet): the shared base rules the app's frame loads. Without shell.css, skeleton bars are transparent and notices/compact empty states unstyled.
- Under automation (`navigator.webdriver`) ClubhouseRoot sets `MotionGlobalConfig.skipAnimations`: the capture freezes the clock (`page.clock.setFixedTime`) and Motion entrances then never finish, so Menu stayed at opacity 0. Designs opened by a person keep the motion.
- `runtime/fonts.css`: the CH Separator OTF (U+00B7) from `src/clubhouse/lib/fonts/`.
- `runtime/icons.ts`: re-exports every lucide icon imported by non-test `src/clubhouse` code as `<Name>Icon` (188). Regenerate when Clubhouse starts using a new icon:
  `python3 -c "import re,glob;n=set();[n.update(x.strip().split(' as ')[0] for m in re.finditer(r\"import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'lucide-react'\",open(f).read()) for x in m.group(1).split(',') if x.strip()) for f in glob.glob('src/clubhouse/**/*.ts*',recursive=True) if '__tests__' not in f];n-={'LucideIcon','LucideProps'};print('export { '+', '.join(sorted(i if i.endswith('Icon') else i+' as '+i+'Icon' for i in n))+\" } from 'lucide-react';\")" > .design-sync/runtime/icons.ts`
  then check every name exists in `lucide-react` (a removed icon fails the build).
- `guidelinesGlob` is only `docs/design/DESIGN_GUIDE.md` and `design/refresh/DESIGN_LANGUAGE.md`: the default globs picked up internal repo docs (REPO_MAP, CONTROL_PLANE_ENFORCEMENT, RLS templates), which must never be published.
- `componentSrcMap` drops `ChExportReadError` (not a component) and `TimeList` (an internal part of TimeField that crashed the render check without its props).

## Props contracts (`dtsPropsFor`)
`pin-types.mjs` pins 38 components whose generated props named types a design never sees (`LucideIcon`, `SegOption<V>`, `MenuItem`, `ChMenuTrigger`, `DataColumn<T, K>`, bare `ReactNode`…), inlining each from its source definition. A pin no longer follows its source. After any props change in a pinned component:
`node .design-sync/pin-types.mjs --reset`, build, `node .design-sync/pin-types.mjs`, build.
It also restores `| null` from the tsgo declarations (the converter's checker drops it): ScoreMark.score/par, DeltaChip.value/se, Avatar.id, Field.error and 10 more.
Still unresolved (not core, left as named): `HeadSlots` (PageHeader, SectionHeader), `ChPlayerPeek`, `WeekStripDay`, `PickerPanelApi`, `HeaderSelection`, `ChCsvFile`, `ChSpan`, `Figure`, `PeekAction`, `PeekLift`, `SwipeAction`.

## Previews
Authored previews (`previews/`) cover the core set: Button, Surface, Segmented, IconButton, Switch, Checkbox, Select, SearchField, Slider, Field, Modal, Menu, EmptyState, Skeleton, InlineNotice, Badge, Avatar, PageHeader, PageHero, Section, LedgerList, DataTable, DeltaChip, ScoreMark, Nine, FormLine, Line; added 2026-12-02: LedgerRow, Tooltip, ActionSheet, CrhStateBlock, FeatureCard, ScrollPager, ZoneBlock (34). The rest ship on the floor card (fully importable, API in their `.d.ts`). Composition source: `src/clubhouse/preview/ComponentGallery.tsx`, then real screens.
- Cells render inside ClubhouseRoot (the config `provider`); previews never wrap themselves.
- `overrides`: Modal and Menu render open in single-card cells; DataTable, Line, PageHero, PageHeader, Section, LedgerList are full-width columns.
- Hover, drag and the chart readout-on-hover are not statically renderable and have no cells.
- Field, LedgerRow, FeatureCard and ZoneBlock are column cards (their stories overflow a grid cell; a Zone collapses to one column under a 900px container). Tooltip is single-card 640x260 (one focused element per page, and the plate portals into the first `.ch-root`); ActionSheet is single-card 390x700 (it is phone-only; at 900 wide it draws the desktop card).

### Authoring learnings (from the four preview batches)
- Controlled inputs (Switch, Checkbox, Select, SearchField, Slider, Segmented) get a tiny useState wrapper. Field is a render prop: spread `control` onto `<input className="ch-input">`.
- IconButton's ghost variant has no visible box at rest: sweep sizes with `variant="secondary"`.
- Menu and Modal render open (`open` + no-op handler); Menu's trigger is `(props) => <button className="ch-btn" {...props}>`. The menu portal sits ~24px off its trigger inside a `.ds-single` card (the harness's `translateZ(0)`); harmless.
- Skeleton bars wait `--ch-dur-busy-delay` before showing; the preview wraps them in `data-ch-busy="skeleton"`, as a page in its busy state does.
- PageHero `figures` render only under `<HeroToneProvider tone="board">`; other tones (topo, plaque, framed…) come from the same provider. PageHeader's `detail` stretches children: wrap a Badge in an inline-flex span.
- LedgerRow with `onClick`/`href` draws the chevron and press tint; `trail` is the right-aligned figure. Avatar takes a stable `id` for its tone.
- DataTable is structure only; the preview ships a `<style>` with `ds-dt-*` classes passed through `classNames` (the roster screen's pattern, roster.css). Selected row uses roster.css's literal `#edf4ef`: no token fits.
- Line scales its SVG to the cell width: wrap `size="phone"` stories in a 360px column; one chart per cell. DeltaChip tones only when |value| > se. Nine totals go to a dash while any hole is null.
- Small components sit in a large, mostly empty linen cell: the harness's cell size, not a defect.
- macOS `sed -i` needs a suffix argument (`sed -i ''`).
- Only seven sheets are bundled (tokens, base, motion, ui, controls, shell, command). Page sheets (tournaments-home.css, rounds.css, calendar.css, home.css) are not, and their classes render unstyled with no capture warning: grep a preview's classNames against those seven. Where a story needs a page rule, it ships a one-rule `<style>` copied from that sheet (FeatureCard's ivory "go" key, ScrollPager's `.is-side` clip), as DataTable does.
- Tooltip has no `open` prop: the preview focuses its trigger on mount (keyboard focus opens it at once; hover waits 500ms and races the capture). The plate sits ~24px off in `?story=` captures, like Menu's.
- ActionSheet renders open with `open` + no-op `onClose`; `busy` disables Cancel, so focus lands on the dialog edge (real behaviour).
- CrhStateBlock styles exist only under `[data-ch-crh='on']`, which screens set on `<main>` and ClubhouseRoot does not: each story wraps in it, inside its real parent Surface.
- LedgerRow is an `<li>`: always inside LedgerList. ZoneBlock only inside `Zones > Zone`. WeekStrip with `onPage` is ScrollPager's main use and doubles as its preview.
- Check weekdays when hand-building dates (Oct 15, 2026 is a Thursday).

## Known validate/layout lines
- `[THEME_SKIPPED] "html:has([data-ui=clubhouse])"`: the page-crossfade timings and document background rules in tokens.css; not tokens a design needs. Expected.

## Re-sync risks
- A new `src/clubhouse/ui` component that imports server-only or Node code fails the bundle: stub it in `tsconfig.json` paths, or drop it with `componentSrcMap`.
- A new lucide icon in Clubhouse: regenerate `runtime/icons.ts` (above).
- A props change in a pinned component: re-pin (above), or the contract goes stale silently.
- A new provider the shell adds that components read (as Toast and LazyMotion were): add it to `runtime/ClubhouseRoot.tsx`, or the components render inert.
- Renaming the light/dark token blocks in tokens.css breaks `build-types.mjs` loudly (it throws), by design.
- `docs/design/DESIGN_GUIDE.md` (the guide) and `design/refresh/DESIGN_LANGUAGE.md` (today's values) are published as the guidelines; keep anything private out of them.
