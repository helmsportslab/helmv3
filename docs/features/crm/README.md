# CRM (coach outreach)

Status: current. This hub routes to the notes below. Owner: Nick.

## Purpose and roles

Nick's private tool for contacting college golf coaches: who was emailed, who answered, who opened the demo, what to do
next. Admins only. It is not Recruiting, which is a screen in GolfHelm for coaches.

## Observable behavior

Written down in [`memory/features/crm_outreach.md`](../../../memory/features/crm_outreach.md): the eight places (Today,
Inbox, Coaches, Calendar, Templates, Sequences, Results, Settings), what counts as an answer, and how a person is told
from a mail filter.

## Implementation pointers

- Screens: `src/app/golf/admin/crm/`. It looks like Clubhouse through `crm-clubhouse.css`; it may not import from
  `src/clubhouse`.
- Rules: `src/lib/crm/` (`activity-model.ts` decides who is waiting for an answer).
- Server: `src/app/api/crm/`, `src/app/api/admin/crm/`, and the Resend and Gmail jobs listed under `crm_outreach` in
  `memory/registry.yml`.
- Tables: `crm_*`, in [the table list](../../generated/database/TABLES.md).

## Shared references

- Sending mail: `docs/setup/RESEND_SETUP.md`, `docs/setup/GMAIL_SEND_SETUP.md`.
- The Bridge never wraps or tags CRM code (owner's rule, in `src/lib/admin/feature-registry.ts`).

## Verification

`npm run test:file -- src/app/golf/admin/crm src/lib/crm`. Never send a real email from a test or a script.

## Gaps and history

What changed and why: `memory/ledgers/changes/crm_outreach.md`. Real coaches' names and addresses are in the database
only; they never go in this repo, which is public.
