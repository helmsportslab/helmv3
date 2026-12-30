# Taste memory

Owner preferences recorded during redesigns. Each entry has the owner's
choice, the context, and my inference (marked). A verdict is about that design;
what governs a new one is in [DESIGN_GUIDE.md](DESIGN_GUIDE.md).

## 2026-12-09 · Readable first (Clubhouse, all screens)

- **Choice:** readability before decoration. Text on the page gradient lacked
  contrast; the fix is layout: content goes into cards and grouped lists
  (law 1, "text lives on a surface"), on desktop too. On the paint only the
  title and its one context line, passing at the paint's worst point at every
  time of day, light and dark: 4.5:1 body, 3:1 large, 7:1 the aim for phone
  body text and figures. Grey secondary text hard to read on a card is the
  same bug.
- **Also asked for:** "feels like butter" (every tap answers within 100 ms, the
  motion doctrine with no jank, layout jumps or skeleton flashes, everything
  interruptible) and "looks premium, Apple level" (one primary action per
  screen, one to three hero figures, every state designed), still GolfHelm:
  warm ivory, Augusta green, precise numbers.
- **Context:** the owner's overnight brief "GolfHelm ultra polish (full)";
  built on 10 Dec 2026 (`docs/clubhouse/CLUBHOUSE_AUDIT_2026-12-10.md`).
- **Inferred principle (high):** when a look and legibility conflict, legibility
  wins, and it is solved by structure (a surface) before colour.
- **Inferred (medium):** the Oct 2026 "flush, not so card heavy" Ledger sections
  are superseded wherever they leave text on the canvas.
- **Follow-up (2026-12-12, design lead, for the owner's review):** the "solved
  by a surface" half is narrowed. Legibility still wins and is measured at the
  paint's worst point. A section header, a hero figure and a grouped list's
  header and footer may sit on the page when they pass, as in iOS Settings and
  Health. Body text, notes and empty states stay in their container
  (DESIGN_LANGUAGE law 1).
- **Replaced (2026-12-30, Nick):** "You can have text without a card but there
  needs to be contrast if there is". Any text may sit on the page, body text,
  notes and empty states included. The contrast has to hold at the worst point
  behind it. This replaces the card parts of the entry above and Nick's 23 Dec
  "Never have text without a card".

## 2026-09-28 · Travel

- **Choice:** picked "A + B combined": a next-departure hero plus a
  run-of-show trip sheet, over "trip sheet only" and a "season strip" ledger.
- **Context:** the probe showed the screen is used as a logistics sheet
  (time, place, uniform, hotel); expenses are unused.
- **Inferred principle (medium):** lead with the answer to the user's next
  real-world action, even at the cost of a bigger change.
- **Follow-up:** called the first build "so basic"; the shipped version adds a
  boarding-pass hero, a season strip and a packing checklist.
