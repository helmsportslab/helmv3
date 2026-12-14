# P010 — Changelog

## 2026-12-12 — Team Hub: file icons are outlined round the fold

```text
Design package: none (GitHub issues, batch 1)
PR/commit: agent/clubhouse-issues-1 (#2964)
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `widgets.tsx`, `hub.css`: the file glyph is an inline SVG with one stroke round
  the folded corner, in place of a clip path that cut the border (#2857).

### Why

- The diagonal had no border.

### Verification

- WebKit 402 × 874 screenshot of `/clubhouse-preview/hub-player`.
