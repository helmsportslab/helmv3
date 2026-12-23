'use client';

import type { UIMessage } from 'ai';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown } from 'lucide-react';
import type { ChatErrorNotice } from '../../../data/coachhelm-chat-error';
import {
  buildTurns,
  evidenceAvailable,
  failedAnswerChangedNothing,
  focusForProposal,
  pendingApproval,
  playerFollowUps,
  stoppedTurnOf,
  type AskAssistantTurn,
  type AskTurn,
  type EvidenceFocus,
} from '../../../data/coachhelm-chat-thread';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../../lib/motion';
import { haptic } from '../../../lib/haptics';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import { Icon } from '../../../ui/Icon';
import { NativeGlass } from '../../../ui/NativeGlass';
import { useToast } from '../../../ui/Toast';
import { AnswerCard } from './parts/AnswerCard';
import type { TurnEnd } from './parts/TurnNotice';
import { LiveDot } from './parts/Work';
import { dayBreaks } from '../../../data/coachhelm-chat-days';
import { useAskLook } from './look';
import { takeSendSource } from './send-source';
import { TURN_TIMING } from './turn-timing';
import { PlanVersions } from '../plan/PlanCard';
import { BatchBar, isUnclear, useCardShell } from './cards';
import type { AskProposalView } from '../../../data/coachhelm-chat-thread';
import { Receipt, type ReceiptPhase } from './parts/ConfirmCard';
import { KeepsUp, OWN_SCROLL, scrollParentOf } from './thread-place';
import { UNCLEAR_TITLE } from './parts/failed-words';
import { TaskCard } from './parts/TaskCard';
import type { ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import type { AskArtifact } from './parts/artifacts';
import { AskUserText } from './Prose';
import { scopeWho } from './ask-scope-window';
import type { AnswerRatingValue, RateAnswer } from '@/lib/coachhelm/v3/chat/feedback';
import '../../../styles/coachhelm-thread.css';

/** A sent question is an insert (MOTION-AND-VISUAL 3.5): the base beat on the iOS curve, for its rise and the pages above it. */
const SEND_INSERT: KeyframeAnimationOptions = { duration: CH_DUR_MS.base, easing: CH_EASE_IOS_CSS };

export interface AskThreadProps {
  onArtifact?: (a: AskArtifact) => void;
  /** The team's name, for a draft that shows how a player's phone will read it. */
  team?: string;
  messages: UIMessage[];
  /** A turn is in flight. */
  busy: boolean;
  /** It is, and this browser is not hearing it: the server's own copy of the answer is on its way (the hook's `rejoining`). */
  rejoining?: boolean;
  /** How far down the thread opens: where it was when it was left. Left out, a thread opens at its newest words. */
  openAt?: number | null;
  /** The failed answer's sentence and what to offer (describeChatError), or null. */
  error: ChatErrorNotice | null;
  offline: boolean;
  /** The team's time zone, for the day breaks (option A). Absent: the device's. */
  timezone?: string;
  /** Option A: questions asked offline, waiting to send. */
  queued?: readonly string[];
  phone: boolean;
  players: Array<{ id: string; name: string }>;
  /** Who is asking: a player's next steps are read-only and about their own game. */
  viewer?: 'coach' | 'player';
  /** Both receive the APPROVAL id (`part.approval.id`). */
  onApprove: (approvalId: string) => void;
  onDeny: (approvalId: string) => void;
  /** `chip`: the text is a follow-up chip under the last answer, at this position (measurement only). */
  onSend: (text: string, options?: { chip?: number }) => boolean | void;
  /**
   * Thumbs on each answer: how a rating is saved, and the ratings this thread's answers already have (by message id). Left out, no
   * answer offers them (quick chat, a preview).
   */
  rating?: { rate: RateAnswer; ratings: Readonly<Record<string, AnswerRatingValue>> } | null;
  onStop: () => void;
  onRetry: () => void;
  onNewChat: () => void;
  evidenceFocus: EvidenceFocus | null;
  onOpenEvidence: (focus: EvidenceFocus) => void;
  /** Ask draws full; quick chat's panel draws compact. */
  density?: 'full' | 'compact';
  /** Where the Latest key is placed: the positioned element the thread's scroller and the message box sit in. Left out, the nearest `.ch-ask-main`. */
  jumpHost?: HTMLElement | null;
  /** A task card's write changed state (held, saved, undone, failed): what the page behind a quick chat lands from. */
  onCardPhase?: (key: string, phase: ReceiptPhase | null, receipt: ActionReceipt | null) => void;
  /** Edit mode: the coach changed fields on a waiting card (its approval id, the fields that changed). Left out, no card offers Edit. */
  onEditCard?: (approvalId: string, edits: Record<string, unknown>) => void;
  /** Several cards in one turn, confirmed together (their approval ids). Left out, each card is decided on its own. */
  onApproveAll?: (approvalIds: string[]) => void;
  /** A card's "Save now and open": the write is in, and the shell goes to the address its own way. Left out, the page loads there. */
  onOpenReceipt?: (view: AskProposalView, receipt: ActionReceipt, href: string) => void;
  /**
   * The work is shown by an island outside the thread (`island/useIsland`; quick chat's header): the turn it is on screen for,
   * whether its steps are open, and how a turn's own line opens it. Left out, each turn draws its island in the flow, under
   * its question (direction A).
   */
  island?: { turnId: string | null; open: boolean; pinned: boolean; openFor: (turnId: string) => void };
}

/**
 * How far under the scroller's top the column starts, at rest. A send slides the column with a transform, and the composer closing up
 * as the question goes changes the scroller's size, so the page is measured in the middle of that slide. Its box would count the
 * slide as room already taken, and leave the new question none: its place comes from the layout, which the slide does not move.
 */
const startOf = (root: HTMLElement, col: HTMLElement, sp: HTMLElement): number =>
  root.getBoundingClientRect().top - sp.getBoundingClientRect().top + sp.scrollTop + (col.offsetParent === root ? root.clientTop + col.offsetTop : col.offsetTop - root.offsetTop);

/** Where an answer's figures come to rest for a coach at the live edge: this far down the view, the last words still above them. */
const FIGURE_AT = 0.3;

/** A page: one question and everything that answers it, until the next question (SPEC, Rule P). */
interface Page {
  id: string;
  turns: AskTurn[];
}
function pagesOf(turns: AskTurn[]): Page[] {
  const pages: Page[] = [];
  for (const t of turns) {
    if (t.role === 'user' || pages.length === 0) pages.push({ id: t.id, turns: [t] });
    else pages[pages.length - 1]!.turns.push(t);
  }
  return pages;
}

/** The turn that stands in for an answer the server has not opened yet: the island's one line, and whatever the wait has earned. */
const pendingTurn = (id: string): AskAssistantTurn => ({ role: 'assistant', id, steps: [], envelopes: [], blocks: [], note: null, answerText: '', work: null, followUps: [], active: true });

/**
 * The conversation (chat v3, SPEC Rule P and Moments 3 to 5, 10).
 *
 * The question takes the top of the page: on send the thread's position is set so the new question sits at the top and its
 * page is at least one screen tall, so the answer writes into space that already exists. Nothing on screen moves again: reads
 * open and fold, charts land and text streams without the thread scrolling. It follows the newest words only when the coach
 * has scrolled to the live edge; otherwise the Latest key says there is more below.
 */
export function AskThread({ viewer = 'coach', team, onArtifact, messages, busy, rejoining = false, openAt = null, error, offline, queued, timezone, phone, players, onApprove, onDeny, onSend, rating = null, onRetry, onNewChat, evidenceFocus, onOpenEvidence, density = 'full', jumpHost, onCardPhase, onEditCard, onApproveAll, onOpenReceipt, island }: AskThreadProps) {
  const toast = useToast();
  const reduced = useChReducedMotion();
  const turns = useMemo(() => buildTurns(messages, { busy, titles: viewer !== 'player', own: viewer === 'player' }), [messages, busy, viewer]);
  const planVersions = useMemo(() => turns.flatMap((t) => (t.role === 'assistant' ? t.blocks.flatMap((b) => (b.kind === 'plan' ? [b.plan] : [])) : [])), [turns]);
  const names = useMemo(() => players.map((p) => p.name), [players]);
  const playersByName = useMemo(() => Object.fromEntries(players.map((p) => [p.name, p.id])), [players]);
  const pending = pendingApproval(messages);
  const last = turns[turns.length - 1];
  // The question is out and nothing has opened its answer: the turn exists anyway (it arrives after the question, as a reply does).
  const awaiting = !!last && last.role === 'user' && (busy || !!error);
  // The turn the coach stopped says so itself, live and in a chat opened again.
  const stopped = useMemo(() => stoppedTurnOf(messages)?.turnId ?? null, [messages]);
  const lastAssistantId = [...turns].reverse().find((t) => t.role === 'assistant')?.id;
  const lastUserId = [...turns].reverse().find((t) => t.role === 'user')?.id;
  const pages = useMemo(() => pagesOf(turns), [turns]);
  // Option A: a quiet day line above the first page of each day (restored messages carry the time they were written).
  const lookA = useAskLook() === 'a';
  const breaks = useMemo(() => (lookA ? dayBreaks(pages, messages, timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone) : new Map<string, string>()), [lookA, pages, messages, timezone]);
  const changed = useMemo(() => failedAnswerChangedNothing(messages), [messages]);
  // What the cards' built behaviours need kept across the turn: an edit's answer, open edit forms, each write's state, the one batch.
  const cards = useCardShell({ messages, busy, onApproveAll });

  const rootRef = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  // ── The question just sent keeps the top ──
  /** Until when it is held there. The coach scrolling ends it sooner. */
  const heldUntil = useRef(0);
  /** Scrolls the thread makes itself count as its own until then. */
  const ours = useRef(0);
  // The last page's own place in the column: the scroller comes to rest with it where the first page starts.
  const toQuestion = useCallback(() => {
    const col = colRef.current;
    const page = col?.querySelector<HTMLElement>('.ch-ak-page.is-last');
    const sp = scrollParentOf(rootRef.current);
    if (!col || !page || !sp) return;
    ours.current = Math.max(ours.current, performance.now() + 80);
    sp.scrollTop = Math.max(0, page.getBoundingClientRect().top - col.getBoundingClientRect().top);
  }, []);

  // ── The page: its height, and where the thread rests ──
  // The last page is at least as tall as the thread's visible height, less the scroller's own insets, so a short answer leaves open
  // space under it and a growing one grows into space that is already there.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const sp = scrollParentOf(root);
    if (!root || !sp) return;
    const measure = () => {
      const col = colRef.current;
      if (!col) return;
      // What sits above the column (the scroller's and the thread's own insets) and the insets below it: the page fills the rest.
      const above = startOf(root, col, sp);
      const below = parseFloat(getComputedStyle(root).paddingBottom || '0') + parseFloat(getComputedStyle(sp).paddingBottom || '0');
      root.style.setProperty('--ch-ak-view', `${Math.max(0, Math.floor(sp.clientHeight - above - below))}px`);
      // The composer closes up as a question goes, and on a phone the keyboard leaves: for a moment the thread cannot scroll far
      // enough, and the browser cuts the send's own scroll short. The page has its room again now, so the question gets its place.
      if (performance.now() < heldUntil.current) toQuestion();
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(sp);
    return () => ro.disconnect();
  }, [toQuestion]);

  // When each question was sent, for the turn that waits on it (the work line's words are a matter of time).
  const sentAt = useRef(new Map<string, number>());
  const knownTurns = useRef<Set<string> | null>(null);
  // A thread opened from history is at rest: none of its turns arrive. One that mounts on its first question (the home handing over) is new.
  // (One opened again on a first question still being answered is not.)
  const openedOnSend = useRef(messages.length === 1 && busy && !rejoining);
  if (knownTurns.current === null) knownTurns.current = new Set(openedOnSend.current ? [] : turns.map((t) => t.id));
  const now = () => (typeof performance === 'undefined' ? 0 : performance.now());
  for (const t of turns) if (t.role === 'user' && !knownTurns.current.has(t.id) && !sentAt.current.has(t.id)) sentAt.current.set(t.id, now());
  // Asked again (Try again, or sent once more after a line that dropped): this try's wait starts now, not with the first.
  const waited = useRef({ busy, rejoining });
  if (last?.role === 'user' && busy && !rejoining && (!waited.current.busy || waited.current.rejoining)) sentAt.current.set(last.id, now());
  waited.current = { busy, rejoining };

  // ── Follow, and the Latest key ──
  // `follow`: the coach is at the live edge because they went there. A send clears it: the answer never chases itself.
  const follow = useRef(false);
  /** The glide to the end that is under way: until when, and the height it is going to. */
  const glide = useRef({ until: 0, to: 0 });
  const [more, setMore] = useState<{ host: HTMLElement; bottom: number } | null>(null);
  const place = useCallback(() => {
    const sp = scrollParentOf(rootRef.current);
    if (!sp) return;
    const gap = sp.scrollHeight - sp.scrollTop - sp.clientHeight;
    const host = jumpHost ?? rootRef.current?.closest<HTMLElement>('.ch-ask-main') ?? null;
    const bottom = host ? Math.round(host.getBoundingClientRect().bottom - sp.getBoundingClientRect().bottom) : 0;
    // On its way to the end already: the key that offers to go there stays away.
    const going = follow.current && performance.now() <= ours.current;
    const next = gap > TURN_TIMING.edge && host && !going ? { host, bottom } : null;
    setMore((m) => (m?.host === next?.host && m?.bottom === next?.bottom ? m : next));
  }, [jumpHost]);
  // Keeps the end in view for a coach who is there: the next line at once, something tall with a glide.
  const keepUp = useCallback(() => {
    const sp = scrollParentOf(rootRef.current);
    if (!sp || !follow.current) return;
    const now = performance.now();
    // An answer's figures land in one go, often taller than the screen. Its end would be past them: the thread stops with their
    // top in view, under the last words, and the coach reads on from there.
    const figs = rootRef.current?.querySelector<HTMLElement>('.ch-ak-page.is-last .ch-aka-figs.is-arriving');
    const top = figs ? figs.getBoundingClientRect().top - sp.getBoundingClientRect().top + sp.scrollTop - sp.clientHeight * FIGURE_AT : 0;
    const stops = top > sp.scrollTop && top < sp.scrollHeight - sp.clientHeight;
    const to = stops ? Math.round(top) + sp.clientHeight : sp.scrollHeight;
    if (stops) follow.current = false;
    const far = to - sp.clientHeight - sp.scrollTop;
    if (far < 1) return;
    const going = now < glide.current.until;
    if (going && glide.current.to === to) return;
    if (!reduced && (going || far > TURN_TIMING.glide) && typeof sp.scrollTo === 'function') {
      glide.current = { until: now + TURN_TIMING.gliding, to };
      ours.current = now + TURN_TIMING.gliding;
      sp.scrollTo({ top: stops ? to - sp.clientHeight : to, behavior: 'smooth' });
      return;
    }
    ours.current = Math.max(ours.current, now + 80);
    sp.scrollTop = stops ? to - sp.clientHeight : to;
  }, [reduced]);
  // When the coach's hand was last on the page, and where the thread was at the last scroll heard.
  const hand = useRef(0);
  const lastTop = useRef(0);
  useEffect(() => {
    // Listen on the document's capture: at mount the scroller's overflow may not have applied yet, and a listener on the window never hears it.
    const onScroll = (e: Event) => {
      const sp = scrollParentOf(rootRef.current);
      // Another box scrolling (the question box, a table) says nothing about where the coach is in the thread.
      if (!sp || e.target !== sp) return;
      const now = performance.now();
      const gap = sp.scrollHeight - sp.scrollTop - sp.clientHeight;
      if (gap <= 1) glide.current.until = 0;
      // The thread only ever takes itself down. A move back up under the coach's hand is theirs, at once: they are reading, and
      // the answer still being written must not pull them to its end.
      const back = sp.scrollTop < lastTop.current && gap > 1 && now - hand.current < TURN_TIMING.hand;
      lastTop.current = sp.scrollTop;
      // Any other scroll while the thread is moving itself (the send, a glide, a card brought into view) is not the coach going to the edge.
      if (back || now > ours.current) {
        follow.current = !back && gap <= TURN_TIMING.edge;
        heldUntil.current = 0;
        if (back) glide.current.until = 0;
      }
      place();
    };
    const onHand = () => {
      hand.current = performance.now();
    };
    const hands = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;
    const heard = { passive: true, capture: true } as const;
    document.addEventListener('scroll', onScroll, heard);
    for (const h of hands) document.addEventListener(h, onHand, heard);
    return () => {
      document.removeEventListener('scroll', onScroll, heard);
      for (const h of hands) document.removeEventListener(h, onHand, heard);
    };
  }, [place]);
  // A card bringing its own countdown, outcome or form into view: the thread's scroll, not the coach's.
  useEffect(() => {
    const root = rootRef.current;
    const own = () => {
      ours.current = Math.max(ours.current, performance.now() + TURN_TIMING.gliding);
    };
    root?.addEventListener(OWN_SCROLL, own);
    return () => root?.removeEventListener(OWN_SCROLL, own);
  }, []);
  // The thread holds the height it has until it has another. Under the shell's canvas (a size container) WebKit lays the page out
  // part-way through a change, when a row that takes another's place has left and not yet come: that much shorter, a thread at its
  // end would be cut short, and stay there. What arrives is kept up with here too, in the frame it arrives.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const col = colRef.current;
    if (!root || !col || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const c = getComputedStyle(root);
      root.style.setProperty('--ch-ak-floor', `${Math.ceil(col.offsetHeight + parseFloat(c.paddingTop || '0') + parseFloat(c.paddingBottom || '0'))}px`);
      keepUp();
      place();
    });
    ro.observe(col);
    // And the page in view. A message box that grows by a line takes a line of it: the Latest key stands on the box, and a coach at
    // the end stays there.
    const sp = scrollParentOf(root);
    if (sp) ro.observe(sp);
    return () => ro.disconnect();
  }, [keepUp, place]);

  // A thread opened from history shows its newest words; one come back to, the words that were being read.
  const opensAt = useRef(openAt);
  useLayoutEffect(() => {
    if (openedOnSend.current) return;
    const sp = scrollParentOf(rootRef.current);
    if (sp) sp.scrollTop = opensAt.current ?? sp.scrollHeight;
  }, []);

  // ── Send: the question takes the top of the page (MO-3-4, MO-3-5) ──
  const drawn = useRef<string | undefined>(openedOnSend.current ? undefined : lastUserId);
  useLayoutEffect(() => {
    if (!lastUserId || drawn.current === lastUserId) return;
    drawn.current = lastUserId;
    const root = rootRef.current;
    const col = colRef.current;
    const sp = scrollParentOf(root);
    const page = col?.querySelector<HTMLElement>('.ch-ak-page.is-last');
    const bubble = page?.querySelector<HTMLElement>('.ch-th-user p');
    if (!root || !col || !sp || !page) return;
    follow.current = false;
    ours.current = performance.now() + 400;
    heldUntil.current = performance.now() + TURN_TIMING.settle;
    const before = sp.scrollTop;
    toQuestion();
    const delta = Math.min(sp.scrollTop - before, sp.clientHeight);
    // Taken so a stale one never outlives its send; the question no longer flies from it (3.5: a sent question is an insert).
    takeSendSource();
    if (reduced || typeof col.animate !== 'function') return;
    // The scroll position is already final. The older pages slide up to their new places (an insert's FLIP: the base beat on the
    // iOS curve) instead of vanishing; a second send adds its own move on top of one still running (composite add), so nothing snaps.
    if (delta > 1) {
      // The browser's scroll anchoring would take the slide for content moving, and scroll against it.
      col.style.setProperty('overflow-anchor', 'none');
      const slide = col.animate([{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }], { ...SEND_INSERT, composite: 'add' });
      slide.onfinish = slide.oncancel = () => {
        if (col.getAnimations().every((a) => a === slide)) col.style.removeProperty('overflow-anchor');
      };
    }
    if (bubble) {
      // The question rises 8 px into its place as it fades in, on the same clock (3.5). It sits in the moving column, so its own
      // rise starts the column's move lower: the two add up to the 8 px alone.
      const from = delta > 1 ? delta : 0;
      bubble.animate([{ opacity: 0, transform: `translateY(${8 - from}px)` }, { opacity: 1, transform: 'none' }], SEND_INSERT);
    }
  }, [lastUserId, reduced, toQuestion]);

  // While an answer arrives: follow only at the live edge. The Latest key's place is kept up as the content grows.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      keepUp();
      place();
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, busy, error, keepUp, place]);
  const toLatest = () => {
    const sp = scrollParentOf(rootRef.current);
    haptic('select');
    follow.current = true;
    const until = performance.now() + TURN_TIMING.gliding;
    ours.current = until;
    glide.current = { until: reduced ? 0 : until, to: sp?.scrollHeight ?? 0 };
    setMore(null);
    sp?.scrollTo?.({ top: sp.scrollHeight, behavior: reduced ? 'instant' : 'smooth' });
  };

  // ── Receipts that arrive while this thread is on screen: one haptic, and a toast when a write did not complete. A reloaded thread's receipts are not announced again. ──
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const receipts = turns.flatMap((t) => (t.role === 'assistant' ? t.blocks.flatMap((b) => (b.kind === 'receipt' ? [{ ...b, card: t.blocks.flatMap((x) => (x.kind === 'proposal' && x.view.receipt === b.receipt ? [x.view.proposal] : []))[0] ?? null }] : [])) : []));
    if (seen.current === null) {
      seen.current = new Set(receipts.map((r) => r.key));
      return;
    }
    for (const r of receipts) {
      if (seen.current.has(r.key)) continue;
      seen.current.add(r.key);
      // A held write is not saved yet: its haptic comes with the save (the card's own). A failure the coach is looking at needs no toast,
      // and one they took back is no failure.
      if (r.receipt.status === 'completed') {
        // A receipt on its card: the card fires the haptic, at the moment the write is saved (after a hold, that is later than this).
        if (!r.card) haptic('success');
      } else if (r.receipt.status !== 'held' && r.receipt.status !== 'cancelled') {
        haptic('error');
        // The card's own name for it (a receipt may hold the tool's), and the server's sentence: `error` is a code or a fault's words.
        toast({ title: isUnclear(r.receipt) ? UNCLEAR_TITLE : `${r.card?.action ?? r.receipt.action}, not completed`, tone: 'error', body: r.receipt.summary, code: 'CH-13050' });
      }
    }
  }, [turns, toast]);

  // A question that starts waiting is brought into view above the composer, so the coach sees it was kept.
  const waiting = queued?.length ?? 0;
  useEffect(() => {
    if (waiting === 0) return;
    colRef.current?.querySelector<HTMLElement>('[data-ch-queued]:last-of-type')?.scrollIntoView({ block: 'end', behavior: reduced ? 'auto' : 'smooth' });
  }, [waiting, reduced]);

  const openRead = useCallback((messageId: string) => (ref: string, label: string) => onOpenEvidence({ messageId, key: `read-${messageId}-${ref}`, label, ref }), [onOpenEvidence]);

  return (
    <PlanVersions.Provider value={planVersions}>
    <KeepsUp.Provider value={follow}>
    <div ref={rootRef} className={'ch-th' + ' ch-ak-th' + (phone ? ' ch-th--phone' : '') + (density === 'compact' ? ' is-compact' : '')} data-ch-code="CH-13850" data-v2="" data-v3="">
      <div ref={colRef} className="ch-th-col" aria-label="Conversation" role="group">
        {pages.map((page, pageIndex) => {
          const lastPage = pageIndex === pages.length - 1;
          return (
            <div key={page.id} className={'ch-ak-page' + (lastPage ? ' is-last' : '')}>
              {breaks.has(page.id) && (
                <p className="ch-aka-day" role="separator">
                  <span>{breaks.get(page.id)}</span>
                </p>
              )}
              {[
                ...page.turns.map((turn, turnIndex) => {
                const fresh = !knownTurns.current?.has(turn.id);
                if (turn.role === 'user') {
                  return (
                    <div key={turn.id} className={'ch-th-turn ch-th-user' + (fresh ? ' is-new' : '')}>
                      {/* Each question is a heading, so a long chat can be walked question by question (its sources and cards are level 3). */}
                      <p role="heading" aria-level={2}>
                        <AskUserText text={turn.text} names={names} />
                      </p>
                    </div>
                  );
                }
                const isLast = turn.id === lastAssistantId && lastPage;
                const question = page.turns[turnIndex - 1];
                const followUps = viewer === 'player' ? playerFollowUps(turn.followUps, turn.envelopes, question?.role === 'user' ? question.text : '') : turn.followUps;
                const showFollowUps = isLast && !busy && !pending && !error && followUps.length > 0;
                // The turn that answers the page's question keeps one identity from the moment the question is sent, so the island that
                // waited is the island that works: nothing remounts when the server opens the turn.
                const answersQuestion = question?.role === 'user' && turnIndex === 1;
                const end: TurnEnd | null = !isLast || busy ? null : error ? { kind: 'failed', notice: error } : stopped === turn.id ? { kind: 'stopped', restored: !fresh, note: turn.stopped ? turn.note : null } : null;
                return (
                  <AnswerCard
                    key={answersQuestion ? `answer-${question.id}` : turn.id}
                    turn={followUps === turn.followUps ? turn : { ...turn, followUps, followUpPrompts: undefined }}
                    fresh={fresh}
                    showFollowUps={showFollowUps}
                    playersByName={playersByName}
                    onSend={onSend}
                    rating={rating && !turn.active ? { rate: rating.rate, initial: rating.ratings[turn.id] ?? null } : null}
                    sentAt={answersQuestion && turn.active ? (sentAt.current.get(question.id) ?? null) : null}
                    rejoining={rejoining && isLast}
                    end={end}
                    offline={offline}
                    changed={changed}
                    onRetry={onRetry}
                    onNewChat={onNewChat}
                    onOpenRead={openRead(turn.id)}
                    openRef={evidenceFocus?.messageId === turn.id ? (evidenceFocus.ref ?? null) : null}
                    subject={question?.role === 'user' ? scopeWho(question.text, viewer === 'player' ? 'My rounds' : (team ?? 'Your team'), viewer === 'player' ? [] : names) : null}
                    island={island ? { showing: island.turnId === turn.id && !island.pinned, open: island.turnId === turn.id && island.open, onOpen: () => island.openFor(turn.id) } : undefined}
                    actions={(b) => {
                      if (b.kind === 'receipt') {
                        // A receipt with its card is drawn on the card; one alone (an older thread) draws by itself.
                        if (turn.blocks.some((x) => x.kind === 'proposal' && x.view.receipt)) return null;
                        return (
                          <section key={b.key} className="conf">
                            <Receipt receipt={b.receipt} idempotencyKey={b.key.replace(/^r-receipt-/, '')} />
                          </section>
                        );
                      }
                      if (b.kind !== 'proposal') return null;
                      // Several cards in one turn: the one safe "approve all" sits under the last of them.
                      const blocks = turn.blocks.flatMap((x) => (x.kind === 'proposal' ? [x] : []));
                      const proposed = blocks.map((x) => x.view);
                      const several = proposed.length > 1;
                      const last = several && proposed[proposed.length - 1] === b.view;
                      const batch = last || (several && lookA) ? cards.batchOf(proposed) : null;
                      const taskOf = (blk: { key: string; view: (typeof proposed)[number] }) => {
                        const focus = focusForProposal(turn.id, blk.view);
                        return (
                          <TaskCard
                            key={blk.key}
                            view={blk.view}
                            density={density}
                            // The card arrived in this visit while the turn was live: it rises out of the answer. A stored one draws still.
                            fresh={fresh || turn.active}
                            busy={busy}
                            roster={players}
                            team={team}
                            evidence={focus && evidenceAvailable(messages, focus) ? { open: evidenceFocus?.key === blk.view.key, onOpen: () => onOpenEvidence(focus) } : undefined}
                            onApprove={onApprove}
                            onDeny={onDeny}
                            onSend={onSend}
                            onPhase={(key, phase, receipt) => {
                              cards.onPhase(key, phase, receipt);
                              onCardPhase?.(key, phase, receipt);
                            }}
                            onEdit={onEditCard}
                            revision={cards.revisionOf(blk.view)}
                            onEditOpen={cards.onEditOpen}
                            onOpenReceipt={onOpenReceipt}
                            undoSignal={cards.undoSignalOf(blk.view)}
                            together={cards.togetherOf(blk.view)}
                          />
                        );
                      };
                      // Option A on a wide screen: the cards of one turn sit side by side, one band of "Approve both" under them.
                      // The first of them draws the deck; the others draw nothing in their own place.
                      if (lookA && several) {
                        if (proposed[0] !== b.view) return null;
                        return (
                          <div key={b.key} className="ch-akc-deck is-pair">
                            <div className="ch-akc-pair">{blocks.map((blk) => taskOf(blk))}</div>
                            {batch && <BatchBar {...batch} />}
                          </div>
                        );
                      }
                      const task = taskOf(b);
                      // The last of several keeps one place in the tree whether or not the bar is drawn, so its card never remounts mid-hold.
                      if (!last) return task;
                      return (
                        <div key={b.key} className="ch-akc-deck">
                          {task}
                          {batch && <BatchBar {...batch} />}
                        </div>
                      );
                    }}
                    onArtifact={onArtifact}
                    players={players}
                  />
                );
                }),
                // The answer the server has not opened yet. It shares the list and the key of the turn that will take its place.
                lastPage && awaiting && last?.role === 'user' ? (
                <AnswerCard
                  key={`answer-${last.id}`}
                  turn={{ ...pendingTurn(`pending-${last.id}`), active: busy }}
                  fresh
                  showFollowUps={false}
                  playersByName={playersByName}
                  players={players}
                  onSend={onSend}
                  actions={() => null}
                  sentAt={sentAt.current.get(last.id) ?? null}
                  started={false}
                  rejoining={rejoining}
                  end={busy || !error ? null : { kind: 'failed', notice: error }}
                  offline={offline}
                  changed={changed}
                  onRetry={onRetry}
                  onNewChat={onNewChat}
                />
                ) : null,
              ]}
            </div>
          );
        })}
      {/* Option A's offline queue: a question that is waiting for the connection, drawn as the coach's own message with one line under it. */}
      {queued?.map((text, i) => (
        <div key={`queued-${i}-${text}`} className="ch-th-turn ch-th-user ch-aka-queued" data-ch-queued="">
          <p>
            <AskUserText text={text} names={names} />
          </p>
          <small>Sends when you’re online</small>
        </div>
      ))}
      </div>
      {more &&
        createPortal(
          // Option A gives the key a strip of paper of its own above the composer, so it never sits on a figure.
          <div className="ch-ak-jumpw" data-ch-jump="" style={{ '--ch-ak-jump-b': `${more.bottom}px` } as CSSProperties}>
            <button data-ctl="CTL-P013-039" type="button" className={'ch-ak-jump' + (busy ? ' is-live' : '')} aria-label={busy ? 'More below. Jump to the latest' : 'Jump to the latest'} data-ch-press="" onClick={toLatest}>
              <NativeGlass />
              <Icon icon={ArrowDown} size={19} />
              {busy && <LiveDot />}
            </button>
          </div>,
          more.host,
        )}
    </div>
    </KeepsUp.Provider>
    </PlanVersions.Provider>
  );
}
