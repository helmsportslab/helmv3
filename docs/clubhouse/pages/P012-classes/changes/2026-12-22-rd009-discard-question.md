# Changelog

## 2026-12-22 — Import schedule asks before it drops pasted text

```text
Design package: RD-009 audit, issue I-79
PR/commit:      #3136
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Closing Import schedule with text pasted in asks "Discard your changes?" first
  (CH-8509), also while the text is being read. Before, the text went without a
  word. An empty sheet, a finished import and one that is saving do not ask.
  "Start over?" (CH-12504) is unchanged. `classes.test.tsx` holds it.
