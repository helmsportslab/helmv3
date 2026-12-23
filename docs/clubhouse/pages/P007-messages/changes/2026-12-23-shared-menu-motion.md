# P007 — Changelog

## 2026-12-23 — The + and Mute menus open as every other menu does

```text
Design package: none (Messages fixes, item 47)
PR/commit:      claude/youthful-pasteur-u8jaek
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The composer's + menu and the mute menu use the shared menu motion
  (`lib/menu-motion.ts`) in place of springs of their own. Reduce Motion fades.

### Verification

- `lift-motion.test.tsx`, `d-details-motion.test.tsx`, `composer-v2.test.tsx`.
