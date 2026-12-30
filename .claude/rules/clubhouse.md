---
paths:
  - "src/clubhouse/**"
  - "src/app/clubhouse-preview/**"
  - "docs/clubhouse/**"
---
# Clubhouse work
Designing or restyling: read `docs/design/DESIGN_GUIDE.md`, the one design guide (must-meets, principles, Nick's
decisions, who decides). Its evidence is `docs/design/UI_CONSTITUTION.md`, whose articles code cites ("Article XVII"). Before a new or redesigned screen, run step 0 of the `ux-check` skill (the
`design-researcher` agent). Before building or redesigning an interaction, search real implementations
first: the `clubhouse-component-discovery` skill (`npm run clubhouse:discover`).
Follow `src/clubhouse/AGENTS.md` (authorities, layout, primitives) and `docs/features/clubhouse/README.md`.
A changed screen is checked with the `ux-check` skill; its page doc in `docs/clubhouse/pages/` is updated
in the same change when the contract or design changed.
How today's code behaves (D-numbers, motion, haptics, named figures) is in `docs/clubhouse/BUILD_NOTES.md`: open it
when a comment or test points there. It describes the app; it does not limit a design.
