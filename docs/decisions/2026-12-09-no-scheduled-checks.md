# No scheduled checks

**Date:** 2026-12-09 · **Decided by:** Nick

The repo's checks run on a pull request or when somebody starts them from the
Actions tab, not on a timer. A few jobs that keep data or types current still
run on one; the file below lists them.

**Rule today:** `config/routines.yml`, which says for each job when it runs.
