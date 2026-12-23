# Changelog

## 2026-12-22 — A half-made group is kept on the phone

```text
Design package: RD-009 audit, issue I-79
PR/commit:      #3136
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- New message on the phone keeps a coach's half-made group, its people and its
  name, until the group exists, as it already kept the first message. Cancel, Esc
  and the edge swipe back all lost them before. Nothing asks, because nothing is
  lost. A prefilled group and "Message the team" still start from their own, and
  anyone blocked since is left out. `messages.test.tsx` holds it.
