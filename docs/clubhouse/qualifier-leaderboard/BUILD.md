<!-- markdownlint-disable MD013 -->
# Build plan

The coach's phone board, with no feature flag (removed 17 Dec 2026, owner rule: no flags on redesigns). No deploy and no migration without Nick.

Stacked draft PRs:

1. Pure derivations: widgets, insights, race positions, fold stats, with unit tests.
2. Header band, fact tiles, concluded block, lock row + Reopen.
3. Player card, zones, cut lines, yet-to-post chips.
4. Fold.
5. Insights card (folded).
6. States: empty, first round, loading, error, offline.
7. Motion: first paint, new-round replay (extends useRankSlide), reduced motion.
8. Last seen (held migration, or localStorage behind the same flag).

Check each PR side by side with `prototype/index.html?o=5` at 390 pt, light and dark, then on a real iPhone.
