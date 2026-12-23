# Changelog

## 2026-12-22 — Edit prospect asks before it drops changes

```text
Design package: RD-009 audit, issue I-79
PR/commit:      #3136
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Closing Edit prospect with changes asks first (CH-8509): "Discard your
  changes?" on the desk, the action sheet every phone edit sheet uses on the
  phone. Before, the changes went without a word. New prospect still keeps its
  draft and never asks. `recruiting.test.tsx` holds both.
