# One version of everything: no feature flags

**Date:** 2026-12-10 · **Decided by:** Nick: "whatever's the most up to date needs to be in production"

A finished feature is on for everyone. There are no flags and no kill switches; the older versions behind them were
deleted, so local work and production show the same app.

**Replaces:** 37 GolfHelm flags, and the flag part of
[ADR-2026-09-03](ADR-2026-09-03-control-plane-owner-decisions.md).

**Rule today:** `config/feature-flags.yml`, which is empty.
