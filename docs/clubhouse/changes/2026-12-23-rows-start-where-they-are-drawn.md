# Rows start a move from where they are drawn

`src/clubhouse/lib/drawn-offset.ts` is new: it reads how far an element is drawn
from its own place, and at what scale, while it is still moving. The qualifier
boards use it so a second change part way through a move carries on from the
row's current spot instead of jumping. `lib/motion.ts` loses `enterOverPx`,
which nothing reads now that a new row no longer overshoots.
`styles/qualifier-board-v2.css` adds the line that shows a qualifier's own
description under the board's head.
