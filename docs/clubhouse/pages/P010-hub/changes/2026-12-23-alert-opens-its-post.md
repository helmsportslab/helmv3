# P010 — Changelog

## 2026-12-23 — An announcement alert opens its own post

```text
Design package: none (the audit's Messages list)
PR/commit:      agent/messages-rest
Contract IDs:   none
Actions:        none
Data impact:    new alerts carry their post's address; older ones still open the list
Held items:     none
```

### Changed

- The alert for an announcement opens that post, with "Got it" in view. It used
  to open the top of the list (messages-28).
- A second post's link, opened while Announcements is on screen, opens that post
  too. It used to scroll to it and leave it folded.

### Verification

- `src/clubhouse/__tests__/wiring-p001-notification-links.test.ts`.
