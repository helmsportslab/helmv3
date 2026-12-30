# Shared pieces — 2026-12-22 — what a person wrote is theirs until it sends or they let it go

`lib/unsent-work.ts` is one place for messages and Practice scores that have not
sent. `lib/sign-out.ts` uses it.

| Way out | What happens to what is unsent |
| --- | --- |
| Sign out, in the shell | Sent first, for up to 8 seconds; the rest is asked about (CH-7036) |
| Sign out with no shell on screen | Kept under that person's id |
| The session runs out | Kept under that person's id |
| The account is deleted | Cleared |

- Drafts a person typed (messages, CoachHelm questions, forms) are cleared at a
  sign out they chose. Nobody who signs in next on the device finds them.
- `chSignOut()` now answers false when the person chose to stay. A button that
  calls it has to become usable again.
- `clearOutboxes(userId)` replaces `clearAllOutboxes()`, so one person's sign
  out
  no longer empties another's.
- A kept message or score sends only while its writer is the signed-in person.
  `lib/golf/signed-in-as.ts` asks the device before each one, and the server
  refuses a mismatch, so it stays kept instead.
- Offline rounds are not part of this and are untouched.
