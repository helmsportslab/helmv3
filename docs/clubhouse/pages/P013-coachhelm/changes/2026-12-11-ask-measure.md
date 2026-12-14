# P013 — Changelog

## 2026-12-11 — Thumbs on each Ask answer; a follow-up chip says which it was

```text
Design package: none (existing quiet keys `.sb` and ruled rows `.chips`)
PR/commit: agent/ask-measure
Contract IDs: CTL-P013-312 (Good answer), CTL-P013-313 (Bad answer), CTL-P013-314 (a reason row)
Actions: rateAnswer (src/app/golf/actions/coachhelm-feedback.ts), new
Data impact: writes golf_coachhelm_chat_feedback with the session client (RLS); reads the rater's own rows with the thread
Held items: 20261211120000_coachhelm_ask_measure.sql (the feedback table and five ledger columns); until it is applied a rating is kept on screen only
```

### Changed

- A settled answer in Ask (coach and player) has two thumbs before Copy in its
  foot. A thumb is saved on the tap and the reasons for it follow as ruled
  rows under the answer: Wrong numbers, Didn't answer my question, Too long,
  Chart was unclear (down) or Great answer (up). One tap on a reason saves it
  and folds the rows; nothing there is required. The same thumb again takes
  the rating back. A rating that did not save goes back and a toast says so.
- The thread reads back the coach's own ratings for the chat it opens. Quick
  chat and notices (a failed turn, a refusal) have no thumbs.
- A follow-up chip tells the server which chip it was (its position), so the
  question is stored as one that came from a chip. Nothing on screen changes.

### Why

- Nothing said whether an Ask answer helped. Thumbs and a fixed set of reasons
  are the signal the weekly usage report (`scripts/coachhelm/ask-usage-report.mjs`)
  counts.

### Verification

- `src/clubhouse/screens/coachhelm/chat/__tests__/answer-rating.test.tsx`;
  `src/app/golf/actions/__tests__/coachhelm-feedback.test.ts`.
- Playwright WebKit at iPhone 17 Pro width on `/clubhouse-preview/coachhelm-ask?state=answer`
  (coach and player): screenshots in `~/helm-audit-runs/2026-12-11-ask-measure/`.
