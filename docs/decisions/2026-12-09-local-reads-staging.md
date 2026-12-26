# Local work reads staging

**Date:** 2026-12-09 · **Decided by:** Nick

Local development uses the staging database. `npm run dev` refuses production;
`npm run dev:prod` is the deliberate way to real data. Agents reach both
databases through one tool, the claude.ai Supabase connector.

**Replaces:** a `.env.local` that pointed at production, and several Supabase
tools with different rights.

**Rule today:** `docs/database/README.md`.
