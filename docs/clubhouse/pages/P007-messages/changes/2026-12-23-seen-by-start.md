# Changelog

## 2026-12-23 — Seen by counts only people who can see the message

```text
Design package: none (from the review of #3161)
PR/commit: draft pull request on agent/messages-seen-by-start
Contract IDs: CH-7608, CH-7609
Actions: none
Data impact: none; reads one more column of the members' rows once it exists
Held items: shows once 20261223050000_golf_message_seats.sql is applied
```

### Changed

- Somebody added to a chat reads it from their start on, so they can never open
  an earlier message. "Seen by 4 of 11" still counted them in the 11, and once
  they opened the chat, in the 4. They are now in neither number and not in the
  list, on messages from before their start. From their start on they count like
  everyone else.
- If nobody but the sender can see the message, there is no receipt.
