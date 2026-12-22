# The plan helper knows which plan is open

## 2026-12-21 — builder helper

```text
Design package: none (no change to what is drawn)
PR/commit:      agent/ask-maximize
Contract IDs:   none
Actions:        none
Data impact:    none (the plan's id goes with the question; the server checks it is the team's)
Held items:     none
```

### Changed

- The builder's CoachHelm helper sends the id of the open plan with its
  request, so "this plan" is read as the plan on screen.

### Checked

- `practice-states.test.tsx`: the request carries the plan's id.
