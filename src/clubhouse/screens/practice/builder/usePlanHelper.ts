'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PlanBodyV2, PlanWhy } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChBuilderData } from '../../../data/practice-home-shape';
import type { PlanPartData } from '../../coachhelm/plan/PlanCard';
import { askWords, blocksOf, ghostsFrom, keepGhost, refOf, removeBlock, takeAskPicks, type Ghost } from './builder-model';
import type { BuilderPreview } from './Builder';

/** CoachHelm's part of the page: nothing, drafting, suggestions waiting beside the plan, or kept. */
export type HelperState = { k: 'idle' } | { k: 'running'; request: string } | { k: 'ghosts' } | { k: 'kept'; count: number; ids: string[] } | { k: 'dismissed' } | { k: 'failed'; line: string };

interface Input {
  data: ChBuilderData;
  body: PlanBodyV2;
  why: Record<string, PlanWhy>;
  setBody: (next: PlanBodyV2 | ((b: PlanBodyV2) => PlanBodyV2)) => void;
  setWhy: (next: Record<string, PlanWhy>) => void;
  preview?: BuilderPreview;
  autoFill: boolean;
  /** The helper started: the desk's inspector shows its CoachHelm tab. */
  onStart: () => void;
}

/**
 * CoachHelm's suggestions (RULES R12, S-BLD): the request, the ghosts that wait beside the plan as outlined drafts, and Keep, Swap and Skip.
 * Nothing joins the plan until it is kept. Moved out of the builder as it was; the page decides where the ghosts are drawn.
 */
export function usePlanHelper({ data, body, why, setBody, setWhy, preview, autoFill, onStart }: Input) {
  const previewing = !!preview;
  const [helper, setHelper] = useState<HelperState>(
    preview?.ghosts
      ? preview.kept
        ? { k: 'kept', count: blocksOf(preview.ghosts.draft.body).length, ids: blocksOf(preview.ghosts.draft.body).map((b) => b.id) }
        : { k: 'ghosts' }
      : { k: 'idle' },
  );
  const [plan, setPlan] = useState<PlanPartData | null>(preview?.ghosts && !preview.kept ? preview.ghosts : null);
  const [ghosts, setGhosts] = useState<Ghost[]>(() => (preview?.ghosts && !preview.kept ? ghostsFrom(preview.ghosts.draft) : []));
  const [swap, setSwap] = useState<Ghost | null>(null);
  const [keptIds, setKeptIds] = useState<string[]>([]);
  const [saidLine, setSaidLine] = useState<string | null>(null);

  const startFill = useCallback(
    (words?: string) => {
      const line = `Fill the draft for ${data.title}, ${data.meta}${data.eventId ? ` (event ${data.eventId})` : ''}. ${words?.trim() ? `The coach says: ${words.trim()}.` : 'Use your best guesses.'} ${blocksOf(data.body).length ? 'The plan already has blocks; suggest only what it is missing.' : ''}`.trim();
      setSaidLine(null);
      setHelper({ k: 'running', request: line });
      onStart();
    },
    [data.title, data.meta, data.eventId, data.body, onStart],
  );
  useEffect(() => {
    // What the coach picked in New plan's sheet (how long, what to work on) goes in the helper's first message. Once, as the page opens.
    if (autoFill && data.helperOn && !previewing) startFill(askWords(takeAskPicks(data.planId)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPlan = useCallback((p: PlanPartData) => {
    setPlan(p);
    setGhosts(ghostsFrom(p.draft));
    setHelper({ k: 'ghosts' });
  }, []);
  const onDone = useCallback((r: { failed: boolean; said: string; busy: boolean }) => {
    if (r.failed) setHelper((h) => (h.k === 'running' ? { k: 'failed', line: 'That didn’t work. Nothing changed. Try again.' } : h));
    else if (!r.busy && r.said) setSaidLine(r.said);
  }, []);

  const keep = (g: Ghost) => {
    if (!plan) return;
    const res = keepGhost(body, why, g, plan.draft.body);
    setBody(res.body);
    setWhy(res.why);
    const rest = ghosts.filter((x) => x.id !== g.id);
    const ids = [...keptIds, g.id];
    setKeptIds(ids);
    setGhosts(rest);
    if (!rest.length) setHelper({ k: 'kept', count: ids.length, ids });
  };
  const keepAll = () => {
    if (!plan) return;
    let b = body;
    let w = why;
    for (const g of ghosts) {
      const res = keepGhost(b, w, g, plan.draft.body);
      b = res.body;
      w = res.why;
    }
    setBody(b);
    setWhy(w);
    const ids = [...keptIds, ...ghosts.map((g) => g.id)];
    setKeptIds(ids);
    setHelper({ k: 'kept', count: ids.length, ids });
    setGhosts([]);
  };
  const undoKept = () => {
    if (helper.k !== 'kept') return;
    setBody((b) => helper.ids.reduce((x, id) => removeBlock(x, id), b));
    setKeptIds([]);
    setHelper({ k: 'idle' });
  };
  const skip = (id: string) => {
    const rest = ghosts.filter((x) => x.id !== id);
    setGhosts(rest);
    if (!rest.length) setHelper({ k: 'dismissed' });
  };
  const removeAll = () => {
    setGhosts([]);
    setHelper({ k: 'dismissed' });
  };
  const altsOf = (g: Ghost) => {
    const original = g.id.replace(/^g-/, '');
    const own = plan?.alternatives?.[original] ?? [];
    const stations = g.block.kind === 'stations' ? g.block.stations.flatMap((s) => plan?.alternatives?.[s.id] ?? []) : [];
    return [...own, ...stations];
  };
  const pickSwap = (g: Ghost, ref: string) => {
    const drill = refOf(ref);
    setGhosts((list) =>
      list.map((x) => {
        if (x.id !== g.id) return x;
        if (x.block.kind === 'team') return { ...x, block: { ...x.block, drill } };
        if (x.block.kind === 'stations') {
          const original = x.block.stations.find((s) => plan?.alternatives?.[s.id]?.some((a) => a.ref === ref));
          return { ...x, block: { ...x.block, stations: x.block.stations.map((s) => (s.id === original?.id ? { ...s, drill } : s)) } };
        }
        return x;
      }),
    );
    setSwap(null);
  };

  return { helper, setHelper, ghosts, swap, setSwap, keptIds, saidLine, startFill, onPlan, onDone, keep, keepAll, undoKept, skip, removeAll, altsOf, pickSwap };
}
