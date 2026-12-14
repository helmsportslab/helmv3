# Shared — Changelog

## 2026-12-13 — Haptics pass: silent by default, one haptic per moment

```text
Design package: none (haptics audit, UI Constitution Article XX)
PR/commit: agent/haptics-pass
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `lib/haptics.ts`: `haptic()` coalesces kinds within a 30 ms window to the
  strongest and drops an identical outcome within 150 ms; a scrub ticks at most
  every 83 ms, and a one-shot selection tick is silent while a scrub runs.
- `ui/Button.tsx`: no default feel; a key opts in with `feel`, and a link key
  never plays one.
- `lib/use-action.ts`: `destructive` plays the warning, not the success, when
  the write lands; an offline refusal plays the warning.
- `ui/FormSheet.tsx`: the action sheet opens silently; Discard changes plays the
  warning on its confirm.
- `ui/StatTerm.tsx`: opening a term's explanation is silent.

### Why

- Owner decision on the haptics audit: navigation, opening and plain taps are
  silent; outcomes only for a write the person made; a destructive warning on
  its confirm.

### Verification

- `motion-haptics` (new coalescer, repeat and scrub cases) and `haptic-grammar`.
  Not felt on an iPhone.
