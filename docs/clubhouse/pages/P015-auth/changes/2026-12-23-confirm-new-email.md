# P015: Sign in and sign up, changelog

## 2026-12-23 — The email-change link says what happened

```text
Causes:         SET-C25 (settings-13)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     the live sign-in settings must allow /golf/confirm-email
```

The link in "Confirm your new email" came back through the sign-in callback,
which can only finish in the browser that asked. Opened anywhere else the change
was made and the person saw a plain sign-in page. It now lands on
`/golf/confirm-email`, which says the change is made, that the other address
still has a link to open, or that the link is old or used. Sign in also explains
`?error=auth_failed`, which it used to ignore.
