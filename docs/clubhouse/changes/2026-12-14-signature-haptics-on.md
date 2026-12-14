# Shared pieces — 2026-12-14 — signature haptics ship on

- `lib/haptics.ts`: the two signatures (`holed`, `posted`) play wherever the
  binary has haptics v2, unless this device switched them off; the comments
  say so (owner, 2026-12-14: "needs shipped").
- `src/lib/utils/haptics-pref.ts`: `areSignatureHapticsEnabled` reads on unless
  the device stored `'0'`; a tester's old `'1'` still reads on.
- Settings › This device: the motion-lab row is "Signature haptics" (no longer
  "(testing)") and turns them off on a device. The master Haptics switch still
  silences everything.
