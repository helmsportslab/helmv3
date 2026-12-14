# P004 — Changelog

## 2026-12-13 — Stats: hollow bars explained, and the sheet top

```text
Design package: none (signed-in iPhone 18 Pro passes, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/stats/ScoringFeatureChart.tsx`: the chart key says what a hollow
  bar is ("hollow: one round that day") on screen, not only to VoiceOver.
- `styles/stats-redesign.css`: a sheet with no window row above it takes the
  phone's page top, and a section head sits 24 above and 8 below, nearer its
  own cards.

### Why

- Signed-in iPhone 18 Pro passes at default and the largest text sizes.

### Verification

- Simulator screenshots in light, dark and the largest text size.
