# P001 — Changelog

## 2026-12-23 — The search field is there from the first drawing

```text
Design package: none (root cause HOME-C23)
PR/commit:      agent/home-loading-and-first-round
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     the colors of the not-found page: with the redesign
```

### Changed

- On a computer the server draws the top bar's search field, so the bar no
  longer shifts when the page wakes up. The key caps appear once the browser
  has said which keyboard it has. A phone still shows its search button.

### Verification

- `src/clubhouse/shell/command/__tests__/search-pill.test.tsx`.
