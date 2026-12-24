# Shell — Changelog

## 2026-12-23 — The menu button on inner pages has cream lines

```text
Design package: "RD-007 Build: TestFlight fixes" (Doc), fix 3
PR/commit:      claude/rd-007-testflight-fixes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- On a pushed page's bar (`data-phone='page'`) the menu button has the cream
  lines and soft disc it has on Home, with a pressed fill and the dark-ground
  focus ring (champagne, not the Doc's cream: CONS-36 allows one ring).

### Verification

- `__tests__/menu-inner-page-css.test.ts`; WebKitGTK at 390 (rest, pressed,
  dark). The focus ring was not seen in a picture. Not checked on an iPhone.
