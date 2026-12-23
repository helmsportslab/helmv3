# CoachHelm agentic visuals and actions

Owner brief, 2026-10-25 ("CoachHelm — Agentic Golf Intelligence and Generative
Visual Workspace"): turn the chat into an investigator that explains with
interactive visuals and, with approval, acts across Clubhouse. This file is the
repo-side record: the decision, the audit of what exists, and the phase gates.
The full brief lives with the owner.

## Decision (recorded in `docs/archive/v3/v3-decisions.md` and `docs/v3-master-plan.md`)

Coach chat is Q&A with grounded interactive visuals, and creates goals, focus
areas, tasks, announcements and recurring practices from chat, each only after
the coach confirms. No feature flags (Nick, 17 Dec 2026).

## What exists (read from the code, 2026-10-25)

- **Stream route** (`.../v3/chat/stream/route.ts`): tool loop, approvals,
  persistence, the numeric audit (`verdict.ts`).
- **Tools** (`chat/agent-tools.ts`): read tools wrap `guarded()` and
  `collect()`; four gated writes (`CONFIRM_REQUIRED_TOOLS`).
- **Evidence** (`chat/provenance.ts`): `Measurement`, `MeasurementSeries`,
  `ToolEnvelope`. Numbers outside them fail the audit.
- **Typed parts**: `data-progress`, `data-evidence`, `data-action-*`, saved as
  `ui_parts`; `chat/restore.ts` `REPLAYABLE` is the replay allow-list.
- **Thread** (`screens/coachhelm/chat/*`): `buildTurns` in
  `data/coachhelm-chat-thread.ts` turns parts into blocks.
- **Charts**: `ui/charts/Line.tsx` in Clubhouse. Fairway charts are not
  imported here (`.claude/rules/clubhouse.md`).
- **Motion** (`lib/motion.ts`): pinned durations; no first-paint draw-ins or
  count-ups.

## Phase gates

- **Phase 0**: this audit and the decision. Done.
- **Phase 1**: `VisualSpec`, server validation, `data-visual-artifact`, one
  scene (`sg_anatomy`), restore, selection without a model call, table fallback.
  Shipped behind `coachhelm_visual_artifacts_v1`; the flag was removed
  2026-10-29 (owner: "just add it").
- **Phase 2**: model-designed compositions (`kind: "compose"`, 2026-10-29): the
  model chooses blocks, order, emphasis and words; trusted code fills every
  figure. Contract and playbook: `coachhelm-visual-playbook.md`. Still to come:
  more reads (round, distance band, context split, shot clusters).
- **Phase 3**: more gated actions (calendar, goal, task, message) through the
  existing proposal ledger.
- **Phase 4 and 5**: shot replay, scenario engine, durable investigations,
  evaluation.

## Rules that do not move

- The model names a scene, or designs a composition from building blocks, and
  names the evidence; it never supplies data, geometry, colours, code or a team
  id.
- A visual's numbers come from a `ToolEnvelope` this turn, or the artifact is
  refused and the generic evidence draws.
- A written change is approved first, claimed once, and leaves a receipt
  (`action-runs.ts`).
