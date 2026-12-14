# P013 — Changelog

## 2026-12-12 — CoachHelm read: page letters honour the one-key shortcuts switch

```text
Design package: none (GitHub issue #2874)
PR/commit: agent/clubhouse-shortcuts-off (#2969)
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `read/ReadPage.tsx`: J and K (next and previous read) moved from its own
  `window` listener onto the shell's `usePageKeys`, which applies one guard
  (typing, overlays, an open modal, the desk gate) and the device's "One-key
  shortcuts" switch.

### Why

- WCAG 2.1.4: a person must be able to turn single-key shortcuts off, and each
  page guarded its letters differently.

### Verification

- `page-keys`, `command-layer`, `shortcuts` vitest suites and this page's own
  key test.
