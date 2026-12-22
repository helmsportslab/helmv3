'use client';

import { Check, RotateCcw, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ActionProposal } from '@/lib/coachhelm/v3/chat/action-types';
import { Button } from '../../../../ui/Button';
import { Icon } from '../../../../ui/Icon';
import { useAskLook } from '../look';
import { HoldRing } from '../parts/HoldRing';
import { bringIntoView } from '../thread-place';
import { cardCopy } from './catalog';
import { plural } from './facts';

/**
 * Several previews in one turn (CAPABILITIES.md 0.9; engine E29). Each card is still decided on its own. This bar is
 * the one safe way to decide several at once: it names exactly which cards it would confirm and what that does in
 * total, and it leaves out, with the reason, any card that should be read on its own:
 *
 *   a card with a detail missing          it cannot be confirmed at all yet;
 *   a card with an edit open              what is on screen is not what would be confirmed;
 *   a card with no Undo (a lineup lock)   the batch's one Undo window could not take it back.
 *
 * The engine holds every card of a batch until the same moment and stops at the first failure, putting the cards after
 * it back to waiting; the three settled states here say that in the app's words. Presentational: the shell owns where
 * it sits in the turn, the shared ring, and the calls (`approveAll(keys)`, Undo for each key).
 */
export interface WaitingCard {
  key: string;
  tool: string;
  proposal: ActionProposal;
  /** Its edit form is open, or an edit is with the server. */
  editing?: boolean;
}

export type LeftOutReason = 'missing' | 'editing' | 'no_undo';
const WHY: Record<LeftOutReason, string> = {
  missing: 'needs a detail first',
  editing: 'has changes you have not updated',
  no_undo: 'cannot be undone, so it is confirmed on its own',
};

export interface BatchPlan {
  /** In the order proposed, which is the order the server confirms them in. */
  go: Array<{ key: string; head: string; reach: 'sends' | 'visible' | 'private'; told: number }>;
  left: Array<{ key: string; head: string; why: LeftOutReason }>;
  /** Distinct people sent something by the cards that go, when every such card names them; else the sum the cards give. */
  people: number;
  /** What approving them does, in one sentence. */
  says: string;
}

function leftOut(c: WaitingCard, immediate: boolean): LeftOutReason | null {
  if (c.editing) return 'editing';
  if (c.proposal.missing.length > 0 || c.proposal.facts.some((f) => f.missing)) return 'missing';
  if (immediate) return 'no_undo';
  return null;
}

export function batchPlan(cards: readonly WaitingCard[]): BatchPlan {
  const go: BatchPlan['go'] = [];
  const left: BatchPlan['left'] = [];
  const named = new Set<string>();
  let unnamed = 0;
  for (const c of cards) {
    const copy = cardCopy(c.tool, c.proposal);
    const why = leftOut(c, copy.immediate);
    if (why) {
      left.push({ key: c.key, head: copy.head, why });
      continue;
    }
    go.push({ key: c.key, head: copy.head, reach: copy.reach, told: copy.told });
    if (copy.reach !== 'sends') continue;
    const recipients = c.proposal.recipients;
    if (recipients?.length) for (const r of recipients) named.add(r.id);
    else unnamed += copy.told;
  }
  const sends = go.filter((g) => g.reach === 'sends').length;
  const visible = go.filter((g) => g.reach === 'visible').length;
  const quiet = go.length - sends - visible;
  const people = named.size + unnamed;
  const parts = [
    sends ? `${sends} ${sends === 1 ? 'sends' : 'send'} to ${plural(people, 'person', 'people')}` : null,
    visible ? `${visible} ${visible === 1 ? 'is' : 'are'} put where players can see ${visible === 1 ? 'it' : 'them'}` : null,
    quiet ? `${quiet} ${quiet === 1 ? 'tells' : 'tell'} nobody` : null,
  ].filter(Boolean);
  return { go, left, people, says: `${plural(go.length, 'action')}. ${parts.join('; ')}.` };
}

export type BatchPhase = 'waiting' | 'confirming' | 'held' | 'saved' | 'undone' | 'stopped';

/** How many of the cards approved together are where. */
export interface BatchCount {
  held: number;
  saved: number;
  /** Saved only in part: its card says what is missing. */
  partly: number;
  /** Not saved, or nobody could say: the one the batch stopped at. */
  failed: number;
  undone: number;
  /** Not run by this batch: back to waiting, or being confirmed somewhere else. */
  waiting: number;
}

const everyOne = (n: number): string => (n === 2 ? 'both' : `all ${n}`);
const EveryOne = (n: number): string => (n === 2 ? 'Both' : `All ${n}`);
/** "1 saved, 1 undone": cards that did not all go the same way. */
const apart = (at: BatchCount): string =>
  [at.saved && `${at.saved} saved`, at.partly && `${at.partly} partly saved`, at.undone && `${at.undone} undone`, at.waiting && `${at.waiting} still waiting`].filter(Boolean).join(', ');

/**
 * Option A's words for the bar, while its cards go ahead. "Both" and "all" are said only of cards that went the same way: each
 * card keeps its own Undo, so one can be taken back while the rest save. Once the window has closed the server is at work, so
 * nothing is said yet about what was saved.
 */
export function batchWords(phase: Exclude<BatchPhase, 'stopped'>, n: number, at: BatchCount, seconds: number, undoing = false): { title: string; sub: string; undo: string | null } {
  if (phase === 'waiting' || phase === 'confirming') return { title: `Approve ${everyOne(n)}`, sub: `One Undo covers ${everyOne(n)} for 8 seconds`, undo: null };
  if (phase === 'undone') return { title: n === 2 ? 'Undone. Neither was saved' : `Undone. None of the ${n} was saved`, sub: 'Nobody was told', undo: null };
  if (phase === 'saved') {
    const sub = at.partly ? 'The cards above say what to check' : at.waiting ? 'What still waits can be confirmed on its own card' : 'Each card above says what it did';
    return { title: at.saved === n ? `${EveryOne(n)} saved` : apart(at), sub, undo: null };
  }
  const together = at.held === n;
  const undo = together ? `Undo ${everyOne(n)}` : at.held === 1 ? 'Undo' : `Undo these ${at.held}`;
  if (undoing || seconds === 0) return { title: undoing ? 'Undoing…' : 'Saving…', sub: 'One moment', undo };
  const when = plural(seconds, 'second');
  if (together) return { title: `${EveryOne(n)} save in ${when}`, sub: 'Each card has its own Undo too', undo };
  return { title: `${at.held} of ${n} ${at.held === 1 ? 'saves' : 'save'} in ${when}`, sub: apart(at), undo };
}

const PLACE = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
/**
 * Option A's words for a batch that stopped part way. Several cards can share a head ("New drill"), so the card is named by its
 * place in the answer; what became of the others is counted, because "stopped" alone could mean that nothing was saved.
 */
export function stoppedWords(at: BatchCount, place: number, unclear = false): { title: string; sub: string } {
  const which = PLACE[place - 1] ? `the ${PLACE[place - 1]} card` : `card ${place}`;
  const rest = apart(at);
  return {
    title: unclear ? `Not sure ${which} went through` : `Stopped at ${which}`,
    sub: `${unclear ? 'That card says where to look.' : 'That card says why.'}${rest ? ` ${rest}.` : ''}`,
  };
}

export interface ApproveAllProps {
  cards: readonly WaitingCard[];
  phase?: BatchPhase;
  /** How many of them are where. Absent: they all went the same way. */
  count?: BatchCount;
  /** Whole seconds left in the one shared Undo window. */
  seconds?: number;
  /** The end of that window, which option A's ring is drawn from. */
  until?: string | null;
  /** The shared Undo has been pressed and the server has not answered. */
  undoing?: boolean;
  /** `stopped`: the card that failed and its place among them (from 1), how many after it wait again, and whether nobody could check if it was saved. */
  stoppedAt?: { head: string; place: number; reopened: number; unclear?: boolean } | null;
  onApproveAll?: (keys: string[]) => void;
  onUndoAll?: (keys: string[]) => void;
}

export function ApproveAll({ cards, phase = 'waiting', count, seconds = 0, until = null, undoing = false, stoppedAt = null, onApproveAll, onUndoAll }: ApproveAllProps) {
  const lookA = useAskLook() === 'a';
  const root = useRef<HTMLElement>(null);
  // The shared Undo's key goes when its work is done, so focus moves to the bar that says so. The cards above do not take it.
  const undoneHere = useRef(false);
  useEffect(() => {
    if (phase === 'undone' && undoneHere.current) root.current?.focus({ preventScroll: true });
  }, [phase]);
  const plan = batchPlan(cards);
  // One card is decided on the card. A bar that approves "all 1" would be a second Confirm for the same thing.
  if (plan.go.length < 2) return null;
  const keys = plan.go.map((g) => g.key);
  const n = plan.go.length;
  const all = plan.left.length === 0;
  const at: BatchCount = count ?? { held: phase === 'held' ? n : 0, saved: phase === 'saved' ? n : 0, partly: 0, failed: 0, undone: phase === 'undone' ? n : 0, waiting: 0 };
  const deciding = phase === 'waiting' || phase === 'confirming';
  const stopped = phase === 'stopped';
  const a = !lookA || (!all && deciding) ? null : phase !== 'stopped' ? batchWords(phase, n, at, seconds, undoing) : stoppedAt ? { ...stoppedWords(at, stoppedAt.place, stoppedAt.unclear), undo: null } : null;
  const ringEnded = phase === 'held' && (undoing || (!!until && seconds === 0));
  const undo = () => {
    undoneHere.current = true;
    onUndoAll?.(keys);
  };
  /** Reading them one at a time starts at the first card, whole, with its own Confirm in hand. */
  const review = () => {
    const first = root.current?.closest('.ch-akc-deck')?.querySelector<HTMLElement>('.ch-ak-task');
    bringIntoView(first, 'start');
    first?.querySelector<HTMLElement>('.btns .ch-btn--primary')?.focus({ preventScroll: true });
  };
  const stop = `${stoppedAt?.unclear ? 'It isn’t clear whether it was saved, so nothing after it was tried.' : 'It could not be saved, so nothing after it was tried.'}${stoppedAt?.reopened ? ` ${plural(stoppedAt.reopened, 'card is', 'cards are')} waiting for you again.` : ''}`;
  return (
    <section ref={root} tabIndex={-1} className="ch-akc-all" data-ch-batch="" data-phase={phase} aria-label={`Approve ${all ? 'all' : ''} ${n} together`.replace(/\s+/g, ' ')}>
      <div className="ch-akc-all__top">
        {/* Option A: the bar's own mark, in one place: the ring of the shared Undo, then what came of it. */}
        {lookA && phase === 'held' && <HoldRing until={until} seconds={ringEnded ? null : seconds} frozen={ringEnded} />}
        {lookA && (phase === 'saved' || phase === 'undone' || stopped) && (
          <span className="ck" aria-hidden="true">
            <Icon icon={phase === 'saved' ? Check : phase === 'undone' ? RotateCcw : TriangleAlert} size={16} />
          </span>
        )}
        <div className="ch-akc-all__tx">
          {a ? (
            <>
              <b>{a.title}</b>
              <span>{a.sub}</span>
            </>
          ) : deciding ? (
            <>
              <b>{all ? `Approve all ${n} together` : `Approve ${n} of ${cards.length} together`}</b>
              <span>{plan.says}</span>
            </>
          ) : phase === 'held' ? (
            <>
              <b>{`Not saved yet. ${at.held === n ? `All ${n}` : `${at.held} of ${n}`} save in ${plural(seconds, 'second')}.`}</b>
              <span>One Undo takes back all {at.held}. Each card still has its own.</span>
            </>
          ) : phase === 'saved' ? (
            <>
              <b>
                <Icon icon={Check} size={15} /> {at.saved === n ? `All ${n} saved` : apart(at)}
              </b>
              <span>Each card above says what it did and who was told.</span>
            </>
          ) : phase === 'undone' ? (
            <>
              <b>{`Undone. None of the ${n} was saved.`}</b>
              <span>Nobody was told.</span>
            </>
          ) : (
            <>
              <b>
                {!lookA && <Icon icon={TriangleAlert} size={15} />} {`Stopped at “${stoppedAt?.head ?? 'a card'}”`}
              </b>
              <span>{stop}</span>
            </>
          )}
        </div>
        {(deciding || phase === 'held') && (
          <div className="ch-akc-all__keys">
            {/* Option A: the way back to reading them one at a time. It stays, unlit, while they are sent, so nothing moves under the press. */}
            {lookA && deciding && all && (
              <Button data-ctl="CTL-P013-329" variant="ghost" disabled={phase === 'confirming'} onClick={review}>
                Review one by one
              </Button>
            )}
            {deciding && (
              <Button data-ctl="CTL-P013-040" variant="secondary" busy={phase === 'confirming'} disabled={!onApproveAll} onClick={() => onApproveAll?.(keys)}>
                {phase === 'confirming' ? 'Approving…' : lookA && all ? `Approve ${everyOne(n)}` : all ? `Approve all ${n}` : `Approve these ${n}`}
              </Button>
            )}
            {phase === 'held' && (
              <Button data-ctl="CTL-P013-041" variant="secondary" leftIcon={lookA ? undefined : Undo2} disabled={!onUndoAll || ringEnded} onClick={undo}>
                {a?.undo ?? `Undo all ${at.held}`}
              </Button>
            )}
          </div>
        )}
      </div>
      {deciding && !(lookA && all) && (
        <ol className="ch-akc-all__list">
          {plan.go.map((g) => (
            <li key={g.key}>
              <span>{g.head}</span>
              <small>{g.reach === 'sends' ? `Sends to ${g.told}` : g.reach === 'visible' ? 'Players can see it' : 'Nobody is told'}</small>
            </li>
          ))}
          {plan.left.map((l) => (
            <li key={l.key} data-left="">
              <span>{l.head}</span>
              <small>Not included: it {WHY[l.why]}.</small>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
