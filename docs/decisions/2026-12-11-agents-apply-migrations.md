# Agents apply reviewed migrations

> **Narrowed on December 23** by the rule merged in #3243: a change that deletes or overwrites stored data needs Nick's
> yes first. No other database change does.

**Date:** 2026-12-11 · **Decided by:** Nick, after an agent applied one: make
that the standard

Once a migration is merged to main and reviewed, the agent applies it. It
rehearses the file and its checks on staging first, in one transaction that is
rolled back, then applies it to production and reports the verify result.

**Why:** he had been the bottleneck for every migration, and the rehearsal plus
the verify step was enough evidence.

**Replaces:** "Nick applies it".

**Rule today:** `docs/operations/APPLY_PATH.md`; who may, in `AGENTS.md`
"Invariants".
