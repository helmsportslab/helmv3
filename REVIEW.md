# Review checklist

Read by `/code-review`. Report real problems only; skip style a linter already enforces.

- **Data:** tables are sport-prefixed (`golf_*`, `baseball_*`, `helm_lifting_*`). Read column names from
  `src/lib/types/database.ts`, not from memory. Every Supabase call reads `error`. Lists over 1,000 rows page.
- **Security:** no `GRANT ... TO anon` or `TO PUBLIC`. A `SECURITY DEFINER` function revokes `PUBLIC` and `anon`.
  No secret in client code, logs or output. Server Actions check who is calling.
- **Migrations:** forward-only, with `-- VERIFY:` lines. RLS or grant changes need `npm run test:rls`.
- **Server surfaces:** a changed `'use server'` file needs `npm run build` evidence.
- **Clubhouse UI:** reuse `src/clubhouse/ui/`, one primary action per screen, motion through `lib/motion.ts`
  with reduced motion handled, and checked at 402 px in WebKit. Update the page doc when the contract changes.
- **Tests:** new tests sit in `__tests__/` beside the code and run offline. Never weaken or skip a test to pass.
