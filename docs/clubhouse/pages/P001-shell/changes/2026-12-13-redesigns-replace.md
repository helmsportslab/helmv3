# P001 — Changelog

## 2026-12-13 — The redesigns replace what was there

The section menu, the one-at-a-time bell and the section bar replace what was
there.

```text
Design package: docs/clubhouse/section-menu, docs/clubhouse/notifications (prototypes)
PR/commit: agent/clubhouse-redesign-train
Contract IDs: CTL-P001-063 (menu button), CTL-P001-064 to 082 (bell)
Actions: none new
Data impact: none (the bell's server keep column stays on HOLD; Keep until tomorrow is on the device)
Held items: migration 20261212150000_golf_bell_card_data_and_keep (HELD.md)
```

### Changed

- Owner, 13 Dec 2026: "No flags, just build it and replace what's in there."
  `clubhouse_section_menu` and `clubhouse_bell_focus` are gone from
  `config/feature-flags.yml`; the new pieces are the only phone path.
- The section menu is the phone's one section switcher. The section strip
  (`shell/SectionStrip.tsx`), the chevron on the bar's title
  (`SectionTrigger`) and the bar's swipe between sections are removed.
- Every section's phone bar is the prototype's: the round menu key, the
  GolfHelm disc and the section's name, then the page's own action,
  CoachHelm's wheel and the bell, each a 40px glass disc on the green
  (`shell.css`, `section-menu.css`). A section page that has an action (Team
  Hub's plus, Calendar's, Roster's) keeps the bell and CoachHelm beside it.
  The CoachHelm key on the phone is the wheel alone, as the prototype draws
  it; its name is the key's label.
- The bell opens the one-at-a-time sheet on every phone; the stacks
  (`shell/BellStacks.tsx`) are removed. The kinds' glyphs moved to
  `shell/notification-kind.ts`.

### Verification

- WebKit 390 pictures of the bars, the menu and the bell in
  `~/helm-audit-runs/2026-12-13-clubhouse-team-hub/topbar/`.
