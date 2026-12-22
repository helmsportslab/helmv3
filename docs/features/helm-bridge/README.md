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

## Shared references
- How it was built, in detail (engineering notes; the code wins where they disagree): [`admin-platform`](../../../memory/features/admin-platform.md), [`admin-incidents`](../../../memory/features/admin-incidents.md), [`admin-reliability-collector`](../../../memory/features/admin-reliability-collector.md), [`admin-replay-lab`](../../../memory/features/admin-replay-lab.md), [`admin-selfheal`](../../../memory/features/admin-selfheal.md), [`admin-slo`](../../../memory/features/admin-slo.md), [`observability-sentry`](../../../memory/features/observability-sentry.md), [`observability-supabase`](../../../memory/features/observability-supabase.md).
- `docs/bridge/generated/`; `docs/superpowers/specs/helm-bridge/` (build plan).

## Verification
`npm run test:file -- src/app/admin`.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
