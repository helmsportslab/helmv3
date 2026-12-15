# Section menu: decisions that are Nick's

Each has a recommendation. The spec and components follow the recommendation;
changing a call changes only the line named.

| # | Decision | Why it's open | Recommendation |
| --- | ---------- | --------------- | ---------------- |
| 1 | **Card cascade on open.** | `lib/motion.ts` bans routine staggers and `src/clubhouse/AGENTS.md` says content shows on the first frame. | **Decided by Nick, 2026-12-12: keep the cascade** (150 ms, then 35 ms apart). Add a named exception in `lib/motion.ts` when built. |
| 2 | **Figures counting up on open** (`73.4` rises from 66.1). | Count-ups are banned in `lib/motion.ts`. | **Decided by Nick, 2026-12-12: keep the count-up.** Named exception in `lib/motion.ts`; Reduce Motion draws the value at once. |
| 3 | **Replace the section strip.** The strip (title tap, pills under the bar) was approved 2026-10-12. | Two section switchers on the phone would confuse. | Replace it on the phone. Keep "pull the bar down" as a second way to open the menu. Update `phone/section-strip.md` to say superseded. |
| 4 | **Edge swipe to open.** | The left edge is the iOS back gesture (`edge-swipe.ts`). | No edge swipe to open; swipe to close only. |
| 5 | **CoachHelm glyph everywhere or phone only.** | The sidebar uses Lucide `BrainCircuit`; the new ship's wheel reads as Helm's own but needs `nav.ts`'s icon type widened. | Use it everywhere (sidebar, top bar, menu, CoachHelm page header), so CoachHelm has one face. |
| 6 | **Durations.** Open moves from the prototype's 460 ms to the kit's reveal beat, 520 ms (the same as a pushed screen); close from 300 to 280 ms. | Matching the kit keeps the app's rhythm, but it is 60 ms slower than what Nick saw. | Use the kit's beats. If 520 feels slow on the phone, change the one token `--ch-menu-in-dur`. |
| 7 | **Time-tail colour.** The prototype's brass `Today` / `Fri` measured 5.9:1, under the 7:1 phone body target. | Darker brass looks less gold. | `#644813` (7.9:1). Champagne stays only on the countdown pill, where it sits behind dark ink. |
| 8 | **Recruiting badge** (coach). | There is no "new prospect replies" count today. | No badge until that read exists. |
| 9 | **Which four tiles.** The rule (SPEC 2) picks CoachHelm, Calendar, Roster, Stats for a coach and CoachHelm, Calendar, Rounds, Team Hub for a player. | Usage data would settle it; none was read for this. | Ship these, look at which tiles get opened after two weeks, and swap a tile for a row if one is rarely used. |
| 10 | **Translucent panel.** The panel ground was 78–80% opaque ivory or green-black with no live blur. | Live `backdrop-filter` blur is costly on older iPhones and was part of the "AI look" Nick rejected. | Keep it flat, no blur. **Made opaque, 14 Dec 2026** (`--ch-menu-scrim`, light and dark): on Nick's iPhone the page beneath was legible between the cards ("Lowest average", stray letters), which read as broken; at 97% WebKit captures still showed a ghost of it. Flat, no blur. |
