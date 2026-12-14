# Top bar: where each piece goes in today's Clubhouse

Read against `main` at 58758e0.

| Piece | Goes in | Replaces or uses |
| --- | --- | --- |
| `HelmGlyph` | `src/clubhouse/ui/HelmGlyph.tsx` | Draws the logo where `ui/HelmMark.tsx` is used in the shell (sidebar brand, phone top bar). Other HelmMark uses stay until Nick says otherwise. |
| Team switcher | `shell/Sidebar.tsx`, the `.ch-brand` block (line ~59) | Replaces `<BrandLine />` there. Moves the switch out of the Team group head (`teamSwitch`), which then reads "Team" as a plain heading, so the switch exists once. Styles from `components/top-bar.css`; the folded rule uses `.ch-app[data-ch-rail='folded']` as `styles/shell.css` does. |
| Top bar lead | `shell/TopBar.tsx`, desktop branch | Sidebar toggle and hairline before `.ch-topbar__crumbs`; first crumb reads the team name. |
| Search field | `shell/command/SearchPill.tsx` (desktop look) | Opens the glass palette instead of the current one. |
| Glass search | `shell/command/CommandLayer.tsx` and `Palette.tsx` | Same data (`commands.ts`, `people.ts`, `rank.ts`, `recent.ts`), new surface from `components/glass.css`. The top hit card and Rounds group are new reads. |
| Glass notifications | `shell/Bell.tsx`, desktop popover; cards from `BellFocus.tsx`, `BellCards.tsx` | The phone `BellSheet.tsx` is unchanged. |
| Page blur | `shell/ClubhouseShell.tsx` | Adds `.chg-blurred` to the app root while an overlay is open; the overlay is portalled outside it so it stays sharp. |
| iPhone Two groups | `shell/TopBar.tsx`, phone tab-root branch; styles from `components/phone-top-bar.css` | Replaces the logo disc (`.ch-topbar__team`) and the separate menu, CoachHelm and Bell buttons' rules in `shell/section-menu.css` (lines ~487 to 512). `MenuButton.tsx` and the section menu are unchanged. |
| Tokens | `styles/tokens.css` | Add the ones in `components/tokens-proposed.css`. |
