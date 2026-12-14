# Clubhouse orientation

One page to get oriented on Clubhouse, GolfHelm's coach and player UI under
`/golf/dashboard/*`. Checked on 2026-12-12 against `main` `b0a82e2`. Current
release state is in [STATUS.md](STATUS.md); this page is the map around it.

## What Clubhouse is

- The only GolfHelm coach and player UI, for every team, since 2026-11-15. It
  replaced Fairway, which is deleted and kept under the tag
  `archive/fairway-2026-11-15`.
- Seventeen page families (P001 shell to P017 Practice), each with a manifest
  in `config/clubhouse/pages/` and docs in `docs/clubhouse/pages/P###-*/`.
- Two roles, coach and player, and two shapes: phone (iPhone 17 Pro, 402 pt,
  WebKit) and desk (1440, Chromium).

## Timeline

| Date | What happened |
| --- | --- |
| 2026-09-30 | First release train (#2110). Clubhouse ships behind a flag, off. |
| 2026-10-08 | #2180 turns it on in production by mistake; #2188 turns it off on 10-11. |
| 2026-10-17 | Full read-only status audit; STATUS.md becomes the source of truth. |
| 2026-10-30 | #2426 turns every redesign flag on, Tournaments v1 included. |
| 2026-11-07 | Thirteen redesign flags retired; Tournaments placeholders become screens. |
| 2026-11-13 | Page-by-page audit, graded B 82.9; its 26 findings are fixed by 11-18. |
| 2026-11-14 | Owner: "No allowlist, complete replacement of fairway". |
| 2026-11-15 | Go-live for every team (`dpl_zR7tzunviRbdW5WBTzD2BUMPbqPA`, `5d1f73de8d`); #2527 deletes Fairway. |
| 2026-11-21 | Owner approves Option F: green title bars on CoachHelm cards. |
| 2026-11-24 | 40 px forest desk titles (#2614). |
| 2026-12-01 | UI Constitution (`docs/design/UI_CONSTITUTION.md`) and "Report a problem". |
| 2026-12-03 | Placeholder, motion, component, keyboard and tab-scout audits (kept outside the repo); train 2 (#2777). |
| 2026-12-09 | Owner's "readable first" direction; rules move to [DESIGN_RULES.md](DESIGN_RULES.md) (#2808). |
| 2026-12-10 | Overnight audit and fix pass (#2827); CoachHelm flags removed (#2831, #2834). |
| 2026-12-11 | CoachHelm Ask actions (#2845) and the iPhone build fix (#2842) land on `main`; production moves to `7aeac92` (#2839). |

## Code map

| Where | What |
| --- | --- |
| `src/app/golf/(dashboard)/dashboard/**` | Next.js routes. Each page calls a Clubhouse loader and renders a screen. |
| `src/clubhouse/screens/<area>/` | Screens by area: home, calendar, roster, stats, messages, rounds, qualifiers, hub, coachhelm, tournaments, practice, classes, recruiting, settings, live, onboard, auth, whats-new. |
| `src/clubhouse/data/` | Server loaders and pure models (`season.ts`, `hub.ts`, `tournaments.ts`, `coachhelm-team.ts`, `stats-*.ts`). |
| `src/clubhouse/ui/` | Shared parts: `Button`, `Segmented`, `EmptyState` (`States.tsx`), sheets, avatars. |
| `src/clubhouse/shell/` | Sidebar, phone section strip, header, offline sync. |
| `src/clubhouse/styles/` | One CSS file per area plus `tokens.css`, `ui.css`, `controls.css`. Tokens are generated into `design/refresh/DESIGN_LANGUAGE.md`. |
| `src/clubhouse/routes/alias.ts` | Old Fairway addresses that still resolve. |
| `src/clubhouse/gate.ts` | `isClubhouseFor`: a role check, not a flag. |
| `src/app/clubhouse-preview/[screen]/` | Fixture preview of every screen, dev only (404 in production). The fixture list is `e2e/clubhouse-ui-check/screens.ts`. |
| `e2e/clubhouse-ui-check.spec.ts`, `playwright.clubhouse.config.ts` | The UI check: every fixture at phone and desk. |
| `config/clubhouse/` | Page manifests, the audit registry (`audits.json`), Bridge contracts. |

## Design system, and where the code breaks it

The system is
[`design/refresh/DESIGN_LANGUAGE.md`](../../design/refresh/DESIGN_LANGUAGE.md)
(laws, surfaces, colour, type). The desk title is 40/46 px forest ink (owner,
2026-11-24, #2614). The system comes with the rules in
[DESIGN_RULES.md](DESIGN_RULES.md), the phone rules in [MOBILE.md](MOBILE.md)
and the cross-product [UI Constitution](../design/UI_CONSTITUTION.md). The
owner's latest direction (2026-12-09) is in
[`docs/design/taste-memory.md`](../design/taste-memory.md): readable first,
text on surfaces and cards, 7:1 for phone body text.

The documents disagree with each other in places. Until the owner settles
these, the newest owner decision wins:

| Topic | What the docs say | What the code does |
| --- | --- | --- |
| Green card heads | Law 5: everything but the hero is ivory paper (DESIGN_LANGUAGE.md:29). | Option F (owner, 2026-11-21): CoachHelm card heads are green bands (`coachhelm-team.css:2431-2437`). |
| Elevations | "Three elevations" (L27); "four" (L208, table L134). | Four. |
| Contrast | Target 4.9:1 (L42); law 1 and the Constitution: 7:1. | Body text 7:1 on phone; dark primary key 4.98:1 (`tokens.css:1345,1429`). |
| Type roles | "Nine roles" (L248, DESIGN_RULES.md:33). | Thirteen in the table (L169-187). |
| Push timing | 462 ms (L274), 260 ms (MOBILE.md:88), 520/312 ms (DESIGN_RULES.md:35). | Tokens: 520/312 ms. |
| Tab bar | No tab bar, a section strip (L242); MOBILE.md:42,83,86 still say tab bar. | Section strip. |
| Tap target | 44 pt (Constitution :77, MOBILE.md:76); the Constitution blocks only under 24 (:682). | Small segmented controls are 26 pt and small buttons 30 pt (`controls.css:38-41`, `ui.css:45-47`). |
| Minimum text | 11 pt (Constitution :108); the 11-13 audit used 12 px. | Mixed. |

## Audits

Every audit, plan and inventory is registered in
`config/clubhouse/audits.json` and listed in [AUDITS.md](AUDITS.md) (generated;
run `node scripts/clubhouse/registry.mjs sync`). Today:

- **2026-12-10 readable first** ([doc](CLUBHOUSE_AUDIT_2026-12-10.md)): done.
  Open items are filed as issues (below).
- **2026-11-13 page by page** ([doc](CLUBHOUSE_AUDIT_2026-11-13.md)): done.
  F-0010
  (frames over 50 ms at 4x CPU) and F-0013 (CoachHelm LCP 6 to 8 s) were
  mitigated and never re-measured on a device.
- **October audits** (swap, smoothness, popups, all pages, performance,
  premium): their code findings are fixed or superseded. Every one still lists
  the same open tier: a real iPhone (keyboard, VoiceOver, Safari frame pacing).
  No audit has closed it.
- **Kept outside the repo and not registered:** the 2026-10-29 audit
  (`720962bc4`, AUD-F rows in QUEUE.md), the 2026-11-15 production audit and
  launch-readiness check, and the 2026-12-03 placeholder, motion, component,
  keyboard and tab-scout audits. Their evidence lives on Nick's Mac under
  `~/helm-audit-runs/`.

## Known issues by tab

Each problem below was checked on 2026-12-12 against `main` `b0a82e2` and
again, with pictures from the preview fixtures, against what production serves
(`7aeac92`). Each is filed as one GitHub issue in the format of
[`docs/operations/ISSUE_STANDARD.md`](../operations/ISSUE_STANDARD.md). The
tracking issue groups them: #2870.

| Tab | Role, shape | Problem | Issue |
| --- | --- | --- | --- |
| Tournaments | player, both | Empty state is a floating trophy and a line with no card and no next step (the coach's is already a card). | #2853 |
| Calendar | both, both | List view goes blank when the range holds only past events, leaving a lone "Show earlier days" button. | #2854 |
| Calendar | both, desk | Inspector says "Nothing on the team calendar today" with no next event. | #2855 |
| Team Hub | both, both | "Latest post" says nothing is posted while the Updates tile counts updates. Not reproduced from fixtures; filed as an investigation. | #2856 |
| Team Hub | player, both | File icons in the Files tile lose their border at the folded corner. | #2857 |
| Qualifiers | both, phone | Section heads draw a double rule. | #2858 |
| CoachHelm | coach, both | A lone "Re-check reads" card under the notice when the players read fails. | #2859 |
| CoachHelm | coach, desk | The page title is screen-reader only, so the desk has no visible head. | #2860 |
| CoachHelm, Stats | coach, both | Charts drawn on the green card (12-10 finding 25). | #2861 |
| CoachHelm | coach, both | Green card heads break law 5; recommend keeping Option F and rewriting law 5 (owner call). | #2862 |
| Stats, CoachHelm | coach, both | Team SG reads -5.7 on Stats and -5.6 on CoachHelm for the same window (DB3). | #2863 |
| Stats | both, phone | The window switch takes a 33 pt tap, not 44: its scroller clips the hit area. Small controls on the other tabs take 44-45 pt. | #2864 |
| Settings | both, both | Team field and the join card still show the free-text season. | #2865 |
| Rounds, Tournaments | both, both | Placeholders that read as data ("72.8", "134", "72"). | #2866 |
| Every tab | both, both | Dark mode primary key at 4.98:1, under the 7:1 direction; recommend a mint key (12-10 finding 28, owner call). | #2867 |
| Home | both, both | First open feels slow; the route makes up to three serial calls before rendering. Measure first. | #2868 |
| Docs | none | Design documents contradict each other (table above). | #2869 |

Held as owner product calls in the 12-10 audit and not filed as defects: Team
Hub "No trips planned" (finding 10), Practice empty (26), Rounds tee slot (27).
Qualifiers section heads (finding 11) is now filed, with a recommendation.
Fixed by #2841 (merged 2026-12-12) and not filed: the practice score entry
overwrite and Clear, the nested picker height, Sentry stack redaction and the
Rounds library search.

## UI Constitution compliance (2026-12-12)

Static check of `main` at `b0a82e2` against `docs/design/UI_CONSTITUTION.md`,
article by article. The full table was removed with the drafts folder once
every draft was filed; it stays in git history
([CONSTITUTION_CHECK.md at `2e0d2d6`][const-check]).
Counts are rows in that table: Pass / Breach / Not checkable (NC). n/a = process
article (4 rows, not counted).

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

Every issue above is filed with pictures taken from the preview fixtures on
the production commit (`7aeac92`): phone in Playwright WebKit, desk in
Chromium, images on the orphan `issue-assets` branch pinned by commit. The
tracking issue, #2870, lists all of them, with what changed when each draft
was re-checked against production. The second batch of drafts (`vibe/`,
`design-rules/`) is filed the same way: #2884 to #2959, tracked in #2960, with the ten design-rule issues first
(#2884 to #2893) and one phone bug found while shooting (#2951, Putting
tables).
The draft files are no longer in the repo; the issues are the record.

[const-check]: https://github.com/njrini99-code/helmv3/blob/2e0d2d6981ff0860f52bdc2b0da6fac1cc58b51a/docs/clubhouse/issue-drafts/CONSTITUTION_CHECK.md

## Not built

- N-10 Documents (`design/refresh/prerequisites/N-10-documents.md`); its
  migrations are not written.
- Tournaments review engines (`src/clubhouse/data/tournaments.ts`) and held
  migrations 5 and 6.
- Lift (`BUILD_BRIEF.md:301`, `DECISIONS.md:26`).

## How to look at a screen without production

```bash
npm install
HELM_DEV_KEEP_ROUTES=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local-presentation-fixture-only \
  npx next dev --webpack --port 3100
# then open http://127.0.0.1:3100/clubhouse-preview/<fixture>
```

Fixture names are in `e2e/clubhouse-ui-check/screens.ts`. Every screenshot for
an issue comes from here, never from a real team.
