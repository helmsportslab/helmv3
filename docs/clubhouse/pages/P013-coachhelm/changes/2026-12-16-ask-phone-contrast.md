# P013 — Changelog

## 2026-12-16 — CoachHelm Ask: phone paint, contrast, scheduled publish receipt

```text
Design package: none (bug fix from Nick's phone screenshots; contrast floor 7:1 for phone body text)
PR/commit:      #3040 (claude/amazing-goodall-jkqlgd)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `chat/parts/ConfirmCard.tsx` (Receipt): a hold more than a minute away no longer
  draws the seconds ring ("2273452547") or "Publishes in N seconds"; it shows a
  clock and "Not saved yet. Publishes Thu 2:00 PM." (or only "Not saved yet." past 14 days).
- `chat/studio/sample-said.ts`, `Chart.tsx`, `components.tsx`, `visual/CoachComposition.tsx`:
  a block drops its own "N rounds each" only when the footer already states that sample.
- `styles/coachhelm-ask.css`: Ask paints the canvas's ivory (`--ch-page-paint`) like Rounds and Qualifiers, not flat workspace.
- `styles/coachhelm-ask-v2.css`: Holding chip ink and source index reach 7:1; the jump-to-latest button is opaque green.

### Why

- Nick's phone screenshots: broken countdown, low contrast, flat paint. Chromium 390 px only; WebKit pass still open.
