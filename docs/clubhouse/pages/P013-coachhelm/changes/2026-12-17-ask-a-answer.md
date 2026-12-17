# P013 — Changelog

## 2026-12-17 — CoachHelm Ask option A, step 4: the answer

```text
Design package: docs/clubhouse/coachhelm-ask (option A, BUILD step 4)
PR/commit:      agent/coachhelm-ask-4-answer
Contract IDs:   the foot's source names open a read (new control); thumbs and copy keep theirs
Actions:        none
Data impact:    none (the same turn, drawn differently)
Held items:     OPEN-DECISIONS 1-15 stay with the owner
```

### Changed

- With `clubhouse_coachhelm_ask_v2` on, an answer has no leaf. Its first
  sentence is the headline (21 semibold), and its **bold** phrase takes its
  tone: green, or the loss colour when the phrase or the rest of its clause
  says it is a loss ("approach is still costing him").
- The rest is body words at 17, and each figure (evidence, visual,
  composition) is a white card of its own, radius 22, with the card shadow.
- In option A the chart roles take option A's colours. Bars run on a soft
  rounded track in green, and a loss bar takes the loss colour. A trend's line
  and rounds are green, and its reference is a gold dashed rule. The one big
  figure is 44 semibold, green unless it is a loss. A visual's own head is the
  block title.
- A verified answer's mark is a green "Verified" tag on its first card.
- The foot is one source line ("From …", each name opens its read) and the
  thumbs and copy as round 44 pt keys on the left.
- Follow-ups are stacked white chips, sized to their words, with a green arrow
  before each.
- Today's look is unchanged: its leaf, two-sentence lead and source rows.

### Why

- BUILD.md step 4 of the owner's option A pick, and the owner's ask for more
  colour in the answer cards (17 Dec). With the flag off, nothing renders
  differently.

### Verification

- `ask-a-answer-thread.test.tsx` (the real thread, both looks, and a verified
  answer) and `prose-lead.test.tsx` (the one-sentence lead and the tone).
- Chromium at 390 x 844, light and dark: answer, visual, compose and verified.
  WebKit is not installed in this environment and was not run.
