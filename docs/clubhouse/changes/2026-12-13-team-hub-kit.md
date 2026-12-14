# Shared pieces — 2026-12-13 — Team Hub "Next up" kit

- `lib/motion.ts`: `CH_HUB_NEXT` (the tab bodies' rise: 60 ms start, 40 ms
  steps, 460 ms, 10 px, at most eight steps). An owner exception, written into
  DESIGN_RULES' motion paragraph.
- `scripts/clubhouse/check.mjs`: `COUNT_UP_EXCEPTIONS` names
  `screens/hub/next/HubFigure.tsx`, Team Hub's one count-up.
- `tokens.css`: `--ch-hn-*` (light and dark) and the countdown type
  `--ch-type-hn-count` / `-phone`.
- `screens/hub/parts.tsx`: `Attachments` is exported for the new tabs.
- Preview: `/clubhouse-preview/hub?hub=next` (and `hub-player`).
