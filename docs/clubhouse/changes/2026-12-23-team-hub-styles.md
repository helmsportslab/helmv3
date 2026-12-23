# Clubhouse cross-page changes

## 2026-12-23 — Team Hub's styles and one track color

```text
Design package: none (root causes EAR-C5, C81)
PR/commit:      agent/people-batch
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/tokens.css` has `--ch-hn-track`, a bar track that reads 3:1 against a
  card.
- `styles/team-hub.css`: bars use that track, and a post's attachments sit on a
  line of their own.

### Verification

- `screens/hub/__tests__/hub-tab-css.test.ts`, `hub-plates.test.tsx`.
