'use client';

/**
 * ============================================================================
 * CoachHelm · chat · useCoachHelmChat — the ONE conversation store
 * ----------------------------------------------------------------------------
 * Ask, the quick chat, the practice helper and Fairway's chat all run on this
 * hook. Anything the surfaces differ on (width, a history rail, how the
 * composer docks) is a layout decision made by the caller, not a second store.
 *
 * The server owns the conversation. This hook sends ONE thing per request: the
 * coach's new message, or their decision on a waiting card. It never sends the
 * thread back. What comes down is the app's own event stream
 * (`engine/protocol.ts`); the same reducer the server stores `ui_parts` with
 * folds it into the message being drawn, so what is on screen is what a reload
 * restores.
 *
 * What the hook adds on top of the stream:
 *   · a stable idempotency key per question, reused on a retry, so a retry of
 *     an answered question is sent the stored answer instead of a second run;
 *   · visible page context (the player/event chip) sent as part of the message
 *     rather than smuggled in: the coach can always see and remove what is
 *     being sent on their behalf;
 *   · approve/deny helpers named for what they do. Their argument is the card's
 *     id as the thread gives it (`part.approval.id`), which is the action's
 *     ledger key;
 *   · the consent gate (`coachhelm-consent.ts`): nothing is sent until the
 *     person has allowed CoachHelm to share their data with Anthropic. Not now
 *     sends nothing and leaves a `consent` failure, whose Try again asks again;
 *   · the way back to an answer this browser stopped hearing. The server
 *     finishes a coach's answer whoever is listening, so a dropped line, a
 *     locked phone or a reload is not a failure: the answer is picked up where
 *     the server keeps it (`pick-up.ts`). Only Stop ends one, and Stop is said
 *     to the server outright: closing the connection tells it nothing;
 *   · Stop while a card is going through is its Undo. The coach has the box
 *     back at once, and the request is read on for how the card ended.
 * ========================================================================== */

import * as React from 'react';
import type { ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import {
  pendingDecisionKeys,
  applyChatEvent,
  CARD_REVISION_PART,
  createChatEventParser,
  receiptPart,
  suggestionsOf,
  TURN_INCOMPLETE_PART,
  TURN_META_PART,
  TURN_STOPPED_NOTE,
  undoneReceipt,
  type ChatEvent,
  type ChatMessageMetadata,
  type ChatSuggestion,
  type ChatUIMessage,
} from '@/lib/coachhelm/v3/chat/engine/protocol';
import { earlierWords } from '@/lib/coachhelm/v3/chat/earlier-words';
import { CHAT_ERROR_CONSENT, chatErrorKind, type ChatFailureKind } from '@/lib/coachhelm/v3/chat/error-message';
import { withProspectNames } from '@/lib/coachhelm/v3/chat/prospect-names';
import type { RestoredQuestion } from '@/lib/coachhelm/v3/chat/restore';
import { useCoachHelmConsent } from './coachhelm-consent';
import { endsWith, pause, pickUpTurn, type PickedUp } from './pick-up';

const STREAM_ENDPOINT = '/api/coachhelm/v3/chat/stream';
/** Re-render the thread at most this often while an answer streams: per-token renders made long answers stutter on an iPhone. */
const RENDER_INTERVAL_MS = 50;
/** Away from the app at least this long, and the line may have died without saying so: the server is asked. */
const AWAY_MS = 3_000;
/** How long a question waits for the name of the chat it belongs in (a first question stopped before the server had answered). */
const NAME_WAIT_MS = 4_000;

/**
 * Context the current page contributes to a question.
 *
 * Always rendered as a removable chip. The product rule is that nothing is sent
 * on the coach's behalf that they cannot see: hidden page context makes an
 * assistant's answers feel arbitrary, because the coach cannot tell why the same
 * question produced a different answer on a different screen.
 */
export interface ChatContextChip {
  kind: 'player' | 'signal' | 'event' | 'focus_area' | 'goal';
  id: string;
  label: string;
}

export interface UseCoachHelmChatOptions {
  /** Player Ask's route. Left out, today's. */
  endpoint?: string;
  /** Which surface is asking: it decides the tools the server offers. Left out, the Ask tab. */
  surface?: 'ask' | 'quick_chat' | 'practice_helper';
  conversationId?: string | null;
  /**
   * Where the chat was opened from and what is selected there (a screen id and the ids on it), sent with each new
   * message so "how is he putting" on a player's page needs no name. The server checks every id against the caller's
   * own team and drops what it cannot use. Left out, nothing is sent.
   */
  screen?: Record<string, unknown> | null;
  /**
   * False where the server keeps no thread (a player's Ask): an answer whose line drops has no copy to go back to, so it fails at once
   * and Try again asks again, and each question takes the last few messages with it. Left out, answers are kept.
   */
  kept?: boolean;
  /** Messages restored from durable history, already in UI part form. */
  initialMessages?: ChatUIMessage[];
  /** The failure that thread was showing, when it was left (`asLeft`) and is opened again. */
  initialError?: Error;
  /** Chips the host page suggests. The coach may remove any of them. */
  initialContext?: ChatContextChip[];
  /**
   * Called once the server has minted the conversation for a brand-new thread.
   *
   * The page surface uses this to put the id in the address bar so a reload
   * resumes; the drawer deliberately does not, because it floats over whatever
   * page the coach is actually on and must not rewrite that URL.
   */
  onConversationId?: (id: string) => void;
}

export interface UseCoachHelmChatResult {
  messages: ChatUIMessage[];
  status: 'ready' | 'submitted' | 'streaming' | 'error';
  /** The failure, when there is one. Always carries `kind` (`ChatFailureKind`): pick the notice by it, not by the sentence. */
  error: (Error & { kind?: ChatFailureKind; action?: string }) | undefined;
  /**
   * `thinking` while the model has been called and nothing of the answer has arrived. The server's word, not a guess.
   * `rejoining` while this browser is not hearing the answer (its line dropped, or the page was opened again part-way) and is waiting
   * for the server's copy of it. The hook always sets it; it is optional in the type only so a hand-built result (a preview, a test)
   * need not.
   */
  phase?: 'thinking' | 'rejoining' | null;
  /** True while a turn is in flight — drives the composer's stop affordance. */
  busy: boolean;
  conversationId: string | null;

  context: ChatContextChip[];
  addContext: (chip: ChatContextChip) => void;
  removeContext: (id: string) => void;

  /**
   * Ask. `about`: the coach tapped a thing in an earlier answer and is asking about it: the read it came from (the evidence part's
   * `ref`) and the element (`key`, in the forms `engine/about.ts` lists). The server resolves it against the conversation's stored
   * reads; the answering message's `metadata.about` says what it accepted (null: nothing). `chip`: the question is the follow-up
   * chip at this position under the last answer; the server stores that with the question, for measurement only.
   */
  send: (text: string, options?: { about?: { evidence_ref: string; key: string }; chip?: number }) => void;
  /** End the answer where it is; what arrived stays, marked as stopped. While a card is going through, take the card back: it says so itself. */
  stop: () => void;
  retry: () => void;
  newConversation: () => void;
  /**
   * Take up a thread as it stood: one that `newConversation` cleared (Ask's Undo, CH-13925), or quick chat's when its run ends on the
   * Ask page. Its messages, its conversation, and the failure it was showing if any. Nothing is sent, and it does nothing once a
   * question here is on its way. Optional in the type as `revise` is.
   */
  restore?: (snapshot: { conversationId: string | null; messages: ChatUIMessage[]; error?: Error }) => void;
  /**
   * Older messages of the open thread, read a page at a time (R8, audit 2026-12-02: a long chat opens at its newest page). They go
   * above what is shown; nothing is sent. Does nothing while an answer is on its way, and says so: false means the page was not
   * put in, so the caller keeps its place and reads that page again. Optional in the type as `restore` is.
   */
  prependEarlier?: (messages: ChatUIMessage[]) => boolean;
  /**
   * The thread as it stands this instant, in the form `initialMessages` and `initialError` take, for a page that is being left and may
   * be come back to. A question still being answered is marked as the server marks one, without what had arrived of its answer, so the
   * next mount waits for it and picks the whole answer up. Where the server keeps no thread, leaving ends the answer, and it says so.
   * Optional in the type as `restore` is.
   */
  asLeft?: () => { messages: ChatUIMessage[]; error?: Error };

  /**
   * Answer a waiting card. The argument is the card's approval id
   * (`part.approval.id`), never the tool-call id.
   */
  approve: (approvalId: string) => void;
  deny: (approvalId: string) => void;
  /**
   * Change fields on a waiting card (`edits` by the keys its `editable` lists). The card comes back as it then stands, with a
   * `data-card-revision` part beside it saying whether the edit was made. Optional in the type only because a preview builds this
   * result by hand; the hook always returns it.
   */
  revise?: (approvalId: string, edits: Record<string, unknown>) => void;
  /**
   * Confirm several waiting cards at once (the keys given, or every card waiting in the thread). Written in the order proposed after
   * one shared Undo window; the first failure stops the batch and the cards after it wait again. Optional in the type as `revise` is.
   */
  approveAll?: (approvalIds?: string[]) => void;
  /**
   * What to ask next, for the last answer: two to four, or none. They arrive a moment AFTER the turn is over (`status` is already
   * `ready` and the coach can already type), and they are gone as soon as anything newer is in the thread. Tapping one is
   * `send(suggestion.prompt)`: nothing else. Optional in the type only because a preview builds this result by hand.
   */
  suggestions?: ChatSuggestion[];
}

/** A card's proposal as the thread holds it. */
function proposalOf(messages: readonly ChatUIMessage[], key: string): { revision?: unknown; action?: unknown } | undefined {
  for (const message of messages) {
    const part = message.parts.find((p) => p.type === 'data-action-proposal' && p.id === `proposal-${key}`);
    if (part) return part.data as { revision?: unknown; action?: unknown } | undefined;
  }
  return undefined;
}
/** The revision of a card's proposal as the thread holds it; nothing for a card never edited. */
function revisionSeen(messages: readonly ChatUIMessage[], key: string): { revision?: number } {
  const revision = proposalOf(messages, key)?.revision;
  return typeof revision === 'number' && revision > 0 ? { revision } : {};
}

/** A refused request, in the shape `describeChatError` reads (a status and the response body). */
function refusal(status: number, body: string): Error {
  return Object.assign(new Error(body || `Request failed (${status})`), { statusCode: status, responseBody: body });
}

type Outgoing =
  | { kind: 'message'; text: string; key: string; about?: { evidence_ref: string; key: string }; chip?: number }
  | { kind: 'decision'; key: string; approved: boolean }
  | { kind: 'revise'; key: string; edits: Record<string, unknown> }
  | { kind: 'approve_all'; keys: string[] };
/** The card a card request is about (the first of a batch): its message is the one the response folds into. */
const cardKeyOf = (outgoing: Exclude<Outgoing, { kind: 'message' }>): string => (outgoing.kind === 'approve_all' ? (outgoing.keys[0] ?? '') : outgoing.key);

/** The request the coach is waiting on. */
interface Flight {
  outgoing: Outgoing;
  /** The id it is sent under: what Stop names. */
  turn: string;
  /** Ends this browser's side of it. */
  abort: AbortController;
  startedAt: number;
  /** It has left the browser, so the server may be working on it. */
  sent: boolean;
  /** The coach stopped it: nothing more of it is drawn, except how a card it was confirming ended. */
  stopped: boolean;
  /** The cards of a stopped request that nothing has been said of yet, each with the hold it was given meanwhile. */
  unsettled: Map<string, ChatEvent | null>;
  /** Settles once the server has said which chat it is in, or never will. */
  named: Promise<void>;
  /** The coach is back after a while, or the connection is: ask the server, in case the line died without a word. */
  recheck: () => void;
}

/** The cards a request confirms: what Stop takes back. */
const confirmedBy = (outgoing: Outgoing): string[] => (outgoing.kind === 'approve_all' ? outgoing.keys : outgoing.kind === 'decision' && outgoing.approved ? [outgoing.key] : []);
/** The card an event is about; null for everything else in an answer. */
function cardOf(event: ChatEvent): string | null {
  if (event.type === 'decision' || event.type === 'decision_reopened') return event.key;
  if (event.type === 'receipt' || event.type === 'proposal') return event.part.id?.slice(event.type.length + 1) || null;
  if (event.type === 'part' && event.part.type === CARD_REVISION_PART) return (event.part.data as { key?: string } | undefined)?.key ?? null;
  return null;
}
const isHold = (event: ChatEvent): boolean => event.type === 'receipt' && (event.part.data as ActionReceipt | undefined)?.status === 'held';

const holdsCard = (message: ChatUIMessage, key: string): boolean => message.role === 'assistant' && message.parts.some((p) => (p as { approval?: { id?: unknown } }).approval?.id === key);
const questionKeyOf = (message: ChatUIMessage | undefined): string | null => {
  const stored = (message?.metadata as Partial<RestoredQuestion> | undefined)?.client_turn_id;
  if (typeof stored === 'string' && stored) return stored;
  return message?.id.startsWith('user-') ? message.id.slice('user-'.length) : null;
};
const wordsIn = (message: ChatUIMessage): string => (message.parts ?? []).map((p) => (p.type === 'text' ? p.text : '')).join('').trim();
/** The last question of a restored thread, when its answer was still being written as the thread was read. */
export function stillBeingAnswered(messages: readonly ChatUIMessage[]): { text: string; key: string } | null {
  const last = messages.at(-1);
  const asked = last?.role === 'user' ? (last.metadata as Partial<RestoredQuestion> | undefined) : undefined;
  return last && asked?.answering && asked.client_turn_id ? { text: wordsIn(last), key: asked.client_turn_id } : null;
}

/** What the stored turn says of the cards a request was about: decided and finished, decided and still in hand, or never decided. */
const cardsAsStored = (keys: readonly string[]) => (events: readonly ChatEvent[]): 'over' | 'going' | 'not_there' => {
  if (!events.some((e) => e.type === 'decision' && keys.includes(e.key))) return 'not_there';
  return events.some(isHold) ? 'going' : 'over';
};

/** A thread whose last question was stopped, as the server stores it: what had arrived, how long it ran, and the mark under it. */
function withStop(messages: readonly ChatUIMessage[], ranMs: number): ChatUIMessage[] {
  const last = messages.at(-1);
  const answer: ChatUIMessage = last?.role === 'assistant' ? last : { id: newKey(), role: 'assistant', parts: [] };
  const began = (answer.metadata as ChatMessageMetadata | undefined)?.started_at ?? new Date(Date.now() - ranMs).toISOString();
  const marked = [
    { type: TURN_META_PART, id: 'turn-meta', data: { started_at: began, duration_ms: Math.round(ranMs), reads: 0 } },
    { type: TURN_INCOMPLETE_PART, id: 'turn-verdict', data: { note: TURN_STOPPED_NOTE } },
  ].reduce((message, part) => applyChatEvent(message, { type: 'part', part }), answer);
  return [...(last === answer ? messages.slice(0, -1) : messages), marked];
}

export function useCoachHelmChat(options: UseCoachHelmChatOptions = {}): UseCoachHelmChatResult {
  const [conversationId, setConversationId] = React.useState<string | null>(options.conversationId ?? null);
  const [context, setContext] = React.useState<ChatContextChip[]>(options.initialContext ?? []);
  const [messages, setMessages] = React.useState<ChatUIMessage[]>(options.initialMessages ?? []);
  // Opened part-way through an answer: the thread is waiting from its first paint, and the answer is picked up below.
  const [partWay] = React.useState(() => stillBeingAnswered(options.initialMessages ?? []));
  const [error, setError] = React.useState<Error | undefined>(partWay ? undefined : options.initialError);
  const [status, setStatus] = React.useState<UseCoachHelmChatResult['status']>(partWay ? 'submitted' : error ? 'error' : 'ready');
  const [phase, setPhase] = React.useState<NonNullable<UseCoachHelmChatResult['phase']> | null>(partWay ? 'rejoining' : null);

  // The thread as of the last event, ahead of what React has drawn: events fold in here and are flushed on a timer.
  const thread = React.useRef<ChatUIMessage[]>(messages);
  const conversation = React.useRef<string | null>(conversationId);
  const inFlight = React.useRef<Flight | null>(null);
  // A first question stopped before the server had named its chat: the name is on its way, and the next question belongs in that chat.
  const naming = React.useRef<Promise<void> | null>(null);
  // A response whose turn is over (`done` has arrived) but whose stream is still open: the server may send the answer's
  // suggestions after `done`. The coach is no longer waiting on it; anything they do next ends it.
  const tail = React.useRef<AbortController | null>(null);
  const flushTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // The last question and the key it was sent under, so a retry dedupes against the turn it is retrying.
  const lastQuestion = React.useRef<{ text: string; key: string; about?: { evidence_ref: string; key: string }; chip?: number } | null>(null);
  // The last decision sent, so a Confirm whose response was lost can be sent again: the server runs a key at most once.
  const lastDecision = React.useRef<{ key: string; approved: boolean } | null>(null);
  /** What `newConversation` cleared from the retry state, so `restore` (Ask's Undo) brings back a working Try again. */
  const clearedRetry = React.useRef<{ conversationId: string | null; question: typeof lastQuestion.current; decision: typeof lastDecision.current } | null>(null);
  // A Confirm keeps its request open through the Undo window, so a coach with several cards presses the next one while the first
  // is still open. Those presses are kept and sent in the order pressed, one request at a time.
  const cardQueue = React.useRef<Array<Exclude<Outgoing, { kind: 'message' }>>>([]);
  const beginCard = React.useRef<(outgoing: Exclude<Outgoing, { kind: 'message' }>) => void>(() => undefined);
  const endpoint = options.endpoint ?? STREAM_ENDPOINT;
  const surface = options.surface;
  const kept = options.kept ?? true;
  // Read when a message is sent, so the screen is the one the coach is on at that moment.
  const screen = React.useRef(options.screen ?? null);
  screen.current = options.screen ?? null;

  // The consent gate, read when a request is about to go, so a choice made a moment ago (in Settings, or another sheet) counts.
  const consentGate = useCoachHelmConsent();
  const consent = React.useRef(consentGate);
  consent.current = consentGate;

  const onConversationId = options.onConversationId;
  /**
   * Adopt the id the server minted for a brand-new thread. Without it the next
   * question would post `conversation_id: null` again and mint ANOTHER
   * conversation: a two-question thread would land in history as two stubs.
   */
  const adoptConversation = React.useCallback(
    (id: string) => {
      if (conversation.current === id) return;
      conversation.current = id;
      setConversationId(id);
      onConversationId?.(id);
    },
    [onConversationId],
  );

  const flush = React.useCallback(() => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
    flushTimer.current = null;
    setMessages(thread.current);
  }, []);
  const scheduleFlush = React.useCallback(() => {
    if (flushTimer.current) return;
    flushTimer.current = setTimeout(flush, RENDER_INTERVAL_MS);
  }, [flush]);

  /** An event about a card, put on the message that holds the card, wherever that is in the thread by now. */
  const onCard = React.useCallback(
    (key: string, event: ChatEvent) => {
      thread.current = thread.current.map((m) => (holdsCard(m, key) ? applyChatEvent(m, event) : m));
      scheduleFlush();
    },
    [scheduleFlush],
  );

  // Leaving the page stops this browser listening (the server finishes a coach's answer; it is there when they come back). The leaving is
  // deferred by a tick and called off if the component mounts again at once: React's StrictMode unmounts and remounts every component in
  // development, and that must not cut off a question just asked.
  const leaving = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => {
    if (leaving.current) clearTimeout(leaving.current);
    leaving.current = null;
    return () => {
      leaving.current = setTimeout(() => {
        inFlight.current?.abort.abort();
        tail.current?.abort();
        if (flushTimer.current) clearTimeout(flushTimer.current);
      }, 0);
    };
  }, []);

  // A phone that was locked, or put on another app, comes back to a line that may be dead and has not said so; so does a device
  // that changed networks.
  React.useEffect(() => {
    let left = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') left = Date.now();
      else if (left > 0 && Date.now() - left >= AWAY_MS) inFlight.current?.recheck();
    };
    const onOnline = () => inFlight.current?.recheck();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const run = React.useCallback(
    /** `pick_up`: the question was sent before this page was opened, and only its answer is wanted. */
    async (outgoing: Outgoing, how: 'send' | 'pick_up' = 'send') => {
      inFlight.current?.abort.abort();
      // The last answer's suggestions, if they have not arrived yet, no longer belong under the last answer.
      tail.current?.abort();
      tail.current = null;
      const abort = new AbortController();
      let settleName: () => void = () => undefined;
      const flight: Flight = {
        outgoing,
        turn: outgoing.kind === 'message' ? outgoing.key : newKey(),
        abort,
        startedAt: performance.now(),
        sent: how === 'pick_up',
        stopped: false,
        unsettled: new Map(),
        named: new Promise((resolve) => (settleName = resolve)),
        recheck: () => undefined,
      };
      inFlight.current = flight;
      setError(undefined);
      // Busy from the press, the consent sheet included: a question with no answer and an idle status reads as one that failed.
      setStatus('submitted');

      const cards = outgoing.kind === 'message' ? [] : outgoing.kind === 'approve_all' ? outgoing.keys : [outgoing.key];
      // The message the response's events fold into: a new assistant message, or the one holding the card being answered.
      let target: string | null = null;
      const fold = (event: ChatEvent) => {
        if (event.type === 'message_start') {
          adoptConversation(event.conversation_id);
          const holder = outgoing.kind === 'message' ? undefined : thread.current.find((m) => holdsCard(m, cardKeyOf(outgoing)));
          if (event.resumed && holder) {
            target = holder.id;
          } else {
            target = event.message_id;
            // When the turn began and the screen the server resolved for it, kept on the message for the thread to draw.
            const metadata: ChatMessageMetadata = { ...(event.started_at ? { started_at: event.started_at } : {}), ...(event.context === undefined ? {} : { context: event.context }), ...(event.about === undefined ? {} : { about: event.about }) };
            // An answer picked up again takes the place of what had arrived of it.
            const held = thread.current.find((m) => m.id === event.message_id);
            const known = { ...((held?.metadata as object | undefined) ?? {}), ...metadata };
            const fresh: ChatUIMessage = { id: event.message_id, role: 'assistant', parts: [], ...(Object.keys(known).length > 0 ? { metadata: known } : {}) };
            thread.current = held ? thread.current.map((m) => (m === held ? fresh : m)) : [...thread.current, fresh];
          }
          return;
        }
        if (event.type === 'phase') {
          setPhase(event.phase);
          return;
        }
        if (event.type === 'error') {
          setError(Object.assign(new Error(event.message), { action: event.action, kind: event.kind ?? 'model' }));
          return;
        }
        if (event.type === 'done' || event.type === 'usage' || !target) return;
        // How a card in an earlier message ended (withdrawn because the coach asked something else, or settled by a Confirm whose
        // connection was lost): the event names that message, and it is not the start of this answer.
        const earlier = (event.type === 'decision' || event.type === 'receipt') && event.message_id ? event.message_id : null;
        // The first thing of the answer itself ends the wait.
        if (!earlier) setPhase(null);
        const id = earlier ?? target;
        thread.current = thread.current.map((m) => (m.id === id ? applyChatEvent(m, event) : m));
      };

      let failed = false;
      let finished = false;
      // The turn is over for the coach: the composer is theirs again and the next card they pressed is sent. Called when `done`
      // arrives (the stream may stay open a moment longer for the suggestions) and again, to no effect, when the stream ends.
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        if (inFlight.current !== flight) return;
        inFlight.current = null;
        setPhase(null);
        flush();
        setStatus(failed ? 'error' : 'ready');
        // The next card the coach pressed meanwhile. After a failure they are dropped: the coach sees what failed and decides again.
        const next = failed ? undefined : cardQueue.current.shift();
        if (failed) cardQueue.current = [];
        if (next) beginCard.current(next);
      };

      // The question whose turn this is: its own, or the one above the message that holds the card. Null: there is nothing to pick up. The
      // server keeps no thread, the turn is from before questions kept their key, or it is an edit to a card (made again in a moment).
      const holderAt = outgoing.kind === 'message' ? -1 : thread.current.findIndex((m) => holdsCard(m, cardKeyOf(outgoing)));
      const asked = !kept || outgoing.kind === 'revise' ? null : outgoing.kind === 'message' ? outgoing.key : questionKeyOf(thread.current.slice(0, Math.max(0, holderAt)).findLast((m) => m.role === 'user'));
      const look = (signal: AbortSignal) => pickUpTurn({ endpoint, turn: asked!, conversationId: conversation.current, signal, ...(cards.length > 0 ? { reads: cardsAsStored(cards) } : {}) });
      /** What a look found while the line was still open. It ended the line, so it is not looked for a second time. */
      let found: PickedUp | Error | null = null;
      /** Wait for the server's copy of the turn and draw it. */
      const pickUp = async (): Promise<'drawn' | 'none' | 'refused'> => {
        if (asked === null) return 'refused';
        setPhase('rejoining');
        flush();
        const already = found;
        found = null;
        if (already instanceof Error) throw already;
        const got = already ?? (await look(abort.signal));
        if (typeof got === 'string') return got;
        if (flight.stopped || abort.signal.aborted) return 'none';
        for (const event of got) fold(event);
        return 'drawn';
      };
      /** The request goes on after Stop only for how its cards end. A hold is not counted down: the server is taking it back. */
      const afterStop = (event: ChatEvent) => {
        const key = cardOf(event);
        if (key === null) return;
        if (isHold(event)) flight.unsettled.set(key, event);
        else {
          if (event.type !== 'decision' || !event.approved) flight.unsettled.delete(key);
          onCard(key, event);
        }
      };

      /** The server has begun to answer this request. */
      let heard = false;
      /** Send the request and draw what comes back, to its last event. Throws when it is refused or the line drops first. */
      const exchange = async () => {
        const line = endsWith(abort.signal);
        let check: AbortController | null = null;
        const endCheck = () => {
          check?.abort();
          check = null;
        };
        flight.recheck = () => {
          if (check || finished || asked === null) return;
          const looking = endsWith(line.signal);
          check = looking;
          void look(looking.signal)
            .catch((err: unknown) => (err instanceof Error ? err : new Error('')))
            .then((got) => {
              // Refused is no word on the turn: this browser may not ask (its session has ended), and the line is all it has.
              if (looking.signal.aborted || got === 'refused') return;
              // Whatever else the server knows of the turn, a line that has said nothing by now is dead.
              found = got;
              line.abort();
            });
        };
        try {
          await converse(line.signal, endCheck);
        } finally {
          // The line is over. A look still out was for it: what that finds must not be taken for word of a later try.
          endCheck();
          flight.recheck = () => undefined;
        }
      };
      /** The request itself, on one line. `alive` is called for everything that comes down it. */
      const converse = async (signal: AbortSignal, alive: () => void) => {
        // The server has no copy of this thread to read: the last few things said go with the question, from this page alone.
        const before = kept || outgoing.kind !== 'message' ? [] : earlierWords(thread.current);
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal,
          body: JSON.stringify({
            conversation_id: conversation.current,
            client_turn_id: flight.turn,
            ...(surface ? { surface } : {}),
            ...(outgoing.kind === 'message'
              ? { message: outgoing.text, ...(screen.current ? { screen: screen.current } : {}), ...(outgoing.about ? { about: outgoing.about } : {}), ...(outgoing.chip === undefined ? {} : { chip: outgoing.chip }), ...(before.length > 0 ? { earlier: before } : {}) }
              : // The revision of the card as this browser holds it goes with every answer or edit, so the server never confirms or
                // edits a card other than the one on screen.
                outgoing.kind === 'approve_all'
                ? { approve_all: { cards: outgoing.keys.map((key) => ({ key, ...revisionSeen(thread.current, key) })) } }
                : { decision: { key: outgoing.key, ...(outgoing.kind === 'decision' ? { approved: outgoing.approved } : { edits: outgoing.edits }), ...revisionSeen(thread.current, outgoing.key) } }),
          }),
        });
        const minted = response.headers.get('x-conversation-id');
        // Stopped before the server had answered: its chat's name was still wanted, unless the coach has started another since.
        if (minted && (!flight.stopped || naming.current === flight.named)) adoptConversation(minted);
        settleName();
        if (flight.stopped && outgoing.kind === 'message') return abort.abort();
        if (!response.ok || !response.body) throw refusal(response.status, await response.text().catch(() => ''));
        heard = true;

        const parse = createChatEventParser();
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          alive();
          for (const event of parse(decoder.decode(value, { stream: true }))) {
            if (flight.stopped) {
              afterStop(event);
              continue;
            }
            // After `done` the only thing that may still come is the answer's suggestions; anything else is not this protocol's.
            if (finished) {
              if (event.type === 'suggestions' && !abort.signal.aborted) fold(event);
              continue;
            }
            if (event.type === 'error') failed = true;
            fold(event);
            if (event.type === 'done') {
              finished = true;
              // What is still to come is read without the coach waiting on it.
              tail.current = abort;
              release();
              continue;
            }
            if (event.type !== 'message_start' && event.type !== 'phase') setStatus((s) => (s === 'submitted' ? 'streaming' : s));
          }
          if (finished) flush();
          else scheduleFlush();
        }
        // A stream that ends without its last event was cut off: what arrived is a fragment, not an answer.
        if (!finished) throw new Error('');
      };

      try {
        if (how === 'pick_up') {
          if ((await pickUp()) !== 'drawn' && !abort.signal.aborted) throw new Error('');
          return;
        }
        // Nothing leaves the browser until the person has allowed it. Not now is a failure of its own kind: nothing was sent.
        const gate = consent.current;
        if (gate && !(await gate.ensure())) throw Object.assign(new Error(CHAT_ERROR_CONSENT), { consentDeclined: true });
        if (abort.signal.aborted) return;
        if (conversation.current === null && naming.current) {
          const name = naming.current;
          await Promise.race([name, pause(NAME_WAIT_MS, abort.signal)]);
          // Not in time: this question starts a chat of its own, and a name that comes later must not pull the page back to the other.
          if (naming.current === name) naming.current = null;
        }
        if (abort.signal.aborted) return;
        flight.sent = true;
        for (let first = true; ; first = false) {
          try {
            return await exchange();
          } catch (err) {
            // A turn that is already over cannot fail: a connection lost while its suggestions were on the way costs only them.
            if (abort.signal.aborted || flight.stopped || released) return;
            // A refusal is the server's last word, except the one that says an earlier send of this question is still being answered.
            const refused = typeof (err as { statusCode?: unknown }).statusCode === 'number';
            const elsewhere = refused && (err as { statusCode?: number }).statusCode === 409;
            if (refused && !elsewhere) throw err;
            const got = await pickUp();
            if (got === 'drawn' || abort.signal.aborted) return;
            // None is coming. A question the server never had, or whose earlier try has ended since, is asked once more; an answer that
            // began here and failed there is not run again unasked, and a card is only ever confirmed by the coach.
            if (got === 'refused' || outgoing.kind !== 'message' || !first || (heard && !elsewhere)) throw err;
          }
        }
      } catch (err) {
        if (abort.signal.aborted || flight.stopped || released) return;
        failed = true;
        const failure = err instanceof Error ? err : new Error('');
        // A refused request carries its kind (the server's, or the status's). Anything else here is a connection that dropped:
        // the device is offline, a Confirm's response was lost, or an answer was cut off.
        const kind: ChatFailureKind = (failure as { consentDeclined?: unknown }).consentDeclined
          ? 'consent'
          : typeof (failure as { statusCode?: unknown }).statusCode === 'number'
            ? chatErrorKind(failure)
            : typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'offline'
              : outgoing.kind !== 'message'
                ? 'card_retry'
                : 'lost';
        // The server says there is no grant (withdrawn in another tab, or a grant from an older disclosure): the next try asks again.
        if (kind === 'consent') consent.current?.forget();
        setError(Object.assign(failure, { kind }));
      } finally {
        settleName();
        if (tail.current === abort) tail.current = null;
        release();
        // Stopped, and the line ended before saying how these cards did. One that was held follows its own hold; one nothing was heard
        // of waits for the coach again (its key runs once, so pressing it is safe whatever happened).
        for (const [key, hold] of flight.unsettled) onCard(key, hold ?? { type: 'decision_reopened', key, reason: 'stopped' });
        flight.unsettled.clear();
      }
    },
    [adoptConversation, endpoint, flush, kept, onCard, scheduleFlush, surface],
  );

  const opened = React.useRef(false);
  React.useEffect(() => {
    if (opened.current || !partWay) return;
    opened.current = true;
    lastQuestion.current = partWay;
    void run({ kind: 'message', ...partWay }, 'pick_up');
  }, [partWay, run]);

  const send = React.useCallback(
    (text: string, options?: { about?: { evidence_ref: string; key: string }; chip?: number }) => {
      const trimmed = text.trim();
      if (!trimmed || inFlight.current) return;
      // Context is prefixed as visible text, so the transcript records exactly
      // what the model was told — no invisible side channel.
      const prefix = context.length > 0 ? `[Context: ${context.map((c) => `${c.kind.replace('_', ' ')} ${c.label}`).join('; ')}]\n` : '';
      // What was tapped goes with the question, and with a retry of it.
      const chip = typeof options?.chip === 'number' && Number.isInteger(options.chip) && options.chip >= 0 && options.chip <= 9 ? options.chip : undefined;
      const question = { text: prefix + trimmed, key: newKey(), ...(options?.about ? { about: options.about } : {}), ...(chip === undefined ? {} : { chip }) };
      lastQuestion.current = question;
      lastDecision.current = null;
      thread.current = [...thread.current, { id: `user-${question.key}`, role: 'user', parts: [{ type: 'text', text: question.text }] }];
      setMessages(thread.current);
      void run({ kind: 'message', ...question });
    },
    [context, run],
  );

  /**
   * Try again. After a failed decision, the same decision is sent again.
   * Otherwise ask the last question again under ITS OWN key. The server answers a key
   * that already has an answer with that answer, and replaces a failed attempt
   * instead of adding a second question: a retry can never fork into a thread
   * of duplicates, however many times the coach presses it.
   */
  const retry = React.useCallback(() => {
    if (inFlight.current) return;
    // What failed last was a decision: send the same decision again. A key that already ran is answered with its stored outcome.
    const decision = lastDecision.current;
    if (decision) {
      void run({ kind: 'decision', ...decision });
      return;
    }
    let question = lastQuestion.current;
    let at = question ? thread.current.findIndex((m) => m.id === `user-${question!.key}`) : -1;
    if (!question) {
      // After a remount (S5, audit 2026-12-02 finding 4) nothing was sent in this life of the hook: the question is the stored
      // thread's last one. Its own client_turn_id when the thread carries it (a failed turn never satisfies a key, so it is asked
      // again, not replayed), else a new key.
      for (let i = thread.current.length - 1; i >= 0; i--) {
        const m = thread.current[i]!;
        if (m.role !== 'user') continue;
        const text = wordsIn(m);
        if (!text) break;
        question = { text, key: questionKeyOf(m) ?? newKey() };
        at = i;
        break;
      }
      if (!question) return;
      lastQuestion.current = question;
    }
    // Whatever the failed attempt drew after the question is replaced by the new answer.
    if (at !== -1) thread.current = thread.current.slice(0, at + 1);
    setMessages(thread.current);
    void run({ kind: 'message', ...question });
  }, [run]);

  const stop = React.useCallback(() => {
    cardQueue.current = [];
    tail.current?.abort();
    tail.current = null;
    const flight = inFlight.current;
    inFlight.current = null;
    if (flight) {
      flight.stopped = true;
      const cards = confirmedBy(flight.outgoing);
      if (flight.sent) {
        // Said outright: the server finishes an answer whose browser has only gone away, and a card that is held goes through.
        void fetch(endpoint, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_turn_id: flight.turn, conversation_id: conversation.current, ...(cards.length > 0 ? { cards } : {}) }), keepalive: true })
          .then(async (r) => (r.ok ? ((await r.json()) as { undone?: string[] }) : null))
          .then((said) => {
            for (const key of said?.undone ?? []) {
              flight.unsettled.delete(key);
              onCard(key, { type: 'decision', key, approved: true });
              onCard(key, { type: 'receipt', part: receiptPart(key, undoneReceipt(String(proposalOf(thread.current, key)?.action ?? ''))) });
            }
          })
          .catch(() => undefined);
      }
      if (flight.outgoing.kind === 'message') {
        thread.current = withStop(thread.current, performance.now() - flight.startedAt);
        if (flight.sent && conversation.current === null) naming.current = flight.named;
        else flight.abort.abort();
      } else {
        // Not to be sent again by a Try again: the coach has just taken it back.
        lastDecision.current = null;
        if (!flight.sent) flight.abort.abort();
        // A card whose hold has not begun stays on its way, with nothing to press, until the server says how it ended.
        else
          for (const key of cards) {
            if (thread.current.some((m) => m.parts.some((p) => p.type === 'data-action-receipt' && p.id === `receipt-${key}`))) continue;
            flight.unsettled.set(key, null);
            onCard(key, { type: 'decision', key, approved: true });
          }
      }
    }
    setPhase(null);
    flush();
    setStatus('ready');
  }, [endpoint, flush, onCard]);

  const newConversation = React.useCallback(() => {
    cardQueue.current = [];
    tail.current?.abort();
    tail.current = null;
    inFlight.current?.abort.abort();
    inFlight.current = null;
    naming.current = null;
    clearedRetry.current = { conversationId: conversation.current, question: lastQuestion.current, decision: lastDecision.current };
    conversation.current = null;
    lastQuestion.current = null;
    lastDecision.current = null;
    thread.current = [];
    setConversationId(null);
    setContext([]);
    setMessages([]);
    // The old thread's failure must not follow the coach into the new one.
    setError(undefined);
    setPhase(null);
    setStatus('ready');
  }, []);

  const restore = React.useCallback((snapshot: { conversationId: string | null; messages: ChatUIMessage[]; error?: Error }) => {
    // A question in the new chat is on its way: that chat is the coach's latest choice, and it stays.
    if (inFlight.current) return;
    const cleared = clearedRetry.current;
    clearedRetry.current = null;
    if (cleared && cleared.conversationId === snapshot.conversationId) {
      lastQuestion.current = cleared.question;
      lastDecision.current = cleared.decision;
    }
    conversation.current = snapshot.conversationId;
    thread.current = snapshot.messages;
    setConversationId(snapshot.conversationId);
    setMessages(snapshot.messages);
    setError(snapshot.error);
    setPhase(null);
    setStatus(snapshot.error ? 'error' : 'ready');
  }, []);

  const addContext = React.useCallback((chip: ChatContextChip) => {
    setContext((prev) => (prev.some((c) => c.id === chip.id) ? prev : [...prev, chip]));
  }, []);

  const removeContext = React.useCallback((id: string) => {
    setContext((prev) => prev.filter((c) => c.id !== id));
  }, []);

  /** Send a card request now, or keep it until the card request in flight has finished. Ignored while an answer is streaming. */
  const pressCard = React.useCallback(
    (outgoing: Exclude<Outgoing, { kind: 'message' }>) => {
      const same = (other: Outgoing) => JSON.stringify(other) === JSON.stringify(outgoing);
      if (inFlight.current) {
        const now = inFlight.current.outgoing;
        if (now.kind !== 'message' && !same(now) && !cardQueue.current.some(same)) cardQueue.current.push(outgoing);
        return;
      }
      beginCard.current(outgoing);
    },
    [],
  );
  React.useEffect(() => {
    beginCard.current = (outgoing) => {
      // Only a decision can be tried again as it was: an edit or a batch is pressed again by the coach.
      lastDecision.current = outgoing.kind === 'decision' ? { key: outgoing.key, approved: outgoing.approved } : null;
      void run(outgoing);
    };
  }, [run]);

  const decide = React.useCallback(
    (approvalId: string, approved: boolean) => {
      if (!approvalId) return;
      pressCard({ kind: 'decision', key: approvalId, approved });
    },
    [pressCard],
  );
  /** Change fields on a waiting card. The server plans it again and sends the card as it then stands, with a `data-card-revision` part saying whether the edit was made. */
  const revise = React.useCallback(
    (approvalId: string, edits: Record<string, unknown>) => {
      if (!approvalId) return;
      pressCard({ kind: 'revise', key: approvalId, edits });
    },
    [pressCard],
  );
  /**
   * Confirm several waiting cards at once: the ones given, or every card still waiting in the thread. The server writes them in
   * the order they were proposed after one shared Undo window, and stops at the first that fails (the rest wait again).
   */
  const approveAll = React.useCallback(
    (approvalIds?: string[]) => {
      const keys = approvalIds ?? thread.current.flatMap((m) => pendingDecisionKeys(m));
      if (keys.length === 0) return;
      pressCard({ kind: 'approve_all', keys: [...new Set(keys)] });
    },
    [pressCard],
  );
  const approve = React.useCallback((approvalId: string) => decide(approvalId, true), [decide]);
  const deny = React.useCallback((approvalId: string) => decide(approvalId, false), [decide]);

  const prependEarlier = React.useCallback((earlier: ChatUIMessage[]): boolean => {
    if (inFlight.current) return false;
    if (earlier.length === 0) return true;
    const have = new Set(thread.current.map((m) => m.id));
    thread.current = [...earlier.filter((m) => !have.has(m.id)), ...thread.current];
    setMessages(thread.current);
    return true;
  }, []);

  const asLeft = React.useCallback((): { messages: ChatUIMessage[]; error?: Error } => {
    const flight = inFlight.current;
    // A card says itself how it ended, and its Try again would be the question's by then.
    if (flight?.outgoing.kind !== 'message') return { messages: thread.current, ...(error && !lastDecision.current ? { error } : {}) };
    // Not sent yet: the question stands with no answer, and that is what the thread will say.
    if (!flight.sent) return { messages: thread.current };
    if (!kept) return { messages: withStop(thread.current, performance.now() - flight.startedAt) };
    const at = thread.current.findLastIndex((m) => m.role === 'user');
    const asked = thread.current[at];
    const key = questionKeyOf(asked);
    if (!asked || !key) return { messages: thread.current };
    return { messages: [...thread.current.slice(0, at), { ...asked, metadata: { ...(asked.metadata as object | undefined), client_turn_id: key, answering: true } }] };
  }, [error, kept]);

  const busy = status === 'submitted' || status === 'streaming';
  // The last answer's, and only while it is the last thing in the thread and nothing is being asked.
  // The thread is kept as it was written, with prospects under their labels; the coach reads it with their names.
  const drawn = React.useMemo(() => withProspectNames(messages), [messages]);
  const last = drawn[drawn.length - 1];
  const suggestions = React.useMemo(() => (status === 'ready' && last?.role === 'assistant' ? suggestionsOf(last.parts) : []), [status, last]);

  return {
    messages: drawn,
    status,
    error,
    phase,
    busy,
    conversationId,
    context,
    addContext,
    removeContext,
    send,
    stop,
    retry,
    prependEarlier,
    asLeft,
    newConversation,
    restore,
    approve,
    deny,
    revise,
    approveAll,
    suggestions,
  };
}

function newKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `turn-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
