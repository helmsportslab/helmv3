# P001 — Changelog

## 2026-12-13 — The consent sheet's intro scrolls with the rest at the largest text size

A WebKit check of #2988 at 402 px found that at the largest text size (reading
scale 2.353) the consent sheet's head scrolled on its own (548 px of content in
322 px) and cut the intro mid-line ("made by Anthropic").

```text
Design package: none (the shell's existing sheet: Modal)
PR/commit: agent/app-store-privacy
Contract IDs: none new (CTL-P001-084, CTL-P001-085, CTL-P001-086 unchanged)
Actions: none new
Data impact: none
Held items: none
```

### Changed

- `shell/CoachHelmConsent.tsx`: the intro ("CoachHelm’s answers are written by
  Claude, an AI model made by Anthropic…") is no longer the Modal's
  `description`, which sits in the head. It is the first paragraph of the
  sheet's scrolling body (`.ch-consent__intro`), so the head holds only the
  title and everything long scrolls together. The shared Modal is unchanged.
- The provider's gate now also carries `viewer` (coach or player), so Settings
  can word the choice for a player (see P008's note of the same date).

### Verification

- Unit: `shell/__tests__/coachhelm-consent.test.tsx` (the head holds only the
  title; the intro is in the body).
- Playwright WebKit, 402 px, staging demo player, at default, XXL
  (`--ch-type-scale` 1.353) and the largest size (`--ch-type-scale-read`
  2.353): the head is 62 / 78 / 78 px and never scrolls (scrollHeight equals
  clientHeight); the body scrolls (584 / 984 / 2696 px of content) to the end,
  privacy link included; Not now and Allow are 44 px tall and stay on screen.
  Pictures in `~/helm-audit-runs/2026-12-13-app-store-privacy/webkit-r4/`.
