# Clubhouse cross-page changes

## 2026-12-23 — A link button can open something in place

```text
Design package: none (root causes HOME-C23, EAR-C88)
PR/commit:      agent/home-loading-and-first-round
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `Button` with an `href` takes `onNavigate` (a plain press can open a form
  over the page while a new tab still follows the address) and `busy`.
- `use-phone.ts` has `useChPhoneHint()`: what the server guessed about the
  screen, for a part that must be drawn before the browser answers.

### Verification

- `src/clubhouse/screens/home/__tests__/new-event-link.test.tsx`,
  `src/clubhouse/shell/command/__tests__/search-pill.test.tsx`.
