# Changelog

## 2026-12-22 — Closing an edit asks before it drops what was typed

```text
Design package: RD-009 audit, issue I-79
PR/commit:      #3136
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- New shared piece `ui/DiscardAsk.tsx` (`useDiscardGuard`, `DiscardAsk`): a form
  in a pop-up asks "Discard your changes?" before it closes with changes, by
  Cancel, the X, Esc, a swipe down or a press outside. It is the question the
  phone's edit sheets already ask (CH-8509). A form with nothing changed closes
  at once, and nothing closes a form while it saves.
- Each form that uses it says so in its own page notes.
