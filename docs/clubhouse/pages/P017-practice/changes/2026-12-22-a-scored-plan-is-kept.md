# P017 — Changelog

## 2026-12-22 — A plan with players' scores can't be deleted

```text
Design package: none (found reviewing PRAC-C16)
PR/commit:      agent/calendar-practice-tournaments
Contract IDs:   R16, CH-13082, CH-17008
Actions:        deletePracticePlan, undoPracticePlanDraft
Data impact:    none; a delete that would have removed scores is refused
Held items:     none
```

### Changed

- A plan that was taken down is a draft again. Deleting it used to delete the
  drill scores players had entered on it. It is refused now, and the coach is
  told how many scores it holds. If the scores can't be read, nothing is
  deleted.
- CoachHelm's Undo on a plan it just saved follows the same rule and only takes
  back a draft.
- The delete sheet no longer says "Players never saw it".
- Back from a plan opened in CoachHelm, and the Documents link, go to their own
  pages. "Start blank" names the button.

### Verification

- Unit tests beside each change.
