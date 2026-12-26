# Helm Bridge (admin spaces)
Status: current. This hub routes to the docs below. Owner: Nick.

## Purpose and roles
The internal admin and operations space: today, people, product, reliability and shipping views.

## Observable behavior
Written down in:
- [BRIDGE_UI_MAP](../../bridge/generated/BRIDGE_UI_MAP.md) (generated)
- [CLUBHOUSE_BRIDGE_MAP](../../clubhouse/generated/CLUBHOUSE_BRIDGE_MAP.md) (generated)
- [Page contract and Bridge spec](../../clubhouse/foundation-v2/04_PAGE_CONTRACT_AND_BRIDGE_SPEC.md)

## Implementation pointers
- `src/app/admin/spaces/` (`today`, `people`, `product`, `reliability`, `ship`, `desk`); shared look in `spaces/_ui`.
- Helpers `src/lib/bridge/`.

- The sales CRM is its own page, `src/app/golf/admin/crm/`, with its rules in `src/lib/crm/`.

### From an email to a meeting (CRM)

- `/book` (`src/app/api/crm/book-call/route.ts`) is the one booking link. It
  sends people on to the page saved in the CRM's Settings, and notes in
  `crm_booking_opens` which coach looked. `compose-email.ts` gives every CRM
  email the link with that coach's id in it (`/book?c=…`), never their address.
- `src/app/api/cron/crm-bookings` reads the connected Google calendar every 15
  minutes (`src/lib/crm/calendar-bookings.ts`). A booking by a coach becomes a
  `crm_events` row, moves them to Engaged and stops their sequence. Connect the
  account whose calendar the booking page belongs to, or no booking arrives. An
  invitation somebody else sent counts once it was accepted. When a booked
  meeting is moved, cancelled or deleted in the CRM, Google emails the coach
  about it.
- Today lists who to ring (`components/today/call-list.ts`) and asks how each
  finished meeting went.
- Results shows how far coaches get (`get_crm_meeting_path`): contacted,
  toured, answered, looked at times, booked, met.

## Shared references
- How it was built, in detail (engineering notes; the code wins where they disagree): [`admin-platform`](../../../memory/features/admin-platform.md), [`admin-incidents`](../../../memory/features/admin-incidents.md), [`admin-reliability-collector`](../../../memory/features/admin-reliability-collector.md), [`admin-replay-lab`](../../../memory/features/admin-replay-lab.md), [`admin-selfheal`](../../../memory/features/admin-selfheal.md), [`admin-slo`](../../../memory/features/admin-slo.md), [`observability-sentry`](../../../memory/features/observability-sentry.md), [`observability-supabase`](../../../memory/features/observability-supabase.md).
- `docs/bridge/generated/`; `docs/superpowers/specs/helm-bridge/` (build plan).

## Verification
`npm run test:file -- src/app/admin`.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
