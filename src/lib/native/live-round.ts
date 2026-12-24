/**
 * The round on the Lock Screen and in the Dynamic Island: the page's side of the shell bridge's `live.*` methods
 * (helm-bridge.ts; native: ios/App/HelmShared/AppOnly/HelmLiveActivityController.swift, key table in
 * HelmLiveActivityPayload.swift).
 *
 * Everything here is silent: it does nothing unless the installed app announces `liveActivityV1`, and a refused or
 * failed call (the person turned Live Activities off) changes nothing on the page. No binary announces it yet.
 *
 * The phone holds one card. Opening the round starts it (native keeps one per round), each hole updates it, posting
 * ends it as Posted, Save for later ends it as not posted, and Discard or sign-out removes it. A card the person
 * swiped away is not brought back by the next hole.
 */
import type { LiveActivityState } from './helm-bridge';
import { hasShellCapability, shellBridge } from './helm-shell';

export interface LiveRound {
  roundId: string;
  course: string;
  holeCount: number;
  phase: 'playing' | 'posted' | 'notPosted';
  /** The hole being played, by its number on the card, and its par. */
  hole: number;
  par: number;
  toPar: number;
  thru: number;
  strokes: number;
  /** Holes completed, oldest first in the order played. */
  recent: ReadonlyArray<{ hole: number; strokes: number; par: number }>;
  /** When the scorecard last reached the server, epoch ms. The card prints it. */
  savedAt: number;
  /** Holes scored on this phone that have not reached the server. */
  unsaved: number;
}

const RECENT = 5;
const KEY = 'helm.live-round';

export function liveRoundState(r: LiveRound): LiveActivityState {
  return {
    kind: 'round',
    title: r.course,
    values: {
      roundId: r.roundId,
      holes: r.holeCount === 9 ? 9 : 18,
      phase: r.phase,
      hole: r.hole,
      par: r.par,
      toPar: r.toPar,
      thru: r.thru,
      strokes: r.strokes,
      recent: r.recent.slice(-RECENT).map((h) => `${h.hole}:${h.strokes}:${h.par}`).join(','),
      savedAt: r.savedAt,
      unsaved: r.unsaved,
    },
  };
}

type Card = { roundId: string; id: string };

function readCard(): Card | null {
  try {
    const card = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Card | null;
    return card && typeof card.roundId === 'string' && typeof card.id === 'string' ? card : null;
  } catch {
    return null;
  }
}

function keepCard(card: Card | null): void {
  try {
    if (card) localStorage.setItem(KEY, JSON.stringify(card));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage off: the card still shows; it just can't be ended after a reload.
  }
}

/** One call at a time, in the order asked: an update must not overtake the start that names the card. */
let queue: Promise<unknown> = Promise.resolve();

function inTurn(run: () => Promise<void>): Promise<void> {
  if (!hasShellCapability('liveActivityV1')) return Promise.resolve();
  const next = queue.then(run).catch(() => undefined);
  queue = next;
  return next;
}

/** `open` is the round screen appearing: it may start a card. Later changes only update the one there is. */
export function showLiveRound(round: LiveRound, { open = false }: { open?: boolean } = {}): Promise<void> {
  return inTurn(async () => {
    const bridge = shellBridge();
    if (!bridge) return;
    const card = readCard();
    if (card && card.roundId !== round.roundId) {
      keepCard(null);
      await bridge.call('live.end', { id: card.id }).catch(() => undefined);
    }
    const state = liveRoundState(round);
    if (open) {
      const { id } = await bridge.call('live.start', state);
      keepCard({ roundId: round.roundId, id });
    } else if (card?.roundId === round.roundId) {
      await bridge.call('live.update', { id: card.id, state });
    }
  });
}

/**
 * Ends the card. With `final` it stays a while showing how the round ended; without it, it leaves at once (Discard,
 * sign-out). `roundId` ends it only when it is that round's.
 */
export function endLiveRound({ final, roundId }: { final?: LiveRound; roundId?: string } = {}): Promise<void> {
  return inTurn(async () => {
    const bridge = shellBridge();
    const card = readCard();
    const wanted = final?.roundId ?? roundId;
    if (!bridge || !card || (wanted && card.roundId !== wanted)) return;
    keepCard(null);
    await bridge.call('live.end', { id: card.id, ...(final ? { final: liveRoundState(final) } : {}) });
  });
}
