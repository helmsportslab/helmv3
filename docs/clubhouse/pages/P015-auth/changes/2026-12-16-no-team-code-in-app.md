# P015 — Changelog

## 2026-12-16 — Onboarding's finish never offers a team code in the app

Joining by team code is web only (owner, 2026-12-14: no account creation or
team-code join in the app; see `2026-12-14-no-signup-in-app.md`): the proxy
sends the app's `/golf/join` to sign in. Onboarding's finish still offered
"Enter a team code" there when the player had no team, or their code failed,
so in the app it led back to sign in: a dead end (App Store readiness audit
2026-12-16).

```text
Design package: none
PR/commit: agent/appstore-polish
Contract IDs: none new (CTL-P015-080, CTL-P015-082 now web only; CTL-P015-081, CTL-P015-083 unchanged)
Actions: none new
Data impact: none
Held items: none
```

### Changed

- `onboard/Steps.tsx` (`Done`): in the app (`useNativeShell`) "Enter a team
  code" is left out and "Go to your dashboard" becomes the primary key. The
  words no longer promise a code entry: "You’re not on a team yet. Ask your
  coach to add you, or join with your team code at helmsportslabs.com." For a
  failed code: "That code didn’t match a team." or "We couldn’t add you to your
  coach’s team with that code.", then the same line (`join-reason.ts`,
  `appSub`, `APP_JOIN_LINE`). A player already on another team reads as before.
- No flash at hydration: the key carries `data-ch-web-only`, and the two
  wordings carry `data-ch-web-only` / `data-ch-app-only`; `auth.css` hides the
  wrong one from `data-ch-native`, stamped before first paint (SkyScript).
- The web is unchanged.
- The preview gains `/clubhouse-preview/onboard?step=done&who=nocode`.

### Verification

- Unit: `__tests__/onboard-resume.test.tsx` (app: no code key, the app's
  words, dashboard primary, for no code and for a failed code; web unchanged),
  `onboard/__tests__/resume.test.ts` (`appSub` never says "enter it"),
  `auth/__tests__/no-signup-in-app.test.ts` (both keys web only and left out of
  the app render; the app-only CSS rule).
- Playwright WebKit, 390 × 844, `step=done&who=nocode` and `who=joinfail`, with
  the app's user agent given to the page and without it. Pictures in
  `~/helm-audit-runs/2026-12-16-appstore-polish/onboard-done-*.png`.
