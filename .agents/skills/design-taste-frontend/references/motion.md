# Motion

Clubhouse motion goes through `src/clubhouse/lib/motion.ts` and honors reduced motion. Content is visible on the first
frame: no entrance stagger, no scroll reveals, no counting figures on load. Use motion only to answer a touch or to show
what changed.

- **Hover** answers in colour and fill, not lift: a button changes its fill, a linked card its border or heading, a text
  link draws its line.
- **Press** answers at once with a small scale (about .97) or a fill.
- **State changes** (tabs, accordions, menus) are short, about 180ms, and close faster than they open. Sheets and
  dialogs take a little longer, about 280ms.
- **Move the affected object,** not the page around it. The new value or row changes where it stands.
- **One move on one element.** Never stack two on a parent and its child; the travel adds up.
- Animate transform and opacity. Never height, padding or layout.
- No bounce or overshoot unless the native gesture itself has it. Never on a data change.
- Every animation can be interrupted and reversed. Check it halfway and backwards.
- Reduced motion shows the finished state at once, complete.
- No loop on a background, heading or whole card. No scroll hijacking. Nothing that hides words someone stopped to read.
