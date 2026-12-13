# P001 — Changelog

## 2026-12-13 — Shell: no skip link on phone, and the hero lip

```text
Design package: none (signed-in iPhone 18 Pro passes, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/shell.css`: the phone hides Skip to content (it has no sidebar to
  skip, and VoiceOver read its 10px strip first on every page).
- `styles/shell.css`: the sheet's lip under the hero bar takes the bar's
  green, so no darker corner blocks show on the coach's Home.

### Why

- Signed-in iPhone 18 Pro passes at default and the largest text sizes.

### Verification

- Simulator screenshots in light, dark and the largest text size.
