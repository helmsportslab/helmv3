'use client';

import { useContext, useLayoutEffect, useRef } from 'react';
import { splitReadMarkers } from '@/lib/coachhelm/v3/chat/read-markers';
import { drawsFigures, type AskAssistantTurn, type AskBlock } from '../../../../data/coachhelm-chat-thread';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../../../lib/motion';
import { useChReducedMotion } from '../../../../lib/reduced-motion';
import { fromRead } from '../studio';
import { KeepsUp, scrollParentOf } from '../thread-place';

export type FigureBlock = Extract<AskBlock, { kind: 'evidence' | 'visual' | 'composition' }>;
type Evidence = Extract<AskBlock, { kind: 'evidence' }>;

/** A read worth a card of its own: it has figures, or it is a thing the app has a screen for (a calendar, a board, a scorecard). */
const worthDrawing = (b: Evidence) => fromRead(b.envelope) !== null || drawsFigures(b.envelope);

/** The first read the answer's opening paragraph points at. */
function citedFirst(turn: AskAssistantTurn, named: readonly Evidence[]): Evidence | undefined {
  const lead = turn.blocks.find((b): b is Extract<AskBlock, { kind: 'text' }> => b.kind === 'text');
  if (!lead) return undefined;
  const refs = new Set(named.flatMap((b) => (b.ref ? [b.ref] : [])));
  const hit = splitReadMarkers(lead.text.split(/\n\s*\n/)[0] ?? '', refs).find((seg) => 'ref' in seg);
  return hit && 'ref' in hit ? named.find((b) => b.ref === hit.ref) : undefined;
}

/**
 * The figures option A draws under an answer's words, in order.
 *
 * A visual the model made is the answer's figure, and stands alone. Without one it is the first read worth drawing, picked by
 * the read itself so that the card a waiting coach is already looking at is the card that stays; when the answer opens on
 * another read, that one is drawn after it once the turn is over. Every other read is a row in the sources. A read that did
 * not come back is always said. Reads stored before they had a name (`ref`) are not here: they stay where their words put them.
 */
export function figuresOf(turn: AskAssistantTurn, o: { live: boolean; /** The charts are drawn on a board instead. */ onBoard: boolean }): FigureBlock[] {
  const visuals = o.onBoard ? [] : turn.blocks.filter((b): b is Extract<AskBlock, { kind: 'visual' | 'composition' }> => b.kind === 'visual' || b.kind === 'composition');
  const named = turn.blocks.filter((b): b is Evidence => b.kind === 'evidence' && !!b.ref);
  const out: FigureBlock[] = [...visuals];
  if (visuals.length === 0) {
    const first = named.find(worthDrawing);
    if (first) out.push(first);
    if (!o.live) {
      const cited = citedFirst(turn, named);
      if (cited && cited !== first && worthDrawing(cited)) out.push(cited);
    }
  }
  if (o.live) return out;
  const failed = named.filter((b) => b.envelope.coverage === 'unavailable');
  // Nothing was said and nothing was found: the read's own sentence is all there is to show.
  const empty = turn.answerText ? [] : named.filter((b) => b.envelope.coverage === 'empty');
  return [...out, ...failed, ...empty];
}

/**
 * Whether the figures stay where the coach sees them though the words above them grew by `grew`. A thread kept at its end takes itself
 * down by as much in the same frame; and once the words are above the view, the browser holds a reader's place (Safari from 27).
 */
function staysPut(el: HTMLElement, grew: number, keepsUp: boolean): boolean {
  const sp = scrollParentOf(el.closest<HTMLElement>('.ch-ak-th'));
  if (!sp || grew < 0) return false;
  if (keepsUp && sp.scrollHeight - sp.clientHeight - sp.scrollTop >= grew) return true;
  const holds = typeof CSS !== 'undefined' && !!CSS.supports?.('overflow-anchor', 'auto');
  return holds && el.getBoundingClientRect().top - grew < sp.getBoundingClientRect().top;
}

/**
 * Keeps the figures under a live answer steady while the turn above them changes: the list folds, the words arrive line by line.
 *
 * `room`: how tall the open list was when the first words folded it. The words are given that height to begin with, so the
 * figures hold still through the swap. When something above them does grow, they glide to their new place instead of
 * snapping, where the coach would see them move at all; under Reduce Motion they are simply there. Only a turn this visit
 * watched is moved.
 */
export function useSteadyFigures({ on, listOpen, hasBody }: { on: boolean; listOpen: boolean; hasBody: boolean }) {
  const reduced = useChReducedMotion();
  const keepsUp = useContext(KeepsUp);
  const work = useRef<HTMLElement>(null);
  const figures = useRef<HTMLDivElement>(null);
  const listHeight = useRef(0);
  const at = useRef<number | null>(null);
  useLayoutEffect(() => {
    const box = work.current;
    // Measured while it is what the coach sees; a list they folded themselves leaves no room behind.
    if (on && box && (listOpen || !hasBody)) listHeight.current = Math.max(0, box.offsetHeight - (box.querySelector<HTMLElement>('.hd')?.offsetHeight ?? 0));
    const el = figures.current;
    const was = at.current;
    // The turn's last change (its closing words) is glided too; after it nothing is measured.
    const now = el && (on || was !== null) ? el.offsetTop : null;
    at.current = on ? now : null;
    if (!el || was === null || now === null || was === now || reduced || typeof el.animate !== 'function') return;
    if (staysPut(el, now - was, keepsUp.current)) return;
    // Added to any glide still running, so two changes close together are one movement.
    el.animate([{ transform: `translateY(${was - now}px)` }, { transform: 'none' }], { duration: CH_DUR_MS.base, easing: CH_EASE_IOS_CSS, composite: 'add' });
  });
  return { work, figures, room: hasBody && !listOpen ? listHeight.current : 0 };
}
