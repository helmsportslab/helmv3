'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useReducer, useRef, useState } from 'react';
import { stepsReceipt, type AskStep } from '../../../../data/coachhelm-chat-thread';
import { Icon } from '../../../../ui/Icon';
import { nextReadChange, nextWaitingChange, readRowState, rejoiningWords, TURN_TIMING, waitingWords, type ReadRowState } from '../turn-timing';

export interface WorkRow {
  step: AskStep;
  /** `stopped`: the turn ended (Stop, a lost connection) while this read was still running. It never earned its check. */
  state: Exclude<ReadRowState, 'hidden'> | 'stopped';
  /** It was on screen as a running row before it finished: its check draws. One that arrives finished is drawn still. */
  watched: boolean;
}

export interface WorkModel {
  /** The assistant's first row may show (150 ms after the question; at once for a turn that is not being waited on). */
  present: boolean;
  rows: WorkRow[];
  /** The list hangs open under the name: before the first word, or because the coach opened it. */
  listOpen: boolean;
  /** Its rows are fading before it folds. */
  folding: boolean;
  /** What the work line says after the name, and whether it is a control. */
  line: { kind: 'none' } | { kind: 'words'; text: string } | { kind: 'running'; text: string } | { kind: 'summary'; text: string };
  /** The answer may paint (the fold, if there is one, has finished). */
  textReady: boolean;
  toggle: () => void;
  open: boolean;
}

/**
 * The work of one assistant turn as the coach is shown it (SPEC Moment 4): which read rows are on screen and in what state,
 * whether the list hangs open, what the work line says, and when the answer may start. Every rule here is a rule about time:
 * a row is held back 300 ms, a running row lives 400 ms, the words wait 1.2 s, and the list folds before the first word.
 *
 * `live`: this browser is watching the turn run. `sentAt`: when its question was sent (performance.now), for a live turn.
 * `started`: the server has opened the turn. `hasText`: the answer has begun. `waitingForCoach`: a card waits.
 */
export function useWork({ steps, live, sentAt, started, hasText, waitingForCoach, seconds, island = null }: { steps: AskStep[]; live: boolean; sentAt: number | null; started: boolean; hasText: boolean; waitingForCoach: boolean; seconds: number | null; /** The activity island is where this thread's work is shown: the list never hangs under the name, and while the island speaks for this turn the line is silent. */ island?: { showing: boolean } | null }): WorkModel {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  // When this browser first saw each read, and when it saw it finish. A turn that was not watched has neither: its rows are settled.
  const seen = useRef(new Map<string, { at: number; done: number | null; cut?: boolean }>());
  const watching = useRef(live);
  if (live) watching.current = true;
  const now = typeof performance === 'undefined' ? 0 : performance.now();
  for (const s of steps) {
    const finished = s.state === 'done' || s.state === 'failed';
    const known = seen.current.get(s.id);
    if (!known) seen.current.set(s.id, watching.current ? { at: now, done: finished ? now : null } : { at: -Infinity, done: -Infinity });
    else if (finished && known.done === null) known.done = now;
    // The turn ended with a row the server never closed (Stop, a lost connection): it is not running any more.
    else if (!live && known.done === null) {
      known.done = now;
      known.cut = true;
    }
  }

  const shown: WorkRow[] = [];
  let next: number | null = null;
  const sooner = (at: number | null) => {
    if (at !== null && (next === null || at < next)) next = at;
  };
  for (const s of steps) {
    const k = seen.current.get(s.id)!;
    const timed = readRowState(now, k.at, k.done, s.state === 'failed');
    const state = k.cut && timed !== 'hidden' ? 'stopped' : timed;
    sooner(nextReadChange(now, k.at, k.done));
    if (state !== 'hidden') shown.push({ step: s, state, watched: k.done !== null && k.done > k.at + TURN_TIMING.readHold });
  }

  // The list is the work line's open form: it opens by itself only while nothing is under it (no answer text yet).
  const [open, setOpen] = useState(false);
  const autoOpen = !island && live && !hasText && shown.length > 0;
  const wasAuto = useRef(false);
  const [folding, setFolding] = useState(false);
  const foldDone = useRef(false);
  if (autoOpen) wasAuto.current = true;
  useEffect(() => {
    if (!wasAuto.current || autoOpen || foldDone.current) return;
    // The first word arrived (or the turn ended) under an open list: its rows fade, then it folds into the line.
    foldDone.current = true;
    setFolding(true);
    const t = setTimeout(() => setFolding(false), TURN_TIMING.fold);
    return () => clearTimeout(t);
  }, [autoOpen]);
  const foldPending = wasAuto.current && !autoOpen && !foldDone.current;

  const elapsed = sentAt === null ? Infinity : now - sentAt;
  if (live && sentAt !== null) sooner(((): number | null => {
    const at = nextWaitingChange(elapsed);
    return at === null ? null : sentAt + at;
  })());
  useEffect(() => {
    if (next === null) return;
    const t = setTimeout(tick, Math.max(0, next - performance.now()) + 4);
    return () => clearTimeout(t);
  });

  const running = shown.filter((r) => r.state === 'running');
  let line: WorkModel['line'] = { kind: 'none' };
  if (live && !autoOpen && running.length > 0) line = { kind: 'running', text: running[running.length - 1]!.step.label };
  else if (live && shown.length === 0 && !hasText) {
    const words = waitingWords(elapsed, started);
    if (words) line = { kind: 'words', text: words };
  } else if (!live && waitingForCoach) line = { kind: 'words', text: 'Waiting for you' };
  if (line.kind === 'none' && !autoOpen && shown.length > 0) line = { kind: 'summary', text: stepsReceipt(steps, seconds) };
  // The island is saying it: one place speaks at a time. When the island leaves, the summary is here, and it is the way back.
  if (island?.showing) line = { kind: 'none' };

  return {
    present: !live || sentAt === null || elapsed >= TURN_TIMING.present || started,
    rows: shown,
    listOpen: autoOpen || folding || foldPending || (open && shown.length > 0),
    folding: folding || foldPending,
    line,
    textReady: !(folding || foldPending),
    open,
    toggle: () => setOpen((v) => !v),
  };
}

/**
 * What a live turn says while its answer is being fetched again (`rejoiningWords`); null while it is heard. The wait is counted from
 * the moment that began, and afresh when the connection goes or comes back: only then can anybody look. Words that are up stay up
 * through that and change to what is true now, with no gap between the two.
 */
export function useRejoinWords(on: boolean, { begun, offline }: { begun: boolean; offline: boolean }): string | null {
  const [waited, setWaited] = useState({ ms: 0, offline });
  useEffect(() => {
    if (!on) return;
    const at = [TURN_TIMING.readHold, TURN_TIMING.stuck].map((ms) => setTimeout(() => setWaited({ ms, offline }), ms));
    return () => at.forEach(clearTimeout);
  }, [on, offline]);
  useEffect(() => (on ? () => setWaited((w) => ({ ...w, ms: 0 })) : undefined), [on]);
  const ms = waited.offline === offline ? waited.ms : Math.min(waited.ms, TURN_TIMING.readHold);
  return on ? rejoiningWords(ms, { begun, offline }) : null;
}

/** The live dot: the one sign that something is still happening (a running read, pending words, more below). */
export function LiveDot({ className }: { className?: string }) {
  return <i className={'ch-ak-live' + (className ? ` ${className}` : '')} aria-hidden="true" />;
}

/**
 * The work line (quick chat): the one line above an answer that says what the turn is doing. The only place status is said
 * there, so status never adds or removes a row. Once the work is over it is the key that opens the island in the header.
 * Ask draws no work line: its island sits in the flow (`island/TurnIsland`).
 */
export function WorkLine({ work, listId, handle }: { work: WorkModel; listId: string; /** The summary opens the activity island instead of a list under the name. */ handle?: { open: boolean; onOpen: () => void } }) {
  const { line } = work;
  // The words are announced when they change, politely; rows are not individually live.
  const say = line.kind === 'none' ? '' : line.text;
  if (line.kind === 'summary')
    return (
      <button data-ctl="CTL-P013-112" type="button" className="ch-ak-wl is-sum" aria-expanded={handle ? handle.open : work.open} aria-controls={handle ? undefined : listId} onClick={handle ? handle.onOpen : work.toggle} data-ch-press="" data-ch-isl-handle={handle ? '' : undefined}>
        <span className="t ch-num">{line.text}</span>
        <Icon icon={ChevronDown} size={15} className="chev" />
      </button>
    );
  return (
    <span className={'ch-ak-wl' + (line.kind === 'running' ? ' is-run' : '')} role="status" aria-live="polite">
      {line.kind === 'running' && <LiveDot />}
      {say && (
        // Keyed by its words, so a change is a new line fading in, not letters swapping in place.
        <span key={say} className={'t' + (line.kind === 'running' ? ' shim' : '')}>
          {say}
        </span>
      )}
    </span>
  );
}

export function useWorkListId(): string {
  return useId();
}
