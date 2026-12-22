# Few samples, one rule

## 2026-12-21 — `lib/few-sample.ts`

```text
Design package: docs/clubhouse/coachhelm-ask (option A)
PR/commit:      agent/ask-ui
Contract IDs:   none
Actions:        none
Data impact:    none (it reads the counts the figures already carry)
Held items:     none
```

### Changed

- New shared helper: a figure on fewer than 5 attempts or 3 rounds is "few"
  (`fewOf`), its count reads "1 of 2" for a rate and "from 2" for the rest
  (`fewCount`), and one key says what a hollow mark means (`fewKey`). Ask's
  charts are its first user.

### Why

- A line that fell from 50% to 0% did not say the last point was two putts.

### Verification

- `src/clubhouse/lib/__tests__/few-sample.test.ts`.
