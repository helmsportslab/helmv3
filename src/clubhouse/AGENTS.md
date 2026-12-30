# Clubhouse (GolfHelm's coach and player UI)

Every coach and player sees Clubhouse; Fairway's primitives, tokens and motion do not apply here
(Fairway now serves only `/golf/admin`, BaseballHelm and the CRM).

## Authorities, in order
1. For behavior and data: the live code in this tree. For looks, item 2 comes
   first and today's code last.
2. Design: `docs/design/DESIGN_GUIDE.md` (must-meets, principles, Nick's decisions, who decides). A design Nick
   approved replaces today's look. Runtime values are in `styles/tokens.css` (scoped `--ch-*` tokens; change or add
   a token, never hard-code a value), listed in `design/refresh/DESIGN_LANGUAGE.md`.
3. Per page: `docs/clubhouse/pages/P###-*/` (contract, design, wiring) and its manifest in
   `config/clubhouse/pages/`. Who sees each address: `docs/clubhouse/generated/CLUBHOUSE_ROUTE_MAP.md`.
4. How today's code behaves, cited by D-number in comments: `docs/clubhouse/BUILD_NOTES.md`.
5. Current state and open decisions: `docs/clubhouse/STATUS.md`. Phone behavior: `docs/clubhouse/MOBILE.md`.

## Layout of this tree
`routes/` (one per dashboard address) → `screens/<feature>/` → shared `ui/` primitives, `shell/`
(frame, navigation, phone screens), `styles/`, `lib/` (motion, sheets, overlays). `gate.ts` decides
who gets Clubhouse. Preview fixtures render at `/clubhouse-preview`.

## Rules that are easy to break
- Reuse `ui/` before writing a component: `Modal`, `Menu`, `Button`, `Surface`, `Field`, `DataTable`.
- Content is readable as soon as it is on screen; an entrance never delays reading or tapping.
- Motion goes through `lib/motion.ts` and honors reduced motion (`lib/reduced-motion.ts`).
- Phone first: check 402 px (iPhone 17 Pro) in WebKit (`.claude/rules/browsers.md`); don't test every iPhone size.

## Checks
`npm run clubhouse:check` (manifests, tokens, catalog). For a screen, follow the `ux-check` skill.
