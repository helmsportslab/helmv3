'use client';

import { Minus, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clearDrillScore, recordDrillScore } from '@/app/golf/actions/practice-scores';
import { checkScore, clampScore, formatWords, planScores, sameFormat, savedWords, scoreText, type DrillResult, type ScoredDrill, type ScoreFormat } from '@/lib/golf/practice-scores';
import { haptic } from '../../lib/haptics';
import { clearRefused, dropKept, isNoSignal, keepScore, keptKey as keyFor, refusedScores, useKeptScores, useRefusedScores, useSentScores } from '../../lib/kept-scores';
import { chipNames } from '../../lib/names';
import { plural } from '../../lib/plural';
import { sendPlanScores } from '../../lib/send-kept-scores';
import { useNow } from '../../lib/use-now';
import { chReport } from '../../lib/track';
import { Button, IconButton } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import '../../styles/practice-scores.css';
import { KeptLine, useWhenConnected } from './KeptSender';
import { Input } from '../../ui/Input';

/**
 * Practice F5, scored drills: entering a score. A coach enters anyone's in Run, for the block under way; a player enters their own
 * on their plan. Big − and + keys, the number pad for the value, and a drill's per-outcome points as quick adds. Entering again
 * replaces a score. No leaderboard: a player only ever sees their own.
 */

const key = (blockId: string, drillId: string, playerId: string) => `${blockId}:${drillId}:${playerId}`;

/** Whether the entry is still on screen when its save comes back (a haptic for a row that has gone answers nothing). */
function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}

/** Parse what was typed; NaN when it isn't a whole number yet (blank included, so nothing entered never saves as a zero). */
const typed = (s: string): number => (/^-?\d{1,4}$/.test(s.trim()) ? Number(s.trim()) : Number.NaN);

/** What the value field shows for a score: the saved value, or blank when there is none yet (never a 0 that Save would record). */
export const shown = (r: { value: number } | undefined): string => (r ? String(r.value) : '');

type Entered = Pick<DrillResult, 'format' | 'value' | 'attempts'>;
/** A drill's scoring, as a result written under it carries it. */
const scoringOf = (f: ScoreFormat): Pick<DrillResult, 'format' | 'attempts'> => ({ format: f.type, attempts: f.type === 'makes' ? f.attempts : null });

/** The same for a saved score under the drill's scoring now: blank when it was scored another way (PRAC-C16), so 8 of 10 never reads as 8 of 20. */
const shownFor = (format: ScoreFormat, r: DrillResult | undefined): string => (r && sameFormat(r, format) ? shown(r) : '');

/** The value keys: −, the number, + ("of 10" for makes), and quick adds for a points drill's outcomes. */
export function ScoreKeypad({ format, outcomes = [], text, onText, label, from }: { format: ScoreFormat; outcomes?: ScoredDrill['outcomes']; /** Where the keys start with nothing typed; shown faint until then. */ from?: number; text: string; onText: (s: string) => void; label: string }) {
  const n = typed(text);
  const step = (by: number) => onText(String(clampScore(format, (Number.isNaN(n) ? (from ?? 0) : n) + by)));
  return (
    <div className="ch-prc-score__keys">
      <div className="ch-prc-score__pad">
        <IconButton data-ctl="CTL-P017-159" icon={Minus} label="One less" variant="secondary" size="lg" onClick={() => step(-1)} />
        <Input kind="numeric" className="ch-input ch-num ch-prc-score__val" pattern="-?[0-9]*" enterKeyHint="done" aria-label={label} placeholder={from === undefined ? undefined : String(from)} value={text} onChange={(e) => onText(e.target.value)} onFocus={(e) => e.target.select()} />
        {format.type === 'makes' && <span className="ch-prc-score__of ch-num">of {format.attempts}</span>}
        <IconButton data-ctl="CTL-P017-160" icon={Plus} label="One more" variant="secondary" size="lg" onClick={() => step(1)} />
      </div>
      {format.type === 'points' && outcomes.length > 0 && (
        <div className="ch-prc-score__adds" role="group" aria-label="Add points">
          {outcomes.map((o) => (
            <Button data-ctl="CTL-P017-161" key={o.label} size="sm" className="ch-num" onClick={() => step(o.points)}>
              {`${o.label} ${o.points > 0 ? '+' : ''}${o.points}`}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Save one score through the action, in the words the page shows. A save that never reached the server for want of signal says so
 * (`offline`), so Run can keep it on the phone (PRAC-5); a refusal, or any other failure, is the error it always was.
 */
async function save(input: { planId: string; blockId: string; drillId: string; playerId: string; value: number; /** Who is entering it: the server saves it only while they are the one signed in. */ writerId?: string }): Promise<{ ok: true; id: string } | { ok: false; error: string; offline?: boolean }> {
  const r = await recordDrillScore(input).catch((err: unknown) => {
    if (isNoSignal(err)) return { success: false as const, error: 'No signal.', offline: true };
    chReport(err, { surface: 'practice.scores', action: 'practice.recordScore', severity: 'high' });
    return { success: false as const, error: 'Couldn’t save the score.' };
  });
  if (r.success) return { ok: true, id: r.id };
  return { ok: false, error: r.error ?? 'Couldn’t save the score.', ...('offline' in r && r.offline ? { offline: true } : {}) };
}

/**
 * PRAC-5: sends the scores kept on this phone for a plan, oldest first, when Run opens, when the phone is back online and when
 * Run comes back into view. It runs from Run itself, above the live phase, so a score kept in practice's last minutes still sends
 * after it. A send the server confirms lands silently (the tap that kept the score already happened), and the page re-reads
 * its results. Answers the plan's key for the score entry, or null with no one signed in.
 */
export function useKeptScoreSender(userId: string | null | undefined, planId: string): string | null {
  const key = keyFor(userId, planId);
  const router = useRouter();
  const alive = useAlive();
  const drain = useCallback(() => {
    const started = Date.now();
    void sendPlanScores(userId, planId).then((sent) => {
      // A background send of scores kept offline lands silently: the tap that kept them already happened. A refusal means
      // the page is behind too: something was saved since it was read.
      if (alive.current && (sent.length || refusedScores(key).some((r) => r.refusedAt >= started))) router.refresh();
    });
  }, [userId, planId, key, router, alive]);
  useWhenConnected(drain);
  return key;
}

/**
 * Whether a score that just saved earns its own success haptic (motion audit 2026-12-03): yes, unless the save landed as practice
 * ended (Run has gone, or the clock is past the end), because PlanRun's finish says success for that moment, once.
 */
export function savedFeelsSuccess(alive: boolean, endsAt: number | undefined, now: number = Date.now()): boolean {
  return alive && !(endsAt != null && now >= endsAt);
}

/** Run's scores for the block under way: pick a player, enter, save; the next player without a score is picked for you. */
export function RunScores({ planId, blockId, drills, results, players, userId = null, preview = false, endsAt, keptKey = null }: { planId: string; blockId: string | undefined; drills: ScoredDrill[]; results: DrillResult[]; players: Array<{ id: string; name: string }>; /** Who is signed in. */ userId?: string | null; preview?: boolean; /** When practice ends (epoch ms): a save that lands at or after it leaves the success to PlanRun. */ endsAt?: number; /** PRAC-5: where this coach's scores for this plan are kept with no signal; null keeps none. */ keptKey?: string | null }) {
  const here = drills.filter((d) => d.blockId === blockId);
  if (!blockId || !here.length || !players.length) return null;
  return (
    <>
      {here.map((d) => (
        <RunDrill key={d.drillId} planId={planId} drill={d} results={results} players={players} userId={userId} preview={preview} endsAt={endsAt} keptKey={keptKey} />
      ))}
    </>
  );
}

function RunDrill({ planId, drill, results, players, userId, preview, endsAt, keptKey }: { planId: string; drill: ScoredDrill; results: DrillResult[]; players: Array<{ id: string; name: string }>; userId: string | null; preview: boolean; endsAt?: number; keptKey: string | null }) {
  const toast = useToast();
  const alive = useAlive();
  // What the server has (it re-reads after kept scores send), under what this screen saved or cleared since (null: cleared).
  const server = useMemo(() => new Map(results.filter((r) => r.blockId === drill.blockId && r.drillId === drill.drillId).map((r) => [key(r.blockId, r.drillId, r.playerId), r])), [results, drill.blockId, drill.drillId]);
  const [local, setLocal] = useState<Map<string, DrillResult | null>>(() => new Map());
  // PRAC-5: the scores kept on this phone that the server refused when they were sent. One saved here before a refusal gives way
  // to what the page reads: something newer may be saved.
  const allRefused = useRefusedScores(keptKey);
  const saved = useMemo(() => {
    const m = new Map(server);
    const refusedAt = new Map(allRefused.map((r) => [key(r.blockId, r.drillId, r.playerId), r.refusedAt]));
    for (const [k, r] of local) {
      if (r && Date.parse(r.enteredAt) <= (refusedAt.get(k) ?? 0)) continue;
      if (r) m.set(k, r);
      else m.delete(k);
    }
    return m;
  }, [server, local, allRefused]);
  const setSaved = (next: Map<string, DrillResult>) => {
    const changes = new Map(local);
    for (const k of new Set([...saved.keys(), ...next.keys()])) {
      if (next.get(k) !== saved.get(k)) changes.set(k, next.get(k) ?? null);
    }
    setLocal(changes);
  };
  // PRAC-5: this drill's scores kept on the phone, and the refused ones.
  const kept = useKeptScores(keptKey).filter((k) => k.blockId === drill.blockId && k.drillId === drill.drillId);
  const refused = allRefused.filter((k) => k.blockId === drill.blockId && k.drillId === drill.drillId);
  const keptOf = (playerId: string) => kept.find((k) => k.playerId === playerId);
  const scoreOf = (playerId: string) => saved.get(key(drill.blockId, drill.drillId, playerId));
  const fieldFor = (playerId: string) => shown(keptOf(playerId)) || shownFor(drill.format, scoreOf(playerId));
  const [who, setWho] = useState<string>(() => players.find((p) => !scoreOf(p.id))?.id ?? players[0]!.id);
  const [text, setText] = useState(() => fieldFor(who));
  const [busy, setBusy] = useState(false);
  // Who is picked now, for a save or a clear that lands after the coach has moved on to someone else.
  const picked = useRef(who);
  const pick = (id: string) => {
    picked.current = id;
    setWho(id);
    setText(fieldFor(id));
  };
  const value = typed(text);
  const bad = Number.isNaN(value) ? 'Enter a whole number.' : checkScore(drill.format, value);
  const scoring = scoringOf(drill.format);
  const enter = async () => {
    if (bad || busy) return;
    setBusy(true);
    const entry = { blockId: drill.blockId, drillId: drill.drillId, playerId: who };
    const r = preview ? { ok: true as const, id: `preview-${who}` } : await save({ planId, ...entry, value, writerId: userId ?? undefined });
    setBusy(false);
    let next = saved;
    if (!r.ok) {
      // PRAC-5: no signal keeps the score on this phone (a champagne dot on the chip) and moves on, as a save does; no haptic,
      // because nothing is saved yet. Anything else, or nowhere to keep it, is the error it always was.
      if (!('offline' in r && r.offline) || !keepScore(keptKey, { ...entry, value, label: { drill: drill.name, score: scoreText({ value, ...scoring }), player: whoChip }, format: { type: scoring.format, attempts: scoring.attempts } })) {
        haptic('error');
        return toast({ tone: 'error', title: r.offline ? 'No signal. The score wasn’t saved.' : r.error });
      }
    } else {
      dropKept(keptKey, entry);
      clearRefused(keptKey, entry);
      if (savedFeelsSuccess(alive.current, endsAt)) haptic('success');
      next = new Map(saved).set(key(drill.blockId, drill.drillId, who), { id: r.id, planId, blockId: drill.blockId, drillId: drill.drillId, playerId: who, format: drill.format.type, value, attempts: drill.format.type === 'makes' ? drill.format.attempts : null, enteredAt: new Date().toISOString() });
      setSaved(next);
    }
    // Someone else was picked while it saved: they stay picked, with what was typed for them.
    if (picked.current !== who) return;
    const has = (id: string) => next.has(key(drill.blockId, drill.drillId, id)) || (id === who && !r.ok) || !!keptOf(id);
    const after = players.find((p) => p.id !== who && !has(p.id));
    if (after) {
      picked.current = after.id;
      setWho(after.id);
      setText('');
    }
  };
  const clear = async () => {
    const r = scoreOf(who);
    if (busy) return;
    const entry = { blockId: drill.blockId, drillId: drill.drillId, playerId: who };
    if (!r) {
      // PRAC-5: only kept on this phone, never saved: clearing it forgets it here, and nothing goes to the server.
      if (!keptOf(who)) return;
      dropKept(keptKey, entry);
      clearRefused(keptKey, entry);
      setText('');
      return;
    }
    setBusy(true);
    const res = preview ? { success: true as const } : await clearDrillScore({ resultId: r.id }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.scores', action: 'practice.clearScore', severity: 'medium' });
      return { success: false as const, error: 'Couldn’t clear the score.' };
    });
    setBusy(false);
    if (!res.success) {
      haptic('error');
      return toast({ tone: 'error', title: res.error ?? 'Couldn’t clear the score.' });
    }
    const next = new Map(saved);
    next.delete(key(drill.blockId, drill.drillId, who));
    setSaved(next);
    dropKept(keptKey, entry);
    clearRefused(keptKey, entry);
    if (picked.current === who) setText('');
  };
  const done = players.filter((p) => scoreOf(p.id) || keptOf(p.id)).length;
  const chips = chipNames(players.map((p) => p.name));
  const current = scoreOf(who) ?? keptOf(who);
  const whoChip = chips[players.findIndex((p) => p.id === who)] ?? 'player';
  const nameOf = (id: string) => chips[players.findIndex((p) => p.id === id)] ?? 'A player';
  return (
    <div className="ch-prc-score is-run" role="group" aria-label={`Scores for ${drill.name}`} data-ch="run-scores">
      <header className="ch-prc-run__h">
        <h2>Scores</h2>
        <span className="ch-num">
          {done} of {players.length} in
        </span>
      </header>
      <p className="ch-prc-score__what">
        <b>{drill.name}</b> <span>{[formatWords(drill.format), drill.format.best].filter(Boolean).join(' · ')}</span>
      </p>
      <div className="ch-hscroll ch-pills ch-prc-score__who" role="group" aria-label="Player">
        {players.map((p, i) => {
          const k = keptOf(p.id);
          const s = scoreOf(p.id);
          return (
            <button data-ctl="CTL-P017-162" key={p.id} type="button" className="ch-pill" aria-pressed={p.id === who} onClick={() => pick(p.id)}>
              {k && <span className="ch-prc-score__kept" aria-hidden="true" />}
              {chips[i]}
              {k ? <span className="ch-num"> · {k.label?.score ?? scoreText({ value: k.value, ...scoring })}</span> : s && <span className="ch-num"> · {scoreText(s)}</span>}
              {k && <span className="ch-sr-only">, kept on this phone</span>}
            </button>
          );
        })}
      </div>
      <ScoreKeypad format={drill.format} outcomes={drill.outcomes} text={text} onText={setText} label={`Score for ${players.find((p) => p.id === who)?.name ?? 'player'}`} />
      <div className="ch-prc-score__act">
        {current && (
          <Button data-ctl="CTL-P017-163" variant="ghost" busy={busy} onClick={() => void clear()}>
            Clear
          </Button>
        )}
        {/* PRAC-5: the key names who it saves for, so a quick Save never lands on the wrong Jake. */}
        <Button data-ctl="CTL-P017-114" variant="primary" busy={busy} disabled={!!bad} onClick={() => void enter()}>
          {current ? `Update ${whoChip}` : `Save ${whoChip}`}
        </Button>
      </div>
      {bad && !Number.isNaN(value) && <p className="ch-prc-note">{bad}</p>}
      {kept.length > 0 && (
        <p className="ch-prc-score__keptline" data-ch="run-scores-kept">
          {plural(kept.length, 'score')} kept on this phone. They send when you have signal.
        </p>
      )}
      {refused.map((r) => (
        <p key={r.playerId} className="ch-prc-note ch-prc-score__error" role="alert">
          {nameOf(r.playerId)}’s {r.label?.score ?? scoreText({ value: r.value, ...scoring })} wasn’t saved. {r.error}
        </p>
      ))}
    </div>
  );
}

/** When a player's scores open: the practice's start (epoch ms), its clock time in the team's zone, and the server's now for the first paint. */
export interface ScoresOpen {
  at: number;
  time: string;
  now: number;
}

/** A player's scored drills on one plan: what a stop needs to take a score. */
export interface PlayerScoring {
  planId: string;
  playerId: string;
  drills: ScoredDrill[];
  results: DrillResult[];
  /** When scores open; null where they already have. */
  opens?: ScoresOpen | null;
  /** Who is signed in: with no signal their score is kept on this phone under them (PRAC-C6). */
  userId?: string | null;
  /** The team's zone, for the days earlier scores were taken on. */
  zone?: string;
  preview?: boolean;
}

/** Before practice starts (PRAC-C17): what is scored shows, nothing can be typed, and it opens by itself at the start. */
export function useScoresEarly(opens: ScoresOpen | null | undefined): boolean {
  const ticking = useNow(15_000, { onVisible: true });
  return !!opens && (ticking?.getTime() ?? opens.now) < opens.at;
}

function drillProps(scoring: PlayerScoring, d: ScoredDrill, early: boolean) {
  const { planId, playerId, results, opens = null, userId = null, preview = false } = scoring;
  const { today, earlier } = planScores(results, { planId, startsAt: opens?.at ?? null });
  return { planId, playerId, drill: d, today: today.find((r) => r.drillId === d.drillId && r.blockId === d.blockId), earlier: earlier.filter((r) => r.drillId === d.drillId), early, userId, keptKey: keyFor(userId, planId), preview };
}

/** One scored drill, at its own stop (PRAC-C15). `named` when the stop doesn't already say the drill's name. */
export function StopScore({ scoring, drill, named = false }: { scoring: PlayerScoring; drill: ScoredDrill; named?: boolean }) {
  const early = useScoresEarly(scoring.opens);
  return (
    <div className="ch-prc-score is-stop" role="group" aria-label={`Your score: ${drill.name}`}>
      <PlayerDrill {...drillProps(scoring, drill, early)} named={named} />
    </div>
  );
}

/** A stop's row on a computer, where the score itself is beside it: that it is scored, or that a score of theirs still isn't saved. */
export function StopScoreMark({ scoring, drill }: { scoring: PlayerScoring; drill: ScoredDrill }) {
  const keptKey = keyFor(scoring.userId ?? null, scoring.planId);
  const mine = (k: { blockId: string; drillId: string; playerId: string }) => k.blockId === drill.blockId && k.drillId === drill.drillId && k.playerId === scoring.playerId;
  const refused = useRefusedScores(keptKey).some(mine);
  const kept = useKeptScores(keptKey).some(mine);
  return <span className={'who' + (refused ? ' is-error' : '')}>{refused ? 'Score not saved' : kept ? 'Score waiting to send' : 'Scored drill'}</span>;
}

/** Said once for a plan's scores: when they open, and who sees them. */
export function ScoresNote({ opens }: { opens?: ScoresOpen | null }) {
  const early = useScoresEarly(opens);
  return <p className="ch-prc-score__note">{early && `Scores open at ${opens!.time}. `}Only you and your coaches see your scores.</p>;
}

/** The scored drills none of the player's stops hold, as rows of their own under the stops. */
export function PlayerScores(scoring: PlayerScoring) {
  const early = useScoresEarly(scoring.opens);
  if (!scoring.drills.length) return null;
  return (
    <section className="art ch-prc-score is-player" aria-label="Your scores" data-ch="player-scores">
      <h2 className="ch-prc-score__title">Your scores</h2>
      {early && <p className="ch-prc-score__opens">Scores open at {scoring.opens!.time}</p>}
      {scoring.drills.map((d) => (
        <PlayerDrill key={`${d.blockId}:${d.drillId}`} {...drillProps(scoring, d, early)} />
      ))}
      <p className="ch-prc-score__note">Only you and your coaches see your scores.</p>
    </section>
  );
}

function PlayerDrill({ planId, playerId, drill, today, earlier, early, userId, keptKey, preview, named = true }: { named?: boolean; planId: string; playerId: string; drill: ScoredDrill; today: DrillResult | undefined; earlier: DrillResult[]; early: boolean; userId: string | null; keptKey: string | null; preview: boolean }) {
  const toast = useToast();
  const alive = useAlive();
  const entry = { blockId: drill.blockId, drillId: drill.drillId, playerId };
  const mine = (k: typeof entry) => k.blockId === entry.blockId && k.drillId === entry.drillId && k.playerId === entry.playerId;
  // PRAC-C6: this score kept on the phone with no signal, or refused when it was sent.
  const kept = useKeptScores(keptKey).find(mine);
  const refused = useRefusedScores(keptKey).find(mine);
  const [opened] = useState(() => Date.now());
  // Saved here before a refusal is no longer known to be the saved score (a newer one may be), so the page's own read says it.
  const since = refused?.refusedAt ?? 0;
  const sent = useSentScores(keptKey).find((k) => mine(k) && k.sentAt >= opened && k.sentAt > since);
  const scoring = scoringOf(drill.format);
  const scoreNow = (v: number): Entered => ({ value: v, ...scoring });
  // What this page saved since it opened: entered here, or kept here and sent since. Only something saved is ever "Saved".
  const [lastEntered, setEntered] = useState<(Entered & { at: number }) | null>(null);
  const entered = lastEntered && lastEntered.at > since ? lastEntered : null;
  const landed = sent && (!entered || sent.sentAt >= entered.at) ? { value: sent.value, ...(sent.format ? { format: sent.format.type, attempts: sent.format.attempts } : scoring) } : entered;
  // The score as it is saved, with the scoring it was saved under: "Saved" needs both to match what is in the field.
  const saved: Entered | null = landed ?? today ?? null;
  // Null until something is typed: the field shows the kept score, then the saved one.
  const [draft, setText] = useState<string | null>(null);
  const text = draft ?? (kept ? shown(kept) : saved && sameFormat(saved, drill.format) ? shown(saved) : '');
  const [busy, setBusy] = useState(false);
  const value = typed(text);
  const bad = Number.isNaN(value) ? 'Enter a whole number.' : checkScore(drill.format, value);
  const current = !!saved && sameFormat(saved, drill.format);
  const unchanged = kept ? kept.value === value : current && saved.value === value;
  const enter = async () => {
    if (bad || busy) return;
    setBusy(true);
    const r = preview ? { ok: true as const, id: 'preview' } : await save({ planId, ...entry, value, writerId: userId ?? undefined });
    setBusy(false);
    if (!r.ok) {
      // No haptic: nothing is saved yet, and the line under the score says where it is.
      if (r.offline && keepScore(keptKey, { ...entry, value, label: { drill: drill.name, score: scoreText(scoreNow(value)) }, format: { type: scoring.format, attempts: scoring.attempts } })) return setText(null);
      haptic('error');
      return toast({ tone: 'error', title: r.offline ? 'No signal. The score wasn’t saved.' : r.error });
    }
    dropKept(keptKey, entry);
    clearRefused(keptKey, entry);
    if (alive.current) haptic('success');
    setEntered({ ...scoreNow(value), at: Date.now() });
    setText(null);
  };
  // PRAC-C15: the keys count on from their last score under the same scoring. A drill tallied by its points starts from nothing.
  const last = drill.outcomes.length ? undefined : earlier.find((r) => sameFormat(r, drill.format));
  return (
    <div className="ch-prc-score__row">
      <p className="ch-prc-score__what">
        {named && <b>{drill.name}</b>} <span>{[formatWords(drill.format), drill.format.best].filter(Boolean).join(' · ')}</span>
      </p>
      {!early && <ScoreKeypad format={drill.format} outcomes={drill.outcomes} text={text} onText={setText} from={last?.value} label={`Your score for ${drill.name}`} />}
      {(!early || saved) && (
        <div className="ch-prc-score__act">
          {saved && (early || !current) ? <span className="ch-prc-score__ok ch-num">{savedWords(saved)}</span> : unchanged && !kept && <span className="ch-prc-score__ok">Saved</span>}
          {!early && (
            <Button data-ctl="CTL-P017-115" variant={saved || kept ? 'secondary' : 'primary'} busy={busy} disabled={!!bad || unchanged} onClick={() => void enter()}>
              {saved || kept ? 'Update' : 'Save'}
            </Button>
          )}
        </div>
      )}
      {kept && <KeptLine />}
      {refused && (
        <p className="ch-prc-note ch-prc-score__error" role="alert">
          Your {refused.label?.score ?? scoreText(scoreNow(refused.value))} wasn’t saved. {refused.error}
        </p>
      )}
      {earlier.length > 0 && <p className="ch-prc-score__last ch-num">Last: {earlier.map(scoreText).join(' · ')}</p>}
    </div>
  );
}
