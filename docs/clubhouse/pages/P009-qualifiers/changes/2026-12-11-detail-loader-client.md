# Qualifiers — Changelog

## 2026-12-11 — The detail loader can take a client (Ask digests)

```text
Design package: CoachHelm Ask digests
PR/commit: agent/ask-digest
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `loadQualifierDetail` takes an optional client as its second argument. The
  page leaves it out and reads with the session as before. The Ask digest cron
  (no session) passes the service-role client, so a qualifier digest's squad,
  places and rounds are the board this page draws. Nothing on the page changed.
