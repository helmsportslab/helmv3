# P015 — Changelog

## 2026-12-23 — Which terms a new account agreed to is saved

```text
Design package: none
PR/commit:      agent/login-terms-record
Contract IDs:   none
Actions:        signupAction
Data impact:    one golf_terms_agreements row per new account
Held items:     20261224000000_golf_terms_agreements.sql; until it is run
                nothing is saved and nothing breaks
```

### Changed

- Create account has always said that making one agrees to the terms and the
  privacy policy. The date of each page is now saved with the new account.
- The date a page prints and the date that is saved come from one place,
  `src/lib/legal/versions.ts`. Nothing looks different.
- A sign-up never fails because of the save.

### Not changed

- Accounts made before this have nothing saved: nobody can say what they saw.
- Signing up from a staff invite saves nothing, because that screen doesn't
  show the sentence.
- Nobody is asked to agree again when a page changes.

### Verification

- `src/lib/auth/__tests__/save-terms-agreement.test.ts`,
  `src/app/golf/actions/__tests__/auth-signup-gate.test.ts`,
  `supabase/tests/rls/golf_terms_agreements.sql`.
