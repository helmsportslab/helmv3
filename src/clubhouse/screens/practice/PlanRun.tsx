'use client';

import { groupLabel } from '@/lib/golf/group-label';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { pathFor, type PlanBlock, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { drillKey, type DrillSnapshot } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { useChangedValue } from '../../lib/changed-value';
import { formatWith } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { CH_DUR_MS, CH_EASE_OUT } from '../../lib/motion';
import { chMotionModeNow, useChReducedMotion } from '../../lib/reduced-motion';
import { plural } from '../../lib/plural';
import { useWakeLock } from '../../lib/use-wake-lock';
import { Button } from '../../ui/Button';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { Swap } from '../../ui/Swap';
import { fmtMinutes } from './builder/builder-model';
import type { ChPlanScores } from '../../data/practice-scores';
import { lateBody } from './run-late';
import { RunningLate } from './RunningLate';
import { RunEnds, RunTime } from './RunTime';
import { RunScores, useKeptScoreSender } from './ScoreEntry';
import '../../styles/practice-late.css';

const QUARTER = 15 * 60_000;

/** From 15 minutes before the start until the end. Shift itself is offered only once practice is live (see `shiftOffered`). */
export function runWindowOpen(now: number, start: Date, totalMin: number): boolean {
  return now >= start.getTime() - QUARTER && now <= start.getTime() + totalMin * 60_000;
}

/** Which block is under way, or the first one before it starts. */
export function currentBlockIndex(body: PlanBodyV2, start: Date, now: number): number {
  let at = start.getTime();
  const blocks = body.variants.main.blocks;
  for (let i = 0; i < blocks.length; i++) {
    at += blocks[i]!.len * 60_000;
    if (now < at) return i;
  }
  return Math.max(0, blocks.length - 1);
}

/**
 * What Run offers to move the day (PRAC-2, owner, 3 Dec 2026). While practice is live, Running late moves the rest of it by
 * growing or shrinking the block under way. Before the start it moves the start itself (the calendar event's time, through
 * `movePracticeStart`), so Warm-up keeps its length: the tab scout's bug was a shift before the start stretching Warm-up.
 */
export function shiftOffered(phase: RunPhase, now: number, start: Date, totalMin: number): 'rest' | 'start' | null {
  if (phase === 'live' && runWindowOpen(now, start, totalMin)) return 'rest';
  if (phase === 'before') return 'start';
  return null;
}

/** The shift itself: the block under way grows or shrinks by `by` (a rotation only in its turns still to play), which moves everything after it. */
export function shiftBody(body: PlanBodyV2, index: number, by: number, into = 0): PlanBodyV2 {
  return lateBody(body, index, by, into);
}

/** A group's stop now and next as one sentence (PRAC-10): what VoiceOver reads as one element, and the large-type line. */
export function groupSentence(r: { letter: string | null; name: string; now: { place: string; start: Date; end: Date } | null; next: { place: string } | null }, phase: RunPhase, clock: (d: Date) => string): { who: string; line: string } {
  const who = r.letter ? groupLabel(r.letter) : r.name;
  if (!r.now) return { who, line: 'Done for today' };
  const when = phase === 'before' ? `first, from ${clock(r.now.start)}` : `until ${clock(r.now.end)}`;
  return { who, line: `${when}${r.next ? `, then ${r.next.place}` : ''}` };
}

/** Where a block is, in a word or two: its place, its stations, or its holes. */
function blockWhere(b: PlanBodyV2['variants']['main']['blocks'][number]): string {
  if (b.kind === 'stations') return plural(b.stations.length, 'station');
  if (b.kind === 'course') return `Holes ${b.holeFrom} to ${b.holeTo}`;
  return b.place;
}

/**
 * Where everyone is, block by block, when nobody can be followed by group: no groups with players, or no players at all. A Stations
 * block is its stations as one stop. Without this a plan with no players showed "Done" from the first minute (audit 1 Dec 2026, P2).
 */
export function teamStops(body: PlanBodyV2, start: Date): Array<{ place: string; start: Date; end: Date }> {
  let at = start.getTime();
  return body.variants.main.blocks.map((b) => {
    const s = at;
    at += b.len * 60_000;
    return { place: b.kind === 'team' || b.kind === 'break' || b.kind === 'own' ? b.place || b.title : blockWhere(b), start: new Date(s), end: new Date(at) };
  });
}

/** The rows Run draws: one per group with players, or the whole team as one row when nobody is grouped. */
export function runRows(body: PlanBodyV2, start: Date, now: number): Array<{ id: string; letter: string | null; name: string; now: { place: string; start: Date; end: Date } | null; next: { place: string; start: Date; end: Date } | null }> {
  const groups = body.groups.filter((g) => g.players.length > 0);
  if (!groups.length) {
    const stops = teamStops(body, start);
    const at = stops.findIndex((s) => now < s.end.getTime());
    return [{ id: 'all', letter: null, name: 'Everyone', now: at >= 0 ? stops[at]! : null, next: at >= 0 ? (stops[at + 1] ?? null) : null }];
  }
  return groups.map((g) => {
    const stops = pathFor(body, g.players[0]!, start);
    const at = stops.findIndex((s) => now < s.end.getTime());
    return { id: g.id, letter: 'ABCDEF'[body.groups.indexOf(g)] ?? null, name: g.name, now: at >= 0 ? stops[at]! : null, next: at >= 0 ? (stops[at + 1] ?? null) : null };
  });
}

/** What is left after the block under way: each block's start, name, where it is and how long. */
export function restOfPractice(body: PlanBodyV2, start: Date, index: number, clock: (d: Date) => string): Array<{ id: string; time: string; title: string; line: string }> {
  const blocks = body.variants.main.blocks;
  let at = start.getTime() + blocks.slice(0, index + 1).reduce((n, b) => n + b.len, 0) * 60_000;
  return blocks.slice(index + 1).map((b) => {
    // A block named for where it is ("Holes 1 to 6") says so once.
    const where = blockWhere(b);
    const row = { id: b.id, time: clock(new Date(at)), title: b.title, line: [where === b.title ? '' : where, `${b.len} min`].filter(Boolean).join(' · ') };
    at += b.len * 60_000;
    return row;
  });
}

/**
 * MO-8: the next moment Run changes on its own: the start, the end of a block, or a group's next stop, whichever comes
 * first after `now` (null once practice is over). Run sets a timer for it, so a block hands over on time rather than at
 * the next 30-second tick.
 */
export function nextBoundary(body: PlanBodyV2, start: Date, now: number): number | null {
  let at = start.getTime();
  const marks = [at];
  for (const b of body.variants.main.blocks) marks.push((at += b.len * 60_000));
  for (const r of runRows(body, start, now)) {
    if (r.now) marks.push(r.now.end.getTime());
    if (r.next) marks.push(r.next.start.getTime());
  }
  const ahead = marks.filter((t) => t > now);
  return ahead.length ? Math.min(...ahead) : null;
}

/** How long before the start Run shows "Starts in", and how long after the end it says practice is over. */
const LEAD = 2 * 60 * 60_000;

/**
 * Where Run is against the clock: `before` (up to 2 hours ahead: "Starts in 25 min"), `live` (from the start to the end), `after`
 * (up to 2 hours past the end: "Practice is over"), and `none` outside those, when Run draws nothing. Epochs only: the team's zone
 * names the times, never decides the phase, so a practice that runs past midnight stays one practice.
 */
export type RunPhase = 'none' | 'before' | 'live' | 'after';
export function runPhase(now: number, start: Date, totalMin: number): RunPhase {
  const s = start.getTime();
  const e = s + totalMin * 60_000;
  if (now < s - LEAD || now >= e + LEAD) return 'none';
  if (now < s) return 'before';
  return now < e ? 'live' : 'after';
}

/** "25 min", "1 h 10": how long, said the way Practice says every length. */
export const runLength = (min: number): string => fmtMinutes(Math.max(1, Math.round(min)));

/** The frozen drill a Team block names (RULES R12): Run reads what players were sent, not the bank as it is today. */
function frozenDrillName(b: PlanBlock | undefined, drills: DrillSnapshot | null | undefined): string | null {
  if (!b || b.kind !== 'team' || !b.drill || !drills) return null;
  return drills[drillKey(b.drill)]?.name ?? null;
}

/**
 * W11: a finished practice's line when it had scored drills: "Done · 6 of 8 scored", every scored drill once per player, so a
 * coach sees at a glance what was left unscored. Null without scoring (the line says when it ended instead).
 */
export function doneWords(scores: ChPlanScores | null, players: number): string | null {
  if (!scores || !scores.drills.length || !players) return null;
  const want = scores.drills.length * players;
  const drills = new Set(scores.drills.map((d) => `${d.blockId}|${d.drillId}`));
  const got = new Set(scores.results.filter((r) => drills.has(`${r.blockId}|${r.drillId}`)).map((r) => `${r.blockId}|${r.drillId}|${r.playerId}`)).size;
  return `Done · ${Math.min(got, want)} of ${want} scored`;
}

/**
 * Run (N-00 4.12), a coach's on the day. Before the start it counts down and shows where everyone begins; during practice it says
 * what is on now in type readable at arm's length, the time left in it, where each group is now and next, Running late (one
 * sheet that moves the rest of practice, or the start before it begins: PRAC-2), and the rest of the day; after the end it says
 * practice is over. A move saves and republishes in one step; telling players is off by default, because players watching the
 * page see it update. While practice is live the screen stays on (PRAC-4).
 *
 * `body` is the live version, what players have (R13): Run never shows a coach's unpublished edit as Up next. `edited`: the draft
 * holds edits players don't have. A shift saves a body and publishes it, and the save would replace those edits (or publish them),
 * so moving the rest is off until the coach publishes or discards them (audit 1 Dec 2026, P1). Every clock is the team's zone.
 */
export function PlanRun({ planId, title, version, body, draft, variant, start, zone, serverNow, edited = false, drills = null, scores = null, eventEnd = null, userId = null }: { planId: string; title: string; version: number; body: PlanBodyV2; draft?: PlanBodyV2; variant?: 'main' | 'rain'; start: Date; zone: string; serverNow: number; edited?: boolean; drills?: DrillSnapshot | null; /** Practice F5: the plan's scored drills, for the block under way. */ scores?: ChPlanScores | null; /** The practice's calendar end: Running late warns when the plan would run past it (R10). */ eventEnd?: Date | null; /** Who is signed in: scores kept on this phone with no signal are theirs (PRAC-5). */ userId?: string | null }) {
  const [now, setNow] = useState(serverNow);
  // Running late's sheet, with the block under way when it opened: a confirm a minute later moves that block.
  // It stays mounted after it closes, so the sheet leaves as sheets do; each opening (`n`) starts it fresh.
  const [late, setLate] = useState<{ mode: 'rest' | 'start'; index: number; n: number; open: boolean } | null>(null);
  const openLate = (mode: 'rest' | 'start', at: number) => setLate((l) => ({ mode, index: at, n: (l?.n ?? 0) + 1, open: true }));
  // PRAC-5: scores kept on this phone go out whenever Run is open and the signal is back, live or not, so one kept in the last
  // minutes still sends after practice.
  const keptKey = useKeptScoreSender(userId, planId);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    // A phone pocketed mid-practice comes back to the right block at once, not up to a minute later.
    const seen = () => {
      if (document.visibilityState === 'visible') tick();
    };
    tick();
    const t = setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', seen);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', seen);
    };
  }, []);
  const total = body.variants.main.blocks.reduce((n, b) => n + b.len, 0);
  const phase = runPhase(now, start, total);
  // MO-8: the clock also ticks at the next boundary, so the handoff into the next block (and W11's done line) lands on
  // the minute it happens. A boundary hours away is left to the 30-second tick.
  const boundary = phase === 'none' ? null : nextBoundary(body, start, now);
  useEffect(() => {
    if (boundary == null) return undefined;
    const wait = boundary - Date.now() + 50;
    if (wait > LEAD) return undefined;
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, wait));
    return () => clearTimeout(t);
  }, [boundary]);
  // PRAC-4 (owner pick A): the screen stays on while practice is live and Run is visible; it lets go when practice ends.
  const awake = useWakeLock(phase === 'live');
  // W11 (motion audit 2026-12-03): a practice that finishes on this screen says so once. Its done line fades in over the quick
  // beat with one success haptic; a practice already over when the screen opened (or a revisit) shows it still.
  const { from: wasPhase, seq: phaseSeq } = useChangedValue<RunPhase>(phase);
  const finished = phase === 'after' && phaseSeq > 0 && wasPhase === 'live';
  const doneLine = useRef<HTMLParagraphElement>(null);
  const reduced = useChReducedMotion();
  const finishedAt = useRef(0);
  useLayoutEffect(() => {
    if (!finished || finishedAt.current === phaseSeq) return undefined;
    finishedAt.current = phaseSeq;
    haptic('success');
    const el = doneLine.current;
    if (!el || reduced || chMotionModeNow() !== 'full' || typeof el.animate !== 'function') return undefined;
    const run = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_DUR_MS.quick, easing: `cubic-bezier(${CH_EASE_OUT.join(', ')})` });
    return () => run.cancel();
  }, [finished, phaseSeq, reduced]);
  if (phase === 'none') return null;
  const clock = (d: Date) => formatWith(d, { hour: 'numeric', minute: '2-digit', timeZone: zone });
  const end = new Date(start.getTime() + total * 60_000);
  const endsAt = clock(end);
  if (phase === 'after') {
    const done = doneWords(scores, body.players.length);
    return (
      <section id="run" className="ch-prc-run ch-prl-run" data-phase="after" aria-label="Run practice">
        <div className="ch-prc-run__card ch-prc-run__over">
          <h2 className="ch-prc-run__big">Practice is over</h2>
          <p ref={done ? undefined : doneLine} className="ch-num">
            Ended at {endsAt} · {runLength(total)}
          </p>
          {done && (
            <p ref={doneLine} className="ch-num">
              {done}
            </p>
          )}
        </div>
      </section>
    );
  }
  const rows = runRows(body, start, now);
  const blocks = body.variants.main.blocks;
  const index = currentBlockIndex(body, start, now);
  const startsAt = start.getTime() + blocks.slice(0, index).reduce((n, b) => n + b.len, 0) * 60_000;
  const block = blocks[index];
  const blockEnd = startsAt + (block?.len ?? 0) * 60_000;
  const nextEnd = Math.min(...rows.flatMap((r) => (r.now ? [r.now.end.getTime()] : [])));
  const inMin = Number.isFinite(nextEnd) ? Math.max(1, Math.ceil((nextEnd - now) / 60_000)) : null;
  const rotating = block?.kind === 'stations';
  const shiftable = shiftOffered(phase, now, start, total);
  const groupClock = (d: Date) => clock(d).replace(/\s?[AP]M$/, '');
  const drill = frozenDrillName(block, drills);
  const nextBlock = blocks[index + 1];
  // The column's clock, as the sheet prints it: no AM or PM. The end of practice says the period once.
  const rest = restOfPractice(body, start, phase === 'before' ? -1 : index, (d) => clock(d).replace(/\s?[AP]M$/, ''));
  const until = Math.max(1, Math.ceil((start.getTime() - now) / 60_000));
  const left = block ? Math.max(0, Math.min(1, (blockEnd - now) / ((block.len || 1) * 60_000))) : 0;
  return (
    <section id="run" className="ch-prc-run ch-prl-run" data-phase={phase} aria-label="Run practice">
      <div className="ch-prc-run__card ch-prl-card">
        {phase === 'before' ? (
          <div className="ch-prc-run__now" data-ch="run-before">
            <div className="ch-prc-run__what">
              <h2 className="ch-prc-run__big ch-num">Starts in {runLength(until)}</h2>
              <p className="ch-num">
                {clock(start)} · First, {block?.title}
                {block && 'place' in block && block.place ? ` at ${block.place}` : ''}
              </p>
            </div>
          </div>
        ) : (
          <div className="ch-prc-run__now" data-ch="run-live">
            <div className="ch-prc-run__what">
              <h2 className="ch-sr-only">Now</h2>
              {/* MO-8 (motion 3 Dec 2026, CH-13640): when a block ends the next one rises into Now (ui/Swap, settle, keyed on the
                  block): the old copy leaves over the quick beat and the new one rises 6 px over the base beat. A shift
                  keeps the block, so its new times change in place. No haptic. */}
              <Swap swapKey={block?.id ?? 'none'} className="ch-prc-run__swap">
                <b className="ch-prc-run__big">{block?.title}</b>
                <p className="ch-num">
                  {clock(new Date(startsAt))} to {clock(new Date(blockEnd))}
                  {drill ? ` · ${drill}` : ''}
                </p>
              </Swap>
            </div>
            {inMin !== null && (
              <p className="ch-prc-run__clock">
                {/* Said once to a screen reader: "Rotate in 12 min". The figure is drawn big for a glance from arm's length. */}
                <span className="ch-sr-only">
                  {rotating ? 'Rotate' : 'Next'} in {inMin} min
                </span>
                <b className="ch-num" aria-hidden="true">
                  {inMin}
                </b>
                <span aria-hidden="true">{rotating ? 'min to rotate' : 'min left'}</span>
              </p>
            )}
            <span className="ch-prc-run__bar" aria-hidden="true">
              {/* The time left in the block, by scaleX from the leading edge (motion audit 2026-12-03, F6), never a width. */}
              <i style={{ transform: `scaleX(${Math.round(left * 1000) / 1000})`, transformOrigin: 'left' }} />
            </span>
            {awake && (
              <p className="ch-prl-awake" data-ch="run-awake">
                Screen stays on during practice
              </p>
            )}
          </div>
        )}
        <ul className="ch-prc-run__groups">
          {rows.map((r) => {
            // PRAC-10: each group is one sentence to VoiceOver ("Group A, Lag ladder, until 2:50, then Gate drill") and, at the largest
            // text sizes, on screen: the disc and two lines. The columns below are what the usual sizes draw.
            const said = groupSentence(r, phase, groupClock);
            return (
              <li key={r.id} data-ch="run-group">
                <span className="ch-sr-only">{`${said.who}, ${r.now?.place ?? 'Done'}, ${said.line}`}</span>
                {r.letter ? (
                  <i className={`ch-prc-disc g-${r.letter}`} aria-hidden="true">
                    {r.letter}
                  </i>
                ) : (
                  <span aria-hidden="true" />
                )}
                <span className="ch-prl-cols" aria-hidden="true">
                  <b>{r.now?.place ?? 'Done'}</b>
                  {r.now && <small className="ch-num">{phase === 'before' ? `First, from ${clock(r.now.start)}` : `Now, until ${clock(r.now.end)}`}</small>}
                  {!r.now && <small>For today</small>}
                </span>
                <span className="ch-prl-cols" aria-hidden="true">
                  {r.next && (
                    <>
                      <b>{r.next.place}</b>
                      {/* The next stop starts as this one ends: the clock is said once, on Now. A gap between them is the only time Next has its own. */}
                      <small className="ch-num">{r.now && r.next.start.getTime() !== r.now.end.getTime() ? `Next, ${clock(r.next.start)}` : 'Next'}</small>
                    </>
                  )}
                </span>
                <span className="ch-prl-line" aria-hidden="true">
                  <b>{r.now?.place ?? 'Done'}</b>
                  <small className="ch-num">{said.line}</small>
                </span>
              </li>
            );
          })}
        </ul>
        {phase === 'live' && nextBlock && (
          <Swap swapKey={nextBlock.id}>
            <p className="ch-prc-run__then ch-num">
              <span>Then {clock(new Date(blockEnd))}</span>
              <b>{nextBlock.title}</b>
              <span>{runLength(nextBlock.len)}</span>
            </p>
          </Swap>
        )}
        {phase === 'live' && scores && <RunScores planId={planId} blockId={blocks[index]?.id} drills={scores.drills} results={scores.results} players={body.players.flatMap((id) => (scores.names[id] ? [{ id, name: scores.names[id]! }] : []))} userId={userId} preview={planId === 'preview'} endsAt={end.getTime()} keptKey={keptKey} />}
        {/* PRAC-2: one key that opens Running late. Live, it moves the rest (held while edits are unpublished, R13); before the
            start it moves the start, which saves no plan and so is never held. */}
        {shiftable === 'rest' && (
          <div className="ch-prc-run__a" role="group" aria-label="Move the rest of practice">
            <span>Running late or early?</span>
            <Button data-ctl="CTL-P017-035" disabled={edited} onClick={() => openLate('rest', index)}>
              Move the rest
            </Button>
          </div>
        )}
        {shiftable === 'start' && (
          <div className="ch-prc-run__a" role="group" aria-label="Move the start">
            <span className="ch-num">Starts {clock(start)}</span>
            <Button data-ctl="CTL-P017-036" onClick={() => openLate('start', 0)}>
              Move the start
            </Button>
          </div>
        )}
        {shiftable === 'rest' && edited && <p className="ch-prc-note" data-ch="run-shift-held">Publish or discard your edits to move the rest of practice.</p>}
      </div>
      <div className="ch-prc-run__rest" role="group" aria-labelledby="ch-prc-run-rest">
        <header className="ch-prc-run__h">
          <h2 id="ch-prc-run-rest">{phase === 'before' ? 'Today' : 'Up next'}</h2>
          {/* PRAC-9: after a move the end is washed once, so the new end is seen without reading for it. */}
          <RunEnds value={endsAt}>Ends {endsAt}</RunEnds>
        </header>
        {rest.length > 0 ? (
          <ol className="ch-prc-next__rows">
            {/* MO-8: the block that moved into Now leaves Up next (ListPresence: it shrinks to .96 and fades over the quick
                beat while the rows below close up over the base beat), so the row that left is the one now in Now. */}
            <ListPresence>
              {rest.map((r) => (
                <PresenceRow as="li" key={r.id}>
                  {/* PRAC-9: a time a move changed rolls its changed digits; one it didn't stays still. */}
                  <RunTime value={r.time} />
                  <b>{r.title}</b>
                  <span className="ch-num">{r.line}</span>
                </PresenceRow>
              ))}
            </ListPresence>
          </ol>
        ) : (
          <p className="ch-prc-none">This is the last block.</p>
        )}
      </div>
      {late && (
        <RunningLate key={late.n} open={late.open} onClose={() => setLate((l) => (l ? { ...l, open: false } : l))} mode={late.mode} planId={planId} title={title} version={version} body={body} draft={draft} variant={variant} start={start} index={late.index} eventEnd={eventEnd} zone={zone} now={now} />
      )}
    </section>
  );
}
