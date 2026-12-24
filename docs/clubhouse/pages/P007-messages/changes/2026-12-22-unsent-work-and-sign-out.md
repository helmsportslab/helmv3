# P007 — Changelog

## 2026-12-22 — Nothing unsent is lost at a sign out, and waiting messages send from any page

```text
Design package: docs/clubhouse/pages/P007-messages/DESIGN.md
PR/commit:      claude/project-thread-m62o5x
Contract IDs:   CH-7036, CH-7037
Actions:        CTL-P001-100 (Stay signed in), CTL-P001-101 (Sign out and lose them)
Data impact:    none on the server; what this device keeps at a sign out
Held items:     none
```

### Changed

- A message written with no signal sends itself from any page once the signal is
  back. It used to wait until Messages was opened.
- Signing out sends waiting messages and Practice scores first. If some can't
  go, a dialog counts them and asks: stay signed in, or sign out and lose them.
- A session that runs out keeps what is unsent for the person who wrote it.
- A chosen sign out also clears half-written messages, CoachHelm questions and
  practice drafts, which used to stay in the tab.
- While the block list is unknown, the inbox line and search show nobody else's
  words.
- The pinned team chat carries the same name as its row in the list. The pin said
  "Team" (MSG-105).

### Only ever sent as its writer

A message or a Practice score that waited goes out only while the person who
wrote it is signed in. The device checks before each one, and the server checks
again: it refuses a send whose writer is not the signed-in person. With someone
else signed in, or nobody, the rest stays waiting under its writer's id and sends
at their next sign in, rather than reading Not delivered.

- `src/lib/golf/signed-in-as.ts`, `NOT_THE_WRITER_ERROR` in `message-outbox.ts`
- `sendGolfMessage(…, { writerId })`, `recordDrillScore({ writerId })`

### Decision

The rule is our own reading of two issues that pulled opposite ways, not an
owner pick. The sign-in email still stays on the device, as the owner chose on
13 December.

### Verification

- `src/clubhouse/lib/__tests__/sign-out.test.tsx`
- `src/clubhouse/__tests__/unsent-work.test.tsx`
- `src/hooks/golf/__tests__/use-golf-messages.offline-send.test.tsx`
- `src/clubhouse/lib/__tests__/kept-scores.test.ts`
- `src/app/golf/actions/__tests__/practice-scores.test.ts`
- `src/app/actions/__tests__/send-message-notify-anyway.test.ts`
