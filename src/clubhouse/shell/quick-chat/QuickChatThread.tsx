'use client';

import { ArrowUpRight, CalendarPlus, ChartColumn, CircleDot, LayoutList, ListTodo, ListChecks, type LucideIcon, MapPin, MessageSquare, Plane, Target, TrendingDown, UserPlus, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import type { ChatUIMessage } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { CHAT_ERROR_DID_NOT_FINISH, describeChatError, failedEarlier } from '../../data/coachhelm-chat-error';
import { answerNeverCame, buildTurns, failedTurnNote, pendingApproval, type AskProposalView, type EvidenceFocus } from '../../data/coachhelm-chat-thread';
import { isoDay } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { CH_EASE, CH_FADE_MS } from '../../lib/motion';
import type { ChMotionMode } from '../../lib/reduced-motion';
import { isUnclear } from '../../screens/coachhelm/chat/cards/truth';
import { AskEvidencePanel } from '../../screens/coachhelm/chat/EvidencePanel';
import { askLinkHref } from '../../data/coachhelm-chat-links';
import { growField } from './composer-grow';
import { AskPlusMenu } from '../../screens/coachhelm/chat/PlusMenu';
import { noteSendSource } from '../../screens/coachhelm/chat/send-source';
import { AskThread } from '../../screens/coachhelm/chat/Thread';
import { Badge } from '../../ui/Badge';
import { Icon, iconStroke } from '../../ui/Icon';
import type { ChAskSheetChat } from '../AskSheet';
import { useOnline } from '../../lib/use-online';
import { saveLanding } from './landing';
import { useQcCtx } from './qc-context';
import { useQcSeam } from './qc-seam';
import { CONFIRM_FRESH_MS, PILL_REST_MS, RESTORE_GRACE_MS, SECOND_MS } from './qc-timing';
import { qcContext, qcScreen, quickStartMark, quickStarts, type QuickStart, type QuickStartMark } from './starts';
import { useDictation } from './useDictation';
import { phaseIsNow, useLandingDriver, type TaskPhase } from './use-landing-driver';
// The turn, the card and the island are styled beside Ask's own rules; the panel can open before Ask has ever been visited.
import '../../styles/coachhelm-ask-v2.css';
import '../../styles/coachhelm-ask.css';
import '../../styles/coachhelm-ask-a.css';
import '../../styles/answer-look.css';
import { useGolfUserOptional } from '@/contexts/golf-user-context';
import { getGreeting, timeOfDayForHour } from '@/lib/utils/time-of-day';
import { rememberQcTeam } from './qc-team';
import { Textarea } from '../../ui/Input';

const ease = `cubic-bezier(${CH_EASE.join(',')})`;
// Drawn on lucide's 24 grid; the stroke is `iconStroke(size)` in rendered px, as `Icon` draws (#2906).
const Ico = ({ d, size = 24 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={(iconStroke(size) * 24) / size} strokeLinecap="round" strokeLinejoin="round" width={size} height={size} aria-hidden="true">
    <path d={d} />
  </svg>
);

const START_ICON: Readonly<Record<QuickStartMark, LucideIcon>> = { rounds: TrendingDown, putting: CircleDot, strokes: ChartColumn, tasks: ListTodo, message: MessageSquare, event: CalendarPlus, trip: Plane, recruit: UserPlus, qualifier: ListChecks, focus: Target, list: LayoutList };
const StartSeat = ({ start }: { start: QuickStart }) => (
  <span className="qc-start__seat">
    <Icon icon={START_ICON[quickStartMark(start)]} size={16} />
  </span>
);

// RD-006: the sheet never says the app's late-night "Welcome back"; after 10 pm it still says Good evening.
const sheetTimeOfDay = (hour: number) => {
  const t = timeOfDayForHour(hour);
  return t === 'lateNight' ? 'evening' : t;
};

export interface QuickChatThreadProps {
  chat: ChAskSheetChat;
  conversationId: string | null;
  initialMessages?: ChatUIMessage[];
  /** Today's thread came back from the server: it is drawn at rest under the "Earlier today" rule. */
  restored: boolean;
  open: boolean;
  onClose: () => void;
  leaveTo: (href: string) => void;
  looking: { label: string; playerId: string | null; playerName: string | null };
  pathname: string;
  planOn: boolean;
  phone: boolean;
  mode: ChMotionMode;
  text: string;
  setText: (next: string | ((was: string) => string)) => void;
  field: RefObject<HTMLTextAreaElement | null>;
  /** Whether the sheet is on its fresh start (a greeting and the starts), so the frame can be as tall as that on a desk. */
  onFresh?: (fresh: boolean) => void;
}

/**
 * The conversation inside the quick chat's frame (QUICK-CHAT.md, Moments 1, 2, 8 and 9): the chat hook, the empty start
 * for this screen, the context chip and the composer are this lane's; the thread itself (question, turn, reads, prose,
 * the task card and its receipt, the turn notice, the Latest key, Rule P) is the Ask lane's `AskThread` at compact
 * density, and the activity island is its `ActivityIsland`, both used whole and never restyled here.
 */
export function QuickChatThread({ chat: useChatImpl, conversationId, initialMessages, restored, open, onClose, leaveTo, looking, pathname, planOn, phone, mode, text, setText, field, onFresh }: QuickChatThreadProps) {
  const reduced = mode !== 'full';
  const seam = useQcSeam();
  const online = useOnline() && !seam?.offline;
  const { setRun, setFlag, setSession } = useQcCtx();

  // The context chip: what the chat was opened on, and so what goes with the question.
  const context = useMemo(() => qcContext(pathname, looking), [pathname, looking.label, looking.playerId, looking.playerName]); // eslint-disable-line react-hooks/exhaustive-deps -- `looking` is a new object each render
  const [dropped, setDropped] = useState<ReadonlySet<string>>(() => new Set());
  const chip = context && !dropped.has(context.key) ? context : null;
  /** The chip's row keeps its height after a removal until the next send, so nothing under the finger moves (MO-1-7). */
  const [chipHeld, setChipHeld] = useState(false);
  const chipEl = useRef<HTMLSpanElement>(null);

  const chat = useChatImpl({ surface: 'quick_chat', conversationId, initialMessages, initialContext: chip?.playerId ? [{ kind: 'player', id: chip.playerId, label: chip.playerName ?? 'This player' }] : undefined });
  // A chat that cannot confirm several together offers no bar (the thread reads the absence).
  const approveAll = chat.approveAll;
  const turns = useMemo(() => buildTurns(chat.messages, { busy: chat.busy }), [chat.messages, chat.busy]);
  const pending = pendingApproval(chat.messages);
  // A fresh object each render: effects key on its id, or setting the key's state re-renders into a loop.
  const pendingId = pending?.approvalId ?? null;
  // As in Ask: a thread that ends on a question nobody is answering says so, with Try again.
  const notice = chat.error ? describeChatError(chat.error) : chat.busy ? null : answerNeverCame(chat.messages) ? CHAT_ERROR_DID_NOT_FINISH : failedEarlier(failedTurnNote(chat.messages));
  const mic = useDictation((words) => setText((t) => (t.trim() ? `${t.trimEnd()} ${words}` : words)));
  /** Words from the + menu, or from a chart's "Ask about this" (`ch-ask-fill`, as Ask's own box takes them): added, never sent. */
  const addWords = useCallback((words: string) => {
    setText((t) => (t.trim() ? `${t.trimEnd()} ${words}` : words));
    field.current?.focus();
  }, [setText, field]);
  useEffect(() => {
    if (!open) return;
    const fill = (e: Event) => addWords((e as CustomEvent<string>).detail);
    window.addEventListener('ch-ask-fill', fill);
    return () => window.removeEventListener('ch-ask-fill', fill);
  }, [open, addWords]);
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const [evidence, setEvidence] = useState<EvidenceFocus | null>(null);
  /** A row landing in the page behind, said once: "Added to Tasks: Putting ladder for Eli." */
  const [landedLine, setLandedLine] = useState('');

  useEffect(() => {
    setSession(chat);
    return () => setSession(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the hook's result changes when the run does
  }, [chat.messages, chat.busy, chat.conversationId, chat.phase, chat.error]);

  // The team this thread began on, so it is only ever picked up again for that team (coach audit, 13 Nov 2026).
  const golfUser = useGolfUserOptional();
  const teamId = golfUser?.teamId ?? null;
  useEffect(() => {
    if (chat.conversationId && teamId && !restored) rememberQcTeam(chat.conversationId, teamId);
  }, [chat.conversationId, teamId, restored]);

  // Nothing is sent that the chip does not show: the hook's player context follows the chip.
  const chipPlayer = chip?.playerId ?? null;
  useEffect(() => {
    for (const c of chat.context) if (c.kind === 'player' && c.id !== chipPlayer) chat.removeContext(c.id);
    if (chipPlayer && !chat.context.some((c) => c.id === chipPlayer)) chat.addContext({ kind: 'player', id: chipPlayer, label: chip?.playerName ?? 'This player' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the chip, not on the hook's array
  }, [chipPlayer]);

  // `ST-9.qc.newday`: the first open of a new day starts fresh; yesterday's thread is in Ask. Never while a turn runs.
  const day = useRef(isoDay(new Date()));
  useEffect(() => {
    if (!open || chat.busy) return;
    const today = isoDay(new Date());
    if (today !== day.current && chat.messages.length) chat.newConversation();
    day.current = today;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- checked on open
  }, [open]);

  // `ST-9.qc.today`: opened on a thread that was already there, a quiet rule says what the coach is looking at. It goes
  // with the first question of this sitting: from then the page on screen is now.
  const [earlierUntil, setEarlierUntil] = useState<number | null>(() => (restored || seam?.today ? turns.length : null));
  const wasOpen = useRef(open);
  useLayoutEffect(() => {
    if (open && !wasOpen.current) setEarlierUntil(turns.length ? turns.length : null);
    wasOpen.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on the toggle
  }, [open]);
  const earlier = earlierUntil !== null && turns.length === earlierUntil;

  // Moment 8: the page behind as the proof.
  const confirmAt = useRef(0);
  const fieldFocusAt = useRef(0);
  const state = useRef({ text, busy: chat.busy });
  state.current = { text, busy: chat.busy };
  const land = useLandingDriver({
    pathname,
    open,
    mode,
    // The chat stays when the coach is already on to the next thing: words in the field, the field taken up since Confirm, a turn running.
    canRecede: () => !state.current.text.trim() && fieldFocusAt.current <= confirmAt.current && !state.current.busy,
    recede: onClose,
    announce: setLandedLine,
  });
  /** What the card in this sitting last said. A stored receipt is not an event: reopening a finished thread lands nothing and says nothing. */
  const [card, setCard] = useState<{ phase: TaskPhase; until: string | null; unclear: boolean } | null>(null);
  const seenPhase = useRef(new Map<string, TaskPhase>());
  const views = useRef<AskProposalView[]>([]);
  views.current = turns.flatMap((t) => (t.role === 'assistant' ? t.blocks.flatMap((b) => (b.kind === 'proposal' ? [b.view] : [])) : []));
  const onCardPhase = (key: string, phase: TaskPhase | null, receipt: ActionReceipt | null) => {
    const before = seenPhase.current.get(key);
    if (phase) seenPhase.current.set(key, phase);
    else seenPhase.current.delete(key);
    const until = receipt?.status === 'held' ? (receipt.held_until ?? null) : null;
    const confirmedNow = confirmAt.current > 0 && performance.now() - confirmAt.current < CONFIRM_FRESH_MS;
    // A stored card reports once when it is drawn: that is not an event (a reloaded Undo lands nothing and says nothing).
    if (!phaseIsNow(before, phase, { heldUntil: until, confirmedNow })) return;
    // Given back to the coach: the key says "Needs your OK" from the card itself, and the card that stopped the batch keeps its word.
    if (phase) setCard({ phase, until, unclear: isUnclear(receipt) });
    const view = views.current.find((v) => v.key === key);
    if (!view) return;
    const made = receipt?.created[0];
    land(key, phase, {
      tool: view.tool,
      lands: view.proposal.lands ?? null,
      label: made?.label ?? view.proposal.summary,
      subject: view.proposal.affects.find((a) => a.kind === 'player')?.id ?? null,
      heldUntil: until,
      id: made?.id ?? null,
    });
  };

  // The pill and the flag follow the run. A task that waits on the coach says so for 1800ms, then the key carries a flag.
  const lastTurn = turns[turns.length - 1];
  const assistant = lastTurn?.role === 'assistant' ? lastTurn : null;
  // What it is doing now, in the step's own words; a calculation that calls reads shows the read it is on ("Working it out" between them).
  const stepLabel = ([...(assistant?.steps ?? [])].reverse().find((s) => s.state === 'active') ?? assistant?.steps[assistant.steps.length - 1])?.label ?? 'Working';
  const lastReceipt = assistant?.blocks.flatMap((b) => (b.kind === 'proposal' ? [b.view.receipt] : b.kind === 'receipt' ? [b.receipt] : [])).find(Boolean) ?? null;
  const storedFailed = lastReceipt?.status === 'failed';
  const storedUnclear = isUnclear(lastReceipt);
  const [clock, tick] = useState(0);
  useEffect(() => {
    const left = card?.phase === 'held' && card.until ? Math.ceil((Date.parse(card.until) - Date.now()) / SECOND_MS) : 0;
    if (pendingId) {
      setRun({ state: 'wait', label: 'Needs your OK' });
      if (open) return;
      const t = setTimeout(() => {
        setRun({ state: 'idle', label: '' });
        setFlag(true);
      }, PILL_REST_MS);
      return () => clearTimeout(t);
    }
    if (chat.busy && card?.phase !== 'held') return setRun({ state: 'work', label: stepLabel });
    // Nobody could check: the key does not say that it failed, because it may not have.
    if (card?.phase === 'failed' || (!card && storedFailed)) return setRun({ state: 'failed', label: (card ? card.unclear : storedUnclear) ? 'Check it went through' : 'Didn’t go through' });
    if (left > 0) {
      // The hold's clock on the pill, from the server's instant: "Saves in 5".
      setRun({ state: 'wait', label: `Saves in ${left}` });
      const t = setTimeout(() => tick((n) => n + 1), SECOND_MS);
      return () => clearTimeout(t);
    }
    if (card?.phase === 'held') return setRun({ state: 'work', label: 'Saving…' });
    // Only a save made in this sitting is said on the key; reopening and closing a finished thread says nothing.
    if (card?.phase === 'saved') {
      setRun({ state: 'done', label: 'Added' });
      const t = setTimeout(() => {
        setRun({ state: 'idle', label: '' });
        setCard(null);
      }, PILL_REST_MS);
      return () => clearTimeout(t);
    }
    setRun({ state: 'idle', label: '' });
    return undefined;
  }, [pendingId, chat.busy, stepLabel, storedFailed, storedUnclear, card, open, setRun, setFlag, clock]);

  /** MO-2-3: the starts step back for the question; the one that was tapped has become it. */
  const [stepping, setStepping] = useState<{ rows: QuickStart[]; from: string | null } | null>(null);
  const send = (t: string, from: string | null = null): boolean => {
    const clean = t.trim();
    // Offline, nothing leaves and the words stay in the field; while a turn runs the key is Stop (SPEC `ST-3`).
    if (!clean || !online || chat.busy) return false;
    if (!turns.length && !reduced) {
      setStepping({ rows: starts, from });
      setTimeout(() => setStepping(null), CH_FADE_MS);
    }
    // Only the field's own words leave with a send: a start or a follow-up sends its own, and half-typed words stay.
    setText((was) => (was.trim() === clean ? '' : was));
    setChipHeld(false);
    haptic('press');
    chat.send(clean);
    return true;
  };
  const stop = () => {
    haptic('press');
    chat.stop();
  };

  const dropChip = () => {
    if (!chip || chat.busy) return;
    haptic('select');
    const done = () => {
      setDropped((s) => new Set(s).add(chip.key));
      setChipHeld(true);
    };
    const el = chipEl.current;
    if (!el?.animate || mode === 'off') return done();
    const out = el.animate(reduced ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.9)' }], { duration: CH_FADE_MS, easing: ease, fill: 'forwards' });
    out.onfinish = done;
  };

  /**
   * A link out of the panel (a receipt's Open, a link in an answer): the destination takes the panel's history entry and
   * arrives by the app's own push, not a page load, so a row the chat just made is still known when the page draws it
   * (MO-8-5). When the thing lives on the page behind, nothing navigates: the panel steps away and the page is the answer.
   */
  const openLink = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = (e.target as Element).closest?.('a[href]');
    const href = a?.getAttribute('href');
    if (!a || !href || !href.startsWith('/') || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || a.getAttribute('target') === '_blank') return;
    e.preventDefault();
    const view = views.current.find((v) => v.receipt?.created.some((c) => c.href && (askLinkHref(c.href) ?? c.href) === href));
    const made = view?.receipt?.created.find((c) => c.href);
    if (view) saveLanding({ key: view.key, tool: view.tool, lands: view.proposal.lands ?? null, label: made?.label ?? view.proposal.summary, id: made?.id ?? null, subject: view.proposal.affects.find((x) => x.kind === 'player')?.id ?? null });
    if ((href.split(/[?#]/)[0] ?? '').replace(/\/$/, '') === pathname.replace(/\/$/, '')) onClose();
    else leaveTo(href);
  };

  const fresh = turns.length === 0;
  const canSend = !!text.trim() && online;
  // With the chip dropped the screen is still the screen: its starts stay, without the player's name.
  const starts = quickStarts(chip ?? (context ? { ...context, screen: qcScreen(pathname), playerName: null, playerId: null } : null), pathname, { count: phone ? 3 : 4, planOn: planOn || !!seam?.planOn });
  // MQ-2-2: today's thread, when it was read after the panel opened, fades in on the quick beat instead of cutting in.
  const openedAt = useRef(0);
  useLayoutEffect(() => {
    if (open) openedAt.current = performance.now();
  }, [open]);
  const late = open && performance.now() - openedAt.current > RESTORE_GRACE_MS;

  useLayoutEffect(() => onFresh?.(fresh), [fresh, onFresh]);

  // RD-006 I-10: the field takes the height its words need (to five lines) on the keyboard's beat, whoever changed them: typing,
  // dictation, a start, or the send that empties it.
  useLayoutEffect(() => {
    if (field.current) growField(field.current, reduced);
  }, [text, reduced, field]);

  // RD-006 C-5: a fresh sheet opens on a greeting (the app's one, time-of-day.ts) and the coach's first name. With no name it drops the name.
  const [hour, setHour] = useState<number | null>(seam?.hour ?? null);
  useLayoutEffect(() => {
    if (open && seam?.hour === undefined) setHour(new Date().getHours());
  }, [open, seam?.hour]);
  const first = (seam?.firstName ?? golfUser?.name ?? '').trim().split(/\s+/)[0] ?? '';
  const hello = hour === null ? null : getGreeting(sheetTimeOfDay(hour)) + (first ? `, ${first}.` : '.');

  return (
    <>
      {/* A link's own click is caught on its way down (openLink); the link stays the control. */}
      <div className="qc__body" ref={setBody} onClickCapture={openLink}>
        <p className="ch-sr-only" role="status">
          {mic.failed ?? landedLine}
        </p>
        <div className="qc__inner" data-late={restored && late ? '' : undefined}>
          {fresh ? (
            // RD-006 I-2: the starts are there in the first frame, also while today's thread is still being read. If that thread
            // arrives it replaces them (the thread is keyed by it) and fades in on the quick beat (`data-late` on the inner column).
            <>
            {hello && (
              <h2 className="qc-hi">
                <span className="qc-hi__a">{hello}</span> <span className="qc-hi__q">What should we look at?</span>
              </h2>
            )}
            <ul className={'qc-starts' + (phone ? '' : ' is-grid')} aria-label="Starts for this screen">
              {starts.map((s) => (
                <li key={s.id}>
                  <button data-ctl="CTL-P001-049"
                    type="button"
                    className="qc-start"
                    data-ch-press=""
                    onClick={(e) => {
                      // MO-2-4: the question rises out of the words that were tapped.
                      noteSendSource(e.currentTarget.querySelector('[data-ch-ask-source]'));
                      send(s.ask, s.id);
                    }}
                  >
                    <StartSeat start={s} />
                    <span className="qc-start__q" data-ch-ask-source="">
                      {s.ask}
                    </span>
                    <span className="qc-start__d">{s.does}</span>
                    <Icon icon={ArrowUpRight} size={16} className="qc-start__go" />
                  </button>
                </li>
              ))}
            </ul>
            </>
          ) : (
            <>
              {stepping && (
                <ul className="qc-starts is-leaving" aria-hidden="true">
                  {stepping.rows.map((s) => (
                    <li key={s.id} data-from={s.id === stepping.from ? '' : undefined}>
                      <span className="qc-start">
                        <StartSeat start={s} />
                        <span className="qc-start__q">{s.ask}</span>
                        <span className="qc-start__d">{s.does}</span>
                        <Icon icon={ArrowUpRight} size={16} className="qc-start__go" />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {earlier && (
                <p className="qc-rule">
                  <span>Earlier today</span>
                </p>
              )}
              <AskThread
                density="compact"
                // The panel, not its body: the Latest key stands above the message box, and the body has no place of its own to stand in.
                jumpHost={body?.closest<HTMLElement>('.qc')}
                messages={chat.messages}
                busy={chat.busy}
                rejoining={chat.phase === 'rejoining'}
                error={notice}
                offline={!online}
                // The panel is a phone-wide column on a desk too: the thread takes its phone page edge, not a desk's centred measure.
                phone
                players={[]}
                onApprove={(id) => {
                  confirmAt.current = performance.now();
                  chat.approve(id);
                }}
                onDeny={chat.deny}
                // The same card as Ask: its fields are edited on it, and several are confirmed together under one Undo.
                onEditCard={chat.revise}
                onApproveAll={
                  approveAll &&
                  ((ids) => {
                    confirmAt.current = performance.now();
                    approveAll(ids);
                  })
                }
                onSend={(t) => send(t)}
                onStop={stop}
                onRetry={chat.retry}
                onNewChat={chat.newConversation}
                evidenceFocus={evidence}
                onOpenEvidence={setEvidence}
                onCardPhase={onCardPhase}
              />
            </>
          )}
        </div>
      </div>
      <div className="qc__foot">
        <div className="qc__comp">
          {!online && <p className="qc-offline">You’re offline. Your words stay here until you’re back.</p>}
          {(chip || chipHeld) && (
            <div className="qc-ctx">
              {chip && (
                <span ref={chipEl} className="qc-chip" role="group" aria-label={`Asking about ${chip.label.replace(/\s·\s/g, ', ')}`}>
                  <Badge tone="neutral">
                    <Icon icon={MapPin} size={13} className="qc-chip__pin" />
                    {chip.playerName && chip.label.endsWith(chip.playerName) && chip.label.length > chip.playerName.length ? (
                      // A long trail gives way in its screen part; the name is never cut.
                      <>
                        <span className="qc-chip__l">{chip.label.slice(0, -chip.playerName.length).replace(/\s·\s$/, '')}</span>
                        <span className="qc-chip__n">· {chip.playerName}</span>
                      </>
                    ) : (
                      <span className="qc-chip__l">{chip.label}</span>
                    )}
                    <button data-ctl="CTL-P001-050" type="button" className="qc-chip__x" aria-label="Remove" data-ch-press="" disabled={chat.busy} onClick={dropChip}>
                      <Icon icon={X} size={13} />
                    </button>
                  </Badge>
                </span>
              )}
            </div>
          )}
          {mic.failed && (
            <p className="qc-offline">{mic.failed}</p>
          )}
          <div className="cmp">
            <AskPlusMenu
              onSeed={addWords}
              trigger={(t) => (
                <button data-ctl="CTL-P001-051" {...t} type="button" className="cmp__plus" aria-label="Add to your question" data-ch-press="">
                  <Ico d="M12 5v14M5 12h14" size={18} />
                </button>
              )}
            />
            <Textarea
              kind="message"
              ref={field}
              className="cmp__t"
              aria-label="Ask CoachHelm"
              placeholder={fresh ? 'Ask about your team' : 'Ask a follow-up'}
              rows={1}
              value={text}
              data-ch-ask-source=""
              onFocus={() => {
                fieldFocusAt.current = performance.now();
              }}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // A phone's blue send key sends, as Messages' does.
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  noteSendSource(e.currentTarget);
                  send(text);
                } else if (e.key === 'Backspace' && !text && chip) {
                  // An empty field's Backspace takes the chip, as a token field does.
                  e.preventDefault();
                  dropChip();
                }
              }}
            />
            {mic.available && (
              <button data-ctl="CTL-P001-052" type="button" className={'cmp__mic' + (mic.on ? ' is-on' : '')} aria-label={mic.on ? 'Stop dictating' : 'Dictate'} aria-pressed={mic.on} data-ch-press="" onClick={mic.toggle}>
                <Ico d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" size={18} />
              </button>
            )}
            {chat.busy ? (
              <button data-ctl="CTL-P001-053" className="cmp__send stop" type="button" aria-label="Stop" data-ch-press="" onClick={stop}>
                <span className="sq" />
              </button>
            ) : (
              <button data-ctl="CTL-P001-054"
                className={'cmp__send' + (canSend ? '' : ' off')}
                type="button"
                aria-label="Send"
                aria-disabled={!canSend}
                data-ch-press=""
                onClick={() => {
                  noteSendSource(field.current);
                  send(text);
                }}
              >
                <Ico d="M12 19V5M6 11l6-6 6 6" size={17} />
              </button>
            )}
          </div>
        </div>
      </div>
      {/* A figure's source, over the panel: the app's sheet on the phone and on a desk (the panel has no room beside its thread). */}
      {evidence && <AskEvidencePanel open focus={evidence} messages={chat.messages} phone onClose={() => setEvidence(null)} />}
      {seam?.keyboard ? <div className="qc-kbd-stand-in" aria-hidden="true" style={{ height: seam.keyboard }} /> : null}
    </>
  );
}
