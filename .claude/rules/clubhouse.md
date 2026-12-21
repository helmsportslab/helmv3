---
paths:
  - "src/clubhouse/**"
  - "src/app/clubhouse-preview/**"
  - "docs/clubhouse/**"
---
# Clubhouse work
UI quality bar: `docs/design/UI_CONSTITUTION.md` (code cites its articles, e.g. "Article XVII"); read the article
that covers what you are building. Before a new or redesigned screen, run step 0 of the `ux-check` skill (the
`design-researcher` agent). Before building or redesigning an interaction, search real implementations
first: the `clubhouse-component-discovery` skill (`npm run clubhouse:discover`).
Follow `src/clubhouse/AGENTS.md` (authorities, layout, primitives) and `docs/features/clubhouse/README.md`.
A changed screen is checked with the `ux-check` skill; its page doc in `docs/clubhouse/pages/` is updated
in the same change when the contract or design changed.
The full design rules that code comments cite (owner decisions D-##, motion doctrine, named figures) are in
`docs/clubhouse/DESIGN_RULES.md`: open it when a comment or test points there.
