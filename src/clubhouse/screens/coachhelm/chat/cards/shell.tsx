'use client';

import type { UIMessage } from 'ai';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import type { ChatCardRevision } from '@/lib/coachhelm/v3/chat/engine/protocol';
import type { AskProposalView } from '../../../../data/coachhelm-chat-thread';
import { ApproveAll, type BatchCount, type BatchPhase, type WaitingCard } from './ApproveAll';
import { cardCopy } from './catalog';
import { isUnclear } from './truth';

/**
 * What the thread keeps for its task cards, so the cards' built behaviours reach the server (CAPABILITIES 0.8 and 0.9):
 * the server's word on an edit, which cards have an edit form open, where each write stands, and the one batch a coach
 * approved together. The thread owns where the cards sit; this owns only that state, and makes no request itself.
 */

/** Where a card's write stands, as its receipt row reports it. */
export type WritePhase = 'held' | 'saved' | 'undone' | 'failed';
/** The same, with a save that only went through in part kept apart: the bar never says "saved" of it. Null: nothing has happened to it. */
export type CardStands = WritePhase | 'partly' | null;

const stands = (phase: WritePhase, r: ActionReceipt | null | undefined): CardStands => (phase === 'saved' && r?.status === 'partial' ? 'partly' : phase);
const stored = (r: ActionReceipt | null): CardStands => (!r ? null : stands(r.status === 'held' ? 'held' : r.status === 'failed' ? 'failed' : r.status === 'cancelled' ? 'undone' : 'saved', r));
/** A card's key as the server knows it: its approval id, which is its ledger key. */
const idOf = (v: AskProposalView): string => v.approvalId ?? v.key;
const isWaiting = (v: AskProposalView): boolean => v.status === 'live' && !!v.approvalId && !v.receipt;
/** Confirmed, and nobody has said yet what came of it: the coach pressed Stop before its hold began, and the server is taking it back. */
const isOnItsWay = (v: AskProposalView): boolean => v.status === 'confirmed' && !v.receipt;

/**
 * Where a batch stands, from where each of its cards stands. They start together and need not end together: each keeps its own
 * Undo, so one can be taken back while the others save. `answered`: the server has nothing more to say about this batch.
 */
export function batchPhaseOf(where: readonly CardStands[], answered: boolean): BatchPhase {
  if (where.includes('failed')) return 'stopped';
  if (where.includes('held')) return 'held';
  if (!answered && where.includes(null)) return 'confirming';
  return where.every((w) => w === 'undone') ? 'undone' : 'saved';
}

export interface CardShell {
  /** The server's answer to the last edit of a card, while the thread is live. */
  revisionOf: (view: AskProposalView) => ChatCardRevision | null;
  /** A card's edit form opened or closed. */
  onEditOpen: (key: string, open: boolean) => void;
  /** A card's write changed state (null: it waits for the coach again). Call it before handing the same to whoever else listens. */
  onPhase: (key: string, phase: WritePhase | null, receipt?: ActionReceipt | null) => void;
  /** Rises when the card is undone with its batch. */
  undoSignalOf: (view: AskProposalView) => number;
  /** Whether the card was approved from the bar, and whether the server has answered that yet (`TaskCard`'s `together`). */
  togetherOf: (view: AskProposalView) => 'sending' | 'going' | null;
  /** The bar for a turn's cards, when there are several to decide or a batch of them is under way; else null. */
  batchOf: (views: readonly AskProposalView[]) => BatchBarProps | null;
}

export interface BatchBarProps {
  cards: WaitingCard[];
  phase: BatchPhase;
  /** How many of them are where, once they are under way. */
  count?: BatchCount;
  /** The end of the one shared Undo window. */
  until: string | null;
  stoppedAt: { head: string; place: number; reopened: number; unclear?: boolean } | null;
  onApproveAll?: (keys: string[]) => void;
  onUndoAll?: () => void;
}

export function useCardShell({ messages, busy, onApproveAll }: { messages: readonly UIMessage[]; busy: boolean; /** Confirms the cards with these approval ids together. Absent: no bar is offered. */ onApproveAll?: (approvalIds: string[]) => void }): CardShell {
  const revisions = useMemo(() => {
    const byKey = new Map<string, ChatCardRevision>();
    for (const m of messages) {
      for (const part of m.parts as Array<{ type: string; data?: unknown }>) {
        if (part.type !== 'data-card-revision' || !part.data) continue;
        const r = part.data as ChatCardRevision;
        byKey.set(r.key, r);
      }
    }
    return byKey;
  }, [messages]);
  const [editing, setEditing] = useState<ReadonlySet<string>>(() => new Set());
  const [phases, setPhases] = useState<ReadonlyMap<string, CardStands>>(() => new Map());
  const [batch, setBatch] = useState<{ keys: readonly string[]; undo: number; /** Its request is on its way or being answered. */ sending: boolean } | null>(null);
  useEffect(() => {
    if (!busy) setBatch((b) => (b?.sending ? { ...b, sending: false } : b));
  }, [busy]);

  const onEditOpen = useCallback((key: string, open: boolean) => {
    setEditing((now) => {
      if (now.has(key) === open) return now;
      const next = new Set(now);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  const onPhase = useCallback((key: string, phase: WritePhase | null, receipt?: ActionReceipt | null) => {
    const at = phase && stands(phase, receipt);
    setPhases((now) => (now.get(key) === at ? now : new Map(now).set(key, at)));
  }, []);

  const inBatch = (v: AskProposalView): boolean => !!batch && (batch.keys.includes(idOf(v)) || batch.keys.includes(v.key));
  const card = (v: AskProposalView): WaitingCard => ({ key: idOf(v), tool: v.tool, proposal: v.proposal, editing: editing.has(v.key) });

  return {
    revisionOf: (v) => revisions.get(idOf(v)) ?? revisions.get(v.key) ?? null,
    onEditOpen,
    onPhase,
    undoSignalOf: (v) => (inBatch(v) ? (batch?.undo ?? 0) : 0),
    togetherOf: (v) => (!inBatch(v) ? null : (batch?.sending && busy && isWaiting(v)) || isOnItsWay(v) ? 'sending' : 'going'),
    batchOf: (views) => {
      const together = views.filter(inBatch);
      // A card that waits for the coach stands nowhere, whatever it last said: a batch that stops gives back the cards it had held.
      const where = together.map((v) => (isWaiting(v) ? null : (phases.get(v.key) ?? stored(v.receipt))));
      const sending = (!!batch?.sending && busy) || together.some(isOnItsWay);
      // A batch whose request was lost leaves every card waiting again: the bar offers them again.
      const under = together.length >= 2 && (sending || where.some((w) => w !== null));
      if (under) {
        const failed = together.find((_, i) => where[i] === 'failed');
        const at = (w: CardStands) => where.filter((x) => x === w).length;
        const until = together.reduce<string | null>((latest, v) => (v.receipt?.status === 'held' && v.receipt.held_until && (!latest || v.receipt.held_until > latest) ? v.receipt.held_until : latest), null);
        return {
          cards: together.map(card),
          phase: batchPhaseOf(where, !sending),
          count: { held: at('held'), saved: at('saved'), partly: at('partly'), failed: at('failed'), undone: at('undone'), waiting: at(null) },
          until,
          stoppedAt: failed ? { head: cardCopy(failed.tool, failed.proposal).head, place: together.indexOf(failed) + 1, reopened: together.filter(isWaiting).length, unclear: isUnclear(failed.receipt) } : null,
          onUndoAll: () => setBatch((b) => (b ? { ...b, undo: b.undo + 1 } : b)),
        };
      }
      const waiting = views.filter(isWaiting);
      if (!onApproveAll || waiting.length < 2) return null;
      return {
        cards: waiting.map(card),
        phase: 'waiting',
        until: null,
        stoppedAt: null,
        onApproveAll: (keys) => {
          setBatch({ keys, undo: 0, sending: true });
          onApproveAll(keys);
        },
      };
    },
  };
}

const secondsTo = (until: string | null): number => (until ? Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 1000)) : 0);

/** Whole seconds until `until`, ticking while `running`. A clock: the number changes at once each second. */
function useSecondsLeft(until: string | null, running: boolean): number {
  const [clock, setClock] = useState(() => ({ until, seconds: secondsTo(until) }));
  // The bar is on screen before its hold begins: the first number drawn is the hold's own, not the nothing there was before it.
  if (clock.until !== until) setClock({ until, seconds: secondsTo(until) });
  useEffect(() => {
    if (!until || !running) return;
    const tick = setInterval(() => setClock((now) => (now.seconds === secondsTo(until) ? now : { until, seconds: secondsTo(until) })), 200);
    return () => clearInterval(tick);
  }, [until, running]);
  return running ? clock.seconds : 0;
}

/** How long the shared Undo reads as pressed when nothing comes of it (a lost connection): then it can be pressed again. */
const UNDO_PRESSED_MS = 4000;

/** The batch bar in a turn: `ApproveAll`, on the server's clock for the one shared Undo window. */
export function BatchBar({ cards, phase, count, until, stoppedAt, onApproveAll, onUndoAll }: BatchBarProps) {
  const seconds = useSecondsLeft(until, phase === 'held');
  const [undoing, setUndoing] = useState(false);
  useEffect(() => {
    if (!undoing) return;
    const t = setTimeout(() => setUndoing(false), UNDO_PRESSED_MS);
    return () => clearTimeout(t);
  }, [undoing]);
  return (
    <ApproveAll
      cards={cards}
      phase={phase}
      count={count}
      until={until}
      seconds={seconds}
      undoing={undoing && phase === 'held'}
      stoppedAt={stoppedAt}
      onApproveAll={onApproveAll}
      onUndoAll={
        onUndoAll
          ? () => {
              setUndoing(true);
              onUndoAll();
            }
          : undefined
      }
    />
  );
}
