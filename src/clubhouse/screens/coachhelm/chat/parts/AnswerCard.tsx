'use client';

import { PlanCard } from '../../plan/PlanCard';
import { PlanIntake } from '../../plan/PlanIntake';
import { BriefCard } from './BriefCard';
import { HandoffCard } from './HandoffCard';
import { NoteChip } from '../cards/NoteChip';
import { BadgeCheck, Copy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { stepsReceipt, type AskAssistantTurn, type AskBlock } from '../../../../data/coachhelm-chat-thread';
import { Icon } from '../../../../ui/Icon';
import { chReport } from '../../../../lib/track';
import { useToast } from '../../../../ui/Toast';
import { AskEvidenceView } from '../Evidence';
import { AskProse, afterSentence } from '../Prose';
import { windowOf } from '../ask-scope-window';
import { StatBlock, statShapeOf } from './StatBlock';
import { elapsedWords, islandModel } from '../island/model';
import { TurnIsland } from '../island/TurnIsland';
import { sentencesSince, TURN_TIMING } from '../turn-timing';
import { CoachComposition } from '../visual/CoachComposition';
import { CoachVisualArtifact } from '../visual/CoachVisualArtifact';
import { FollowUps } from './FollowUps';
import { RatingKeys, RatingReasons, useAnswerRating } from './Rating';
import type { AnswerRatingValue, RateAnswer } from '@/lib/coachhelm/v3/chat/feedback';
import { ReadChip } from './ReadChip';
import { Sources } from './Sources';
import { AnswerFootA } from './AnswerFootA';
import { figuresOf, useSteadyFigures } from './answer-figures';
import { ArtifactCard } from './Artifact';
import type { AskArtifact } from './artifacts';
import { TurnNotice, type TurnEnd } from './TurnNotice';
import { revealMode, useReveal, REVEAL_CEIL_CPS_A } from '../reveal';
import { useAskLook } from '../look';
import { couldNot, pastOf } from '../work-tense';
import { LiveDot, useRejoinWords, useWork, useWorkListId, WorkLine } from './Work';

/** Seconds this browser watched the turn run; null for a reloaded turn (no honest duration). */
function useRan(active: boolean): number | null {
  const start = useRef<number | null>(null);
  const [secs, setSecs] = useState<number | null>(null);
  useEffect(() => {
    if (active) {
      start.current ??= performance.now();
      return;
    }
    if (start.current != null) {
      // A turn that runs again (a Confirm continues it) adds to its time: the line says how long the answer took in all.
      const ran = (performance.now() - start.current) / 1000;
      setSecs((s) => (s ?? 0) + ran);
      start.current = null;
    }
  }, [active]);
  return secs;
}

/** True once a live turn has gone a moment with no new words: the live dot sits after the last one (MO-5-2). */
function usePendingWords(text: string, live: boolean): boolean {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    setPending(false);
    if (!live || !text) return;
    const t = setTimeout(() => setPending(true), TURN_TIMING.pending);
    return () => clearTimeout(t);
  }, [text, live]);
  return pending && live;
}

/** A sentence as it is said: no bullet read out as "dash", and no gap left before a comma where a read marker stood. */
const said = (s: string) => s.replace(/(^|\n)\s*(?:[-*\u2022]|\d+\.)\s+/g, '$1').replace(/\s+([,.;:!?])/g, '$1').trim();

/** What a screen reader is told of a streaming answer: whole sentences as they complete, then the rest when the turn ends. Never a word at a time. */
function useSpoken(text: string, live: boolean): string {
  const [say, setSay] = useState('');
  /** The part of the answer that has been said, or was there when the thread opened. */
  const heard = useRef(live ? '' : text);
  useEffect(() => {
    if (!text) {
      setSay('');
      return;
    }
    // Asked again, the answer starts over in this same place, and its new words are said from the first. One picked up after its line
    // dropped comes back with the words it had, and goes on from where it was.
    if (!text.startsWith(heard.current) && !heard.current.startsWith(text)) heard.current = '';
    const from = heard.current.length;
    if (!live) {
      const rest = text.slice(from).replace(/\*\*|\[[a-z]?\d+\]/gi, '').trim();
      heard.current = text;
      if (rest) setSay(said(rest));
      return;
    }
    const next = sentencesSince(text, from);
    if (!next) return;
    heard.current = text.slice(0, next.upTo);
    setSay(said(next.say));
  }, [text, live]);
  return say;
}

export interface AnswerCardProps {
  turn: AskAssistantTurn;
  /** It arrived in this visit (not one the thread opened with). */
  fresh: boolean;
  showFollowUps: boolean;
  playersByName: Record<string, string>;
  players: Array<{ id: string; name: string }>;
  /** `chip`: the text is the follow-up chip at this position under the answer (measurement only). */
  onSend: (text: string, options?: { chip?: number }) => boolean | void;
  /** Thumbs on this answer: how a rating is saved, and the one it already has. Left out, the answer has none (a preview, quick chat). */
  rating?: { rate: RateAnswer; initial: AnswerRatingValue | null } | null;
  actions: (b: Extract<AskBlock, { kind: 'proposal' | 'receipt' }>) => ReactNode;
  onArtifact?: (a: AskArtifact) => void;
  /** When its question was sent (performance.now), while this browser waits on it. */
  sentAt?: number | null;
  /** The server has opened this turn (a message exists for it). */
  started?: boolean;
  /** This browser is not hearing the answer (its line dropped, or the page was opened part-way) and waits for the server's own copy. */
  rejoining?: boolean;
  /** The turn ended early: the coach's Stop, or a failure. Drawn as the turn's last line. */
  end?: TurnEnd | null;
  offline?: boolean;
  changed?: { changedNothing: boolean; unconfirmedWrite: boolean };
  onRetry?: () => void;
  onNewChat?: () => void;
  /** Opens one read in the evidence sheet or panel; `openRef` is the read that is open now. */
  onOpenRead?: (ref: string, label: string) => void;
  openRef?: string | null;
  /**
   * The work is shown by an island outside the thread (quick chat's header): this turn only keeps the line that opens it.
   * Left out, the turn draws its own island in the flow, under the question (direction A).
   */
  island?: { showing: boolean; open: boolean; onOpen: () => void };
  /** Who the answer is about, in the question's own words: the leaf's running head. */
  subject?: string | null;
}

type BodyBlock = Extract<AskBlock, { kind: 'text' | 'evidence' | 'visual' | 'composition' }>;
type BodyRun = { kind: 'body'; key: string; blocks: BodyBlock[] };
/** A run of the answer's own words and figures, or one card that stands by itself between two runs. */
type Segment = BodyRun | { kind: 'card'; key: string; node: ReactNode };
const isFigure = (b: AskBlock) => b.kind === 'visual' || b.kind === 'composition' || b.kind === 'evidence';
/** A later run is a leaf only when it is figures and nothing else; words after a card stay plain words. */
const figuresOnly = (run: BodyRun) => run.blocks.every(isFigure);

/**
 * One assistant turn (chat v3, SPEC Moments 4, 5 and 10; the look is direction A, "the yardage book").
 *
 * No mark and no name stand beside an answer. Under the question sits the activity island (the steps while it works, one
 * line once it has), then the words. An answer that read the team's data is a leaf: paper under a running head, its figures
 * ruled sections of the same leaf, its sources numbered at the foot. One that read nothing is plain words on the page. A
 * card (a draft, a brief, a handoff) never sits inside a leaf: it stands alone between two runs of the answer.
 * Nothing in it moves once drawn.
 */
const NO_RATE: RateAnswer = async () => 'failed';

export function AnswerCard({ turn, fresh, showFollowUps, playersByName, players, onSend, rating = null, actions, onArtifact, sentAt = null, started = true, rejoining = false, end = null, offline = false, changed = { changedNothing: false, unconfirmedWrite: false }, onRetry, onNewChat, onOpenRead, openRef = null, island, subject = null }: AnswerCardProps) {
  const flow = !island;
  const live = turn.active;
  const lookA = useAskLook() === 'a';
  // How long it worked: the server's figure, which is what the same turn says when the thread is opened again; this browser's own
  // count for a turn it watched that never got one (stopped, or the connection lost); else unknown.
  const ran = useRan(live);
  const seconds = turn.durationMs != null ? turn.durationMs / 1000 : ran;
  const artifacts = turn.artifacts ?? [];
  const toast = useToast();
  // A stored visual block that could not be drawn is reported once per answer, never hidden in silence (preview, 12 Nov).
  const faults = (turn.visualFaults ?? []).join(' | ');
  useEffect(() => {
    if (faults && !live) chReport(new Error(`Ask visual not fully drawn: ${faults}`), { surface: 'coachhelm-ask', action: 'visual-parse', severity: 'medium', extra: { messageId: turn.id } });
  }, [faults, live, turn.id]);
  const reads = useMemo(() => turn.reads ?? [], [turn.reads]);
  const known = useMemo(() => new Set(reads.map((r) => r.ref)), [reads]);
  const chip = useMemo(
    () => ({
      known,
      draw: (ref: string) => {
        const at = reads.findIndex((r) => r.ref === ref);
        const read = reads[at];
        return read ? <ReadChip read={read} n={at + 1} onOpen={onOpenRead ? () => onOpenRead(read.ref, read.name) : undefined} selected={openRef === read.ref} /> : null;
      },
    }),
    [known, reads, onOpenRead, openRef],
  );
  const hasBoard = turn.blocks.some((b) => b.kind === 'handoff' && b.handoff.kind === 'board');
  const charts = turn.blocks.filter((b) => b.kind === 'visual' || b.kind === 'composition');
  const boardTiles =
    hasBoard && charts.length > 0
      ? charts.map((b) => (
          <div key={b.key} className="bt">
            {b.kind === 'visual' ? <CoachVisualArtifact artifact={b.artifact} /> : b.kind === 'composition' ? <CoachComposition composition={b.composition} live={false} /> : null}
          </div>
        ))
      : undefined;
  const waiting = turn.blocks.some((b) => b.kind === 'proposal' && (b.view.status === 'live' || b.view.status === 'preparing'));
  // The answer has begun once there is something under the name that is not a card and not a held-back read: from then the read list is folded.
  // In option A a visual is a figure, not words: one that lands first waits for them, and the work goes on saying what is happening.
  const hasBody = turn.blocks.some((b) => b.kind !== 'proposal' && b.kind !== 'receipt' && !(b.kind === 'evidence' && b.ref) && !(lookA && (b.kind === 'visual' || b.kind === 'composition'))) || !!turn.note;
  // In the flow the island speaks for the turn, so the work line and the read list are never drawn; the hook still times the turn's arrival.
  const work = useWork({ steps: turn.steps, live, sentAt, started, hasText: hasBody, waitingForCoach: waiting && !live, seconds, island: island ? { showing: island.showing } : flow ? { showing: false } : null });
  // The island in the flow: open by itself only while nothing is under it; the coach's own tap outranks that.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const ended = !!end || !!turn.stopped;
  const model = useMemo(() => (flow ? islandModel(turn, { live, hasText: hasBody, waitingForCoach: false, seconds, ended, ordered: true }) : null), [flow, turn, live, hasBody, seconds, ended]);
  const islandOpen = chosen ?? (live && !hasBody && turn.steps.length > 0);
  const oneStep = turn.steps.length === 1 ? turn.steps[0] : null;
  // One step is named by what it did, or what it could not do; "Worked through 1 step" says nothing the coach can use.
  const summary = oneStep && (lookA || !turn.work) && !/^Read /.test(turn.work ?? '') ? (oneStep.state === 'failed' ? couldNot(oneStep.label) : pastOf(oneStep.done ?? oneStep.label)) : (turn.work ?? 'Done');
  // "3 steps · 4s" beside it; a summary that already counts its steps keeps only the time.
  const meta = /\bsteps?\b/.test(summary) ? (seconds === null ? '' : elapsedWords(seconds)) : stepsReceipt(turn.steps, seconds);
  // A live turn with no step yet is one line, and it leaves as the first words take its place (nothing is under it to move).
  const showIsland = !!model && (model.steps.length > 0 || (live && !hasBody));
  // Before the first step the line says only what is known, and nothing at all for the first 1.2 s (the ring turns): the hook's own clock.
  const waitWords = !rejoining && work.line.kind === 'words' ? work.line.text : null;
  // One line says the answer is being fetched again: the work's own while there are no words yet, else one after the last of them.
  const rejoin = useRejoinWords(live && rejoining, { begun: hasBody, offline });
  const catching = hasBody || !flow ? rejoin : null;
  const listId = useWorkListId();
  const pending = usePendingWords(turn.answerText, live);
  const spoken = useSpoken(turn.answerText, live);
  const lastBlock = [...turn.blocks].reverse().find((b) => b.kind === 'text');
  const lastText = lastBlock?.key;
  // The block being written is released by the frame clock when the surface chose the smoothed reveal; every other block, and
  // every block once the turn is not live, is whole. A turn that ended early does not run its last lines out: it stops where it is, in
  // one frame, with the notice under everything that had arrived.
  const revealed = useReveal(lastBlock?.kind === 'text' ? lastBlock.text : '', live && revealMode() === 'smooth', lastText ?? null, lookA ? REVEAL_CEIL_CPS_A : null, lookA && !ended);
  // The stream is over and its last lines are still running out: the foot waits for them, so nothing under the words is pushed.
  const writing = live || (lastBlock?.kind === 'text' && revealed.length < lastBlock.text.length);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(turn.answerText);
      toast({ title: 'Copied' });
    } catch (err) {
      chReport(err, { surface: 'coachhelm.ask.answer', action: 'copy', severity: 'low', extra: { messageId: turn.id } });
      toast({ title: 'Couldn’t copy that' });
    }
  };
  // The turn has settled when it is neither live nor ended early: its foot and follow-ups arrive (MO-5-7). Only a turn this visit watched arrives; a restored one is still.
  const settled = !writing && !end;
  // One the person stopped keeps its foot as well: what had arrived is theirs to open and copy.
  const footed = settled || (!writing && !!turn.stopped);
  const watched = useRef(live);
  if (live) watched.current = true;
  // The answer in runs: its words and figures, broken where a card stands. A read the engine named joins the last run once the
  // turn has finished (while the answer is being written the set can still change, and a figure that came or went above the
  // text would move the words being read).
  const segments: Segment[] = [];
  const push = (b: BodyBlock) => {
    const last = segments[segments.length - 1];
    if (last?.kind === 'body') last.blocks.push(b);
    else segments.push({ kind: 'body', key: b.key, blocks: [b] });
  };
  // Option A: the words come first, together, and the figures they rest on sit under them in one place of their own, so the
  // verdict and what to do about it are never a screen of charts apart. They arrive once, after the last word (MOTION
  // "Block"), so nothing already on the page is pushed; ones that were there stay when a Confirm runs the turn on. The other
  // reads wait one tap away in the answer's sources.
  const drew = useRef<{ arriving: boolean } | null>(null);
  const figures = lookA ? figuresOf(turn, { writing: writing && !drew.current, onBoard: !!boardTiles }) : [];
  if (figures.length > 0) drew.current ??= { arriving: watched.current && !ended };
  const placed = new Set(figures.map((b) => b.key));
  if (work.textReady)
    for (const b of turn.blocks) {
      if (placed.has(b.key)) continue;
      // Option A's visuals are its figures: one still waiting for the last word is not drawn among the words either.
      if (lookA && (b.kind === 'visual' || b.kind === 'composition')) continue;
      // A board holds the turn's charts: they're drawn once, on it, and what's on it is what the player gets.
      if (boardTiles && (b.kind === 'visual' || b.kind === 'composition')) continue;
      // A plan and its intake sit on the thread, beside this answer (PP-2).
      if (b.kind === 'plan' || (b.kind === 'brief' && b.brief.intake)) continue;
      if (b.kind === 'text' || b.kind === 'visual' || b.kind === 'composition') push(b);
      else if (b.kind === 'evidence') {
        // An older stored read, with no ref, stays where it was; a named one is drawn once the turn has finished (below).
        if (!b.ref) push(b);
      } else {
        const node =
          b.kind === 'brief' ? (
            <BriefCard key={b.key} title={b.brief.title} questions={b.brief.questions} onDone={(_a, line) => onSend(line || 'Skip, just build')} />
          ) : b.kind === 'handoff' ? (
            <HandoffCard key={b.key} handoff={b.handoff} tiles={b.handoff.kind === 'board' ? boardTiles : undefined} />
          ) : b.kind === 'note' ? (
            <NoteChip key={b.key} note={b.note} />
          ) : (
            actions(b)
          );
        if (node) segments.push({ kind: 'card', key: b.key, node });
      }
    }
  const bodyRuns = () => segments.filter((x): x is BodyRun => x.kind === 'body');
  if (!live && !lookA) {
    const named = turn.blocks.filter((b): b is Extract<AskBlock, { kind: 'evidence' }> => b.kind === 'evidence' && !!b.ref);
    const tail = bodyRuns().pop();
    if (tail) tail.blocks.push(...named);
    else if (named.length) segments.push({ kind: 'body', key: named[0]!.key, blocks: named });
  }
  const bodies = bodyRuns();
  const lastBody = bodies[bodies.length - 1];
  // A leaf is chosen once, when the answer's first words are drawn, from what the turn had read by then (its reads come before
  // its words): a run that began as plain words never gains a frame around text the coach is already reading. Only the run
  // that opens the turn can be the leaf; words that follow a card ("Here it is. Nothing is created until you confirm.") are
  // plain words, and a later run is a leaf only when it is a figure by itself.
  const opens = segments[0]?.kind === 'body' ? segments[0] : null;
  const leafy = reads.length > 0 || turn.envelopes.length > 0;
  const firstLeaf = useRef<boolean | null>(null);
  if (opens && firstLeaf.current === null) firstLeaf.current = leafy || opens.blocks.some(isFigure);
  // Option A has no leaf: the answer is words on the page, and each figure is a card of its own (SPEC "Blocks").
  const isLeaf = (run: BodyRun) => !lookA && (run === opens ? firstLeaf.current === true : figuresOnly(run));
  const windowLine = windowOf(turn.envelopes);
  // A verified answer (the read's envelope carries the mark): the same figures as the page it names, for the window it names.
  // Only when it is the turn's only read: an answer that also read something else is not the saved answer alone.
  const verified = turn.envelopes.length > 0 && turn.envelopes.every((e) => e.verified) ? (turn.envelopes[0]!.verified ?? null) : null;
  // Words of its own, and not a notice in their place.
  const worded = !!turn.answerText && (!turn.note || !!turn.stopped);
  const foot = footed && (reads.length > 0 || worded);
  // Thumbs: on a settled answer that finished, once the server has named it.
  const rated = useAnswerRating({ messageId: turn.id, initial: rating?.initial ?? null, rate: rating?.rate ?? NO_RATE });
  const rateable = !!rating && settled && worded && !turn.stopped;
  const copyKey = worded && (
    <>
      {rateable && <RatingKeys value={rated.value} onThumb={rated.thumb} />}
      <button data-ctl="CTL-P013-061" type="button" className="sb" aria-label="Copy" onClick={() => void copy()}>
        <Icon icon={Copy} size={16} />
      </button>
    </>
  );
  const firstFigure = (figures[0] ?? segments.flatMap((x) => (x.kind === 'body' ? x.blocks : [])).find(isFigure))?.key;
  const figuresRef = useSteadyFigures(lookA && writing);
  const drawBlock = (b: BodyBlock, inLeaf: boolean) => {
    if (b.kind === 'text')
      return (
        <div className={'prose' + (lookA && b.lead ? ' ch-aka-lead' : '')} key={b.key}>
          <AskProse text={b.key === lastText ? revealed : b.text} lead={b.lead} leadSentences={lookA && afterSentence(b.text, 2) !== null ? 1 : 2} playersByName={playersByName} streaming={live || (writing && b.key === lastText)} pending={pending && !rejoining && b.key === lastText} chip={chip} />
        </div>
      );
    // Visuals are complete at first paint (owner decision Q-153): no skeleton before them, nothing grows inside them.
    // Option A draws a figure and the bands it is made of as one block, the Verified mark inside it.
    const stat = lookA && b.kind === 'evidence' ? statShapeOf(b.envelope) : null;
    if (stat && b.kind === 'evidence')
      return (
        <div key={b.key} className="ch-ak-vis ch-aka-blk is-stat">
          <StatBlock shape={stat} envelope={b.envelope} verified={verified && b.key === firstFigure ? verified.id : null} grow={live} />
        </div>
      );
    const figure = b.kind === 'evidence' ? <AskEvidenceView envelope={b.envelope} roster={players} /> : b.kind === 'visual' ? <CoachVisualArtifact artifact={b.artifact} /> : <CoachComposition composition={b.composition} live={false} lede={!lookA || (!live && !turn.answerText)} />;
    // In a leaf a figure is one more ruled section; among plain words it is a leaf of its own.
    return (
      <div key={b.key} className={'ch-ak-vis' + (lookA ? ' ch-aka-blk' : inLeaf ? '' : ' ch-ak-leaf is-figure')}>
        {/* Option A has no leaf head: a verified answer's mark is a tag on its first card (SPEC "Blocks", the title row's tag). */}
        {lookA && verified && b.key === firstFigure && (
          <span className="ch-aka-verified" data-ch-verified={verified.id}>
            <Icon icon={BadgeCheck} size={13} />
            Verified
            <span className="ch-sr-only">: the same figures as the {verified.basis}</span>
          </span>
        )}
        {figure}
      </div>
    );
  };
  const noteLine = (
    <p className="prose ch-th-note" data-ch-code="CH-13252">
      {turn.note}
    </p>
  );
  const papers = artifacts.map((a) => <ArtifactCard key={a.id} artifact={a} writing={live} onOpen={() => onArtifact?.(a)} />);
  // The turn arrives after its question, as a reply does (MO-4-1): until then it holds no space, and nothing is under it to move.
  if (!work.present) return <div className="ch-ak-turn is-early" aria-hidden="true" />;
  return (
    <div className={'ch-ak-turn' + (fresh ? ' is-new' : '') + (footed && watched.current ? ' is-settling' : '')}>
      <article className="msg-a" aria-label="CoachHelm answer" aria-busy={live || undefined}>
        {flow
          ? showIsland && model && <TurnIsland model={model} summary={summary} meta={meta} words={waitWords} instead={catching ? null : rejoin} open={islandOpen} all={chosen === true} since={sentAt} onToggle={() => setChosen(!islandOpen)} onShowAll={() => setChosen(true)} onOpenStep={onOpenRead} />
          : work.line.kind !== 'none' && (
              <div className="ch-ak-wlrow">
                <WorkLine work={work} listId={listId} handle={island ? { open: island.open, onOpen: island.onOpen } : undefined} />
              </div>
            )}
        {/* What stands in place of an answer that was not to be shown. */}
        {turn.note && !turn.stopped && noteLine}
        {segments.map((seg) => {
          if (seg.kind === 'card') return seg.node;
          const leaf = isLeaf(seg);
          const last = seg === lastBody;
          return (
            <div key={seg.key} className={leaf ? 'ch-ak-leaf' : 'ch-ak-say'}>
              {leaf && seg === opens && (subject || verified) && (
                <header className="ch-ak-leaf__head">
                  <span>{subject ?? verified?.question}</span>
                  {verified ? (
                    <span className="ch-ak-leaf__meta">
                      <span className="ch-ak-verified" data-ch-verified={verified.id}>
                        <Icon icon={BadgeCheck} size={13} />
                        Verified
                        <span className="ch-sr-only">: the same figures as the {verified.basis}</span>
                      </span>
                      {windowLine && <span className="ch-num">{windowLine}</span>}
                    </span>
                  ) : (
                    windowLine && <span className="ch-num">{windowLine}</span>
                  )}
                </header>
              )}
              {seg.blocks.map((b) => drawBlock(b, leaf))}
              {last && leaf && foot && <Sources reads={reads} onOpen={onOpenRead} openRef={openRef} action={copyKey} />}
            </div>
          );
        })}
        {figures.length > 0 && (
          <div ref={figuresRef} className={'ch-ak-say ch-aka-figs' + (drew.current?.arriving ? ' is-arriving' : '')}>
            {figures.map((b) => drawBlock(b, false))}
          </div>
        )}
        {papers}
        {/* Plain words keep their sources and the copy key on one quiet row under them. */}
        {foot && !(lastBody && isLeaf(lastBody)) && (lookA ? <AnswerFootA reads={reads} onOpen={onOpenRead} openRef={openRef} action={copyKey} /> : <Sources reads={reads} onOpen={onOpenRead} openRef={openRef} action={copyKey} plain />)}
        {rateable && rated.asking && rated.value && <RatingReasons rating={rated.value.rating} onReason={rated.because} />}
        {catching && (
          <p className="ch-ak-rejoin" aria-hidden="true">
            <LiveDot />
            {/* Keyed by its words, as the work's own line is: a change is a new line fading in. */}
            <span key={catching} className="t">
              {catching}
            </span>
          </p>
        )}
        {/* A stopped answer further up the thread. The last one's notice says it, with the way on. */}
        {turn.stopped && !end && noteLine}
        {end && onRetry && onNewChat && <TurnNotice end={end} offline={offline} changed={changed} onRetry={onRetry} onNewChat={onNewChat} />}
        {/* What a screen reader hears of the answer: sentences, not words. The words themselves are not a live region. */}
        <span className="ch-sr-only" aria-live="polite" aria-atomic="true">
          {spoken}
        </span>
        {live && (
          <span className="ch-sr-only" role="status">
            {catching}
          </span>
        )}
      </article>
      {turn.blocks.map((b) => {
        if (b.kind === 'plan') return <PlanCard key={b.key} plan={b.plan} onSend={onSend} fresh={fresh} />;
        if (b.kind === 'brief' && b.brief.intake) return <PlanIntake key={b.key} brief={b.brief} onSend={onSend} />;
        return null;
      })}
      {showFollowUps && settled && <FollowUps items={turn.followUps} prompts={turn.followUpPrompts} onSend={onSend} />}
    </div>
  );
}
