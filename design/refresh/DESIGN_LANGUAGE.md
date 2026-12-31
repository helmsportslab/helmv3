# Clubhouse design values today

The design guide is [docs/design/DESIGN_GUIDE.md](../../docs/design/DESIGN_GUIDE.md). Start there to design, restyle
or review a screen.

This file only lists what the app uses today: the values in `src/clubhouse/styles/tokens.css`, with their measured
contrast. It is a description, not a limit on a new design. When an approved design changes a value, change it in
`tokens.css` and run `node scripts/clubhouse/design-language.mjs`; `clubhouse:check` fails when the tables and the
tokens drift apart.

The laws, component rules and banned list that used to be here were retired on 30 Dec 2026 and are in git history. A
comment or change log that cites a law or a section number is citing that history. How the shared pieces behave is in
[docs/clubhouse/BUILD_NOTES.md](../../docs/clubhouse/BUILD_NOTES.md).

### Generated tables

<!-- AUTOGEN:clubhouse-design-tokens:start (node scripts/clubhouse/design-language.mjs; do not edit inside) -->
Generated from `src/clubhouse/styles/tokens.css` (the light root and the dark root). Ratios are WCAG 2.x, alpha composited, measured against the token named after each ratio (`card-bg` is the ivory card, `workspace` the linen page base). Edit tokens.css, then run `node scripts/clubhouse/design-language.mjs`.

The page paint, once for every page, pushed screen and page copy: `var(--ch-light-canvas), var(--ch-light-paper), var(--ch-workspace)`.

#### Page and surfaces

| Token | Light | Dark | Role | On the page, light | On the page, dark |
|---|---|---|---|---|---|
| `--ch-workspace` | `#f4f3ec` | `#101411` | The linen page, under the light and the paper tint (S1.1) | — | — |
| `--ch-bg-page` | `#f4f3ec` | `#101411` | The recessed page: desktop main column, inset grouped lists (S1.2) | 1.00 | 1.00 |
| `--ch-card-bg` | `#fefdf9` | `#2f3530` | The one card; `--ch-bg-surface`, sheets, the chart paper and bubbles name it (S1.3) | 1.09 | 1.48 |
| `--ch-bg-surface` | `#fefdf9` | `#2f3530` | Same card | 1.09 | 1.48 |
| `--ch-bg-elevated` | `#fffefb` | `#39413a` | Raised surfaces: menus, popovers, the secondary key (S1.6) | 1.10 | 1.76 |
| `--ch-bg-subtle` | `#eef2ef` | `#181d19` | Tiles and wells inside a card; `--ch-well-bg-flat` names it | 1.02 | 1.09 |
| `--ch-bg-selected` | `#e1eee5` | `#3a423b` | Selected row or option, always with a non-colour cue (S1.8b) | 1.07 | 1.79 |
| `--ch-feature-bg` | `radial-gradient(ellipse at 100% 0%, rgb(210 187 111 / 0.16), transparent 65%), linear-gradient(125deg, #104e35, #093924)` | `radial-gradient(ellipse at 100% 0%, rgb(210 187 111 / 0.16), transparent 65%), linear-gradient(125deg, #104e35, #093924)` | The one deep green feature card per view | — | — |

#### Ink

| Token | Light | Dark | Role | Light ratios | Dark ratios |
|---|---|---|---|---|---|
| `--ch-text-primary` | `#1c1b18` | `#f1ecdf` | Titles, values | 16.92 on card-bg, 15.48 on workspace | 10.64 on card-bg, 15.75 on workspace |
| `--ch-text-secondary` | `#2b2925` | `#e2dccd` | Meta, notes, row subtitles | 14.26 on card-bg, 13.05 on workspace | 9.18 on card-bg, 13.58 on workspace |
| `--ch-text-tertiary` | `#3a3833` | `#e2dccd` | Axis labels, timestamps; never a sentence | 11.50 on card-bg, 10.53 on workspace | 9.18 on card-bg, 13.58 on workspace |
| `--ch-ink-500` | `#514e47` | `#c4bdad` | Placeholder and the quietest text (S1.7) | 8.15 on card-bg, 7.46 on workspace | 6.71 on card-bg, 9.94 on workspace |
| `--ch-accent-ink` | `#155a39` | `#7cc79b` | Links and accent text; `--ch-accent` is the fill, never text | 8.08 on card-bg, 7.39 on workspace | 6.28 on card-bg, 9.29 on workspace |
| `--ch-on-green-ink` | `#f4eedd` | `#f4eedd` | Text on the green frame and feature card |  |  |
| `--ch-text-on-accent` | `#ffffff` | `#f4eedd` | Text on a primary key | 6.47 on primary-bg | 2.12 on primary-bg |

#### Edges

| Token | Light | Dark | Role | Light ratios | Dark ratios |
|---|---|---|---|---|---|
| `--ch-card-ring` | `#cbd6cc` | `rgb(241 236 223 / 0.08)` | The card edge, drawn as `0 0 0 1px` (S1.4); a boundary, not a 3:1 line | 1.47 on card-bg, 1.35 on workspace | 1.25 on card-bg, 1.20 on workspace |
| `--ch-separator` | `rgb(28 27 24 / 0.1)` | `rgb(241 236 223 / 0.1)` | Row hairlines, inset 16 from the leading edge | 1.22 on card-bg | 1.33 on card-bg |
| `--ch-input-edge` | `#66625a` | `#8e897c` | Every box a person types or picks in, 1.5px, on its own tint `--ch-input-bg` (owner, 2026-12-22; 3:1) | 5.96 on card-bg, 5.46 on workspace, 5.57 on input-bg | 3.60 on card-bg, 5.33 on workspace, 4.90 on input-bg |
| `--ch-border-control` | `#66625a` | `#8e897c` | Checkboxes, chips, switch off-ring, chart track rings (S1.8, 3:1) | 5.96 on card-bg, 5.46 on workspace | 3.60 on card-bg, 5.33 on workspace |
| `--ch-border-focus` | `#1f6b45` | `#6db488` | Keyboard focus ring, 2px | 6.35 on card-bg, 5.81 on workspace | 5.10 on card-bg, 7.55 on workspace |

#### Data marks

| Token | Light | Dark | Role | Light ratios | Dark ratios |
|---|---|---|---|---|---|
| `--ch-chart-gain` | `#0f5233` | `#a9e0c0` | Gain text and signed numbers (S2.5) | 9.07 on card-bg | 8.44 on card-bg |
| `--ch-chart-loss` | `#7a4500` | `#f5c982` | Loss text and signed numbers (S2.5) | 7.70 on card-bg | 8.11 on card-bg |
| `--ch-chart-gain-fill` | `#0b3a25` | `#c2f2d3` | Gain bars and marks | 12.53 on card-bg, 9.42 on chart-track | 10.12 on card-bg, 7.51 on chart-track |
| `--ch-chart-loss-fill` | `#b06e0e` | `#b36c10` | Loss bars and marks; 3:1 on the card and on the track itself | 4.06 on card-bg, 3.05 on chart-track | 3.03 on card-bg, 2.25 on chart-track |
| `--ch-chart-flat` | `#6b675f` | `#a39d90` | Steady or within-noise marks, drawn in ink | 5.53 on card-bg, 4.16 on chart-track | 4.65 on card-bg, 3.45 on chart-track |
| `--ch-chart-line` | `#1f6b45` | `#6db488` | The series line, 2px, one dot on the newest round (S2.4) | 6.35 on card-bg | 5.10 on card-bg |
| `--ch-chart-zero` | `#5f5c55` | `#ada697` | Mean and zero rules, 1px dashed | 6.55 on card-bg | 5.19 on card-bg |
| `--ch-separator-chart` | `#8a867c` | `#7a7568` | Gridlines, 1px, dashed 2 4, at most three (S2.2) | 3.57 on card-bg | 2.73 on card-bg |
| `--ch-chart-track` | `#e3ddcf` | `#414941` | Bar and progress tracks, ringed with `--ch-chart-track-ring` (S2.6) | 1.33 on card-bg | 1.35 on card-bg |
| `--ch-chart-par` | `#c9c2b1` | `#3a403b` | Par segments, ringed like the track | 1.74 on card-bg | 1.18 on card-bg |
| `--ch-chart-gilt` | `#927840` | `#c9ad74` | Qualifying line and its legend key | 4.14 on card-bg | 5.81 on card-bg |
| `--ch-score-under` | `#0f5233` | `#a9e0c0` | Under par, text and rings: the gain (MOTION-AND-VISUAL 4.7) | 9.07 on card-bg | 8.44 on card-bg |
| `--ch-score-under-fill` | `#0b3a25` | `#c2f2d3` | A filled under-par mark or hole chip, under `--ch-score-fill-ink` (4.7) | 12.53 on card-bg, 11.92 on score-fill-ink | 10.12 on card-bg, 12.45 on score-fill-ink |
| `--ch-score-birdie-fill` | `#2a7d53` | `#5fa57a` | The scoring mix and live beads: birdie, a step lighter than eagle or better | 4.96 on card-bg, 2.53 on score-eagle-fill | 4.27 on card-bg, 2.37 on score-eagle-fill |
| `--ch-champagne-100` | `#efe6d2` | `#2b2619` | Attention (4.7): a due date and the personal-best badge, with `--ch-champagne-ink` | 1.22 on card-bg, 7.74 on champagne-ink | 1.20 on card-bg, 7.96 on champagne-ink |
| `--ch-chart-flag` | `#b03a2e` | `#ef8576` | The pin flag, drawn as on the course | 5.91 on card-bg | 4.95 on card-bg |
| `--ch-flag` | `#8f1f18` | `#f28b7d` | Errors and destructive actions: red means nothing else (4.7) | 8.68 on card-bg | 5.24 on card-bg |

#### Keys

| Token | Light | Dark | Role | Light ratios | Dark ratios |
|---|---|---|---|---|---|
| `--ch-primary-bg` | `#1f6b45` | `#6db488` | Primary key, solid (no gradient) | 6.35 on card-bg | 5.10 on card-bg |
| `--ch-primary-bg-hover` | `#1a5c3b` | `#7cc095` | Primary key, hover | 7.82 on card-bg | 5.88 on card-bg |
| `--ch-primary-bg-press` | `#0f4a2f` | `#5ea67a` | Primary key, pressed | 10.11 on card-bg | 4.31 on card-bg |
| `--ch-btn-secondary-bg` | `#ddebe1` | `#24412f` | Secondary key | 1.21 on card-bg | 1.12 on card-bg |

#### The one toggle

| Token | Light | Dark | Role |
|---|---|---|---|
| `--ch-well-bg` | `#ddd8ca` | `#0d110e` | The toggle well (recessed linen) |
| `--ch-well-shadow` | `inset 0 2px 3px rgb(28 25 18 / 0.2), inset 0 4px 10px -2px rgb(28 25 18 / 0.16), inset 0 -1px 0 rgb(255 255 255 / 0.55), inset 0 0 0 1px rgb(28 25 18 / 0.13), 0 1px 0 #fff, 0 0 0 1px rgb(255 255 255 / 0.35)` | `inset 0 2px 3px rgb(0 0 0 / 0.5), inset 0 4px 10px -2px rgb(0 0 0 / 0.4), inset 0 0 0 1px rgb(0 0 0 / 0.4), 0 1px 0 rgb(255 255 255 / 0.05)` | Its inset |
| `--ch-seg-on-bg` | `#1f6b45` | `#6db488` | The raised green pill |
| `--ch-seg-on-shadow` | `none` | same | Its soft drop shadow |
| `--ch-seg-on-ink` | `#ffffff` | `#082b1c` | The pill label |

#### The four named elevations

| Token | Light | Dark | Role |
|---|---|---|---|
| `--ch-elevation-flat` | `0 0 0 0 transparent` | same | Flat: on the surface, no lift (pills, chips, strips, bubbles) |
| `--ch-elevation-card` | `0 0 0 1px #cbd6cc, 0 3px 8px -3px rgb(24 54 42 / 0.15)` | `0 0 0 1px rgb(241 236 223 / 0.08), 0 2px 5px -2px rgb(0 0 0 / 0.2)` | Card: every card (MOTION-AND-VISUAL 4.6) |
| `--ch-elevation-raised` | `0 0 0 1px rgb(28 25 18 / 0.1), 0 2px 6px rgb(28 25 18 / 0.08), 0 28px 56px -12px rgb(28 25 18 / 0.5)` | `0 0 0 1px rgb(241 236 223 / 0.1), 0 2px 6px rgb(0 0 0 / 0.36), 0 28px 56px -12px rgb(0 0 0 / 0.72)` | Raised: menus, the palette, pins, a lifted control (MOTION-AND-VISUAL 4.6) |
| `--ch-elevation-overlay` | `0 0 0 1px rgb(28 25 18 / 0.1), 0 2px 6px rgb(28 25 18 / 0.08), 0 28px 56px -12px rgb(28 25 18 / 0.5)` | `0 0 0 1px rgb(241 236 223 / 0.1), 0 2px 6px rgb(0 0 0 / 0.36), 0 28px 56px -12px rgb(0 0 0 / 0.72)` | Overlay: sheets, dialogs, popovers, toasts (the raised step today) |
| `--ch-scrim` | `rgb(28 25 18 / 0.24)` | `rgb(2 6 4 / 0.58)` | The scrim under a sheet or dialog |

#### Motion roles

| Token | Light | Dark | Role |
|---|---|---|---|
| `--ch-motion-press-in` | `180ms cubic-bezier(0.29, 0.51, 0.03, 1)` | same | A press going down |
| `--ch-motion-press-out` | `300ms cubic-bezier(0.29, 0.51, 0.03, 1)` | same | A press let go |
| `--ch-motion-popup-in` | `600ms cubic-bezier(0.29, 0.51, 0.03, 1)` | same | A menu, popover or toast arriving |
| `--ch-motion-popup-out` | `300ms cubic-bezier(0.29, 0.51, 0.03, 1)` | same | One leaving |
| `--ch-motion-sheet-in` | `600ms cubic-bezier(0.29, 0.51, 0.03, 1)` | same | A sheet or pushed panel rising |
| `--ch-motion-sheet-out` | `300ms cubic-bezier(0.29, 0.51, 0.03, 1)` | same | One leaving |
| `--ch-motion-page` | `525ms cubic-bezier(0.29, 0.51, 0.03, 1)` | same | A push or a pop |

#### Radii

| Token | Value |
|---|---|
| `--ch-radius-sm` | `8px` |
| `--ch-radius-md` | `12px` |
| `--ch-radius-lg` | `16px` |
| `--ch-radius-xl` | `20px` |
| `--ch-radius-full` | `999px` |
| `--ch-radius-card` | `16px` |
| `--ch-radius-seg` | `calc(19 * var(--ch-type-k) + var(--ch-seg-inset))` |
| `--ch-radius-xs` | `4px` |
| `--ch-radius-bubble` | `18px` |
| `--ch-radius-tail` | `6px` |
| `--ch-radius-sample` | `2px` |
| `--ch-radius-composer` | `26px` |
| `--ch-radius-panel` | `22px` |
| `--ch-radius-sheet` | `20px` |

#### Type roles

| Role | Token | Desktop: weight, size / leading | Phone: weight, size / leading |
|---|---|---|---|
| Large title: the page title | `--ch-type-large-title` | 700, 34 / 41 | 700, 34 / 41 |
| Title: card hero titles, a hole number | `--ch-type-title` | 600, 22 / 28 | same |
| Headline: card heads, bar titles, row titles that lead | `--ch-type-headline` | — | — |
| Body: prose, CoachHelm answers | `--ch-type-body` | — | — |
| Callout: row titles, controls, secondary prose | `--ch-type-callout` | — | — |
| Footnote: row meta, eyebrows, captions under figures | `--ch-type-footnote` | — | same |
| Caption: axis labels, legends, chips | `--ch-type-caption` | — | same |
| Hero figure, tabular: the one number a screen leads with | `--ch-type-figure-hero` | 600, 56 / 1 | 600, 44 / 1 |
| Row figure, tabular: scores and averages in rows | `--ch-type-figure` | 600, 15 / 20 | 600, 17 / 22 |
| Display (Title 1): a heading or big figure inside a card, at 28 | `--ch-type-display` | 600, 28 / 34 | same |
| Display large (Large Title): the same at 34 | `--ch-type-display-xl` | 600, 34 / 41 | same |
| Subhead (Subheadline): a row name, a second line, a label or a row figure at 15, under the phone body | `--ch-type-subhead` | 400, 15 / 20 | same |
| Detail: a row title, a control or a second line at 14, the same on phone and desk | `--ch-type-detail` | 500, 14 / 20 | same |

Sizes are at the default Text Size: every role multiplies by `--ch-type-k`, so text follows iPhone Text Size.
<!-- AUTOGEN:clubhouse-design-tokens:end -->
