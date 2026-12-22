'use client';

import { useEffect, useMemo, useState } from 'react';
import { OWN_COPY } from '../../live/copy';
import { feedProblem } from '../../live/FreshnessChip';
import { holeKind, isOnCourse, laneFreshness, nextHole, orderedHoles, thruText, toParText, toParWords, type HoleKind, type LiveLane, type LiveSnapshot } from '../../live/model';
import { useLiveRounds } from '../../live/use-live-rounds';
import { formatSigned } from '../../lib/format';
import { useNow } from '../../lib/use-now';
import { rebuiltHref } from '../../shell/nav';
import { Button } from '../../ui/Button';
import { NoData } from '../../ui/NoData';
import type { OwnLegs } from '../../data/live-rounds';
import type { ChUnfinishedRound } from '../../data/rounds-shape';
import { shortDay } from '../rounds/parts';
import { LiveReadFailed } from './LiveNowCard';
import { liveReadFailed } from './model';
import '../../styles/live.css';

/** How old this device's copy of a round can be and still be offered back as the round in progress. */
const DEVICE_ROUND_MS = 12 * 60 * 60 * 1000;

/**
 * The round this device holds in progress for the player, from round entry's own emergency copy (emergency-save.ts:
 * written as shots are entered, cleared as the server takes them): its id, or null. Only an in-progress round with an id
 * the continue page can open, saved in the last 12 hours, and not one waiting to be submitted (Rounds' recovery has those).
 * Read only when the live read failed, and loaded then, so Home's bundle doesn't carry round entry's storage.
 */
export async function deviceRoundInProgress(playerId: string, now: number): Promise<string | null> {
  try {
    const { loadLatestEmergencySave } = await import('@/lib/utils/emergency-save');
    const copy = loadLatestEmergencySave(playerId);
    if (!copy?.roundId || copy.submissionIntent || now - copy.timestamp > DEVICE_ROUND_MS) return null;
    return copy.roundId;
  } catch {
    return null;
  }
}

/** What a bead means, for the one sentence that stands in for the marks (they are hidden from a screen reader). */
const KIND_WORDS: Record<HoleKind, string> = { eagle: 'eagle or better', birdie: 'birdie', par: 'par', bogey: 'bogey', double: 'double bogey or worse', unplayed: 'not played', unknown: 'played' };

/** The last three holes with a score, in the order the round is played. */
export function lastHoles(lane: Pick<LiveLane, 'holesPlanned' | 'startPosition' | 'holes'>, count = 3) {
  return orderedHoles(lane)
    .filter((h) => h.score != null)
    .slice(-count);
}

/**
 * The player's own live card (4.4): shown on Home while they have a round in progress, of any type. To-par, how far
 * through, the last three holes, the next hole, and Resume round. For a practice round the strokes gained by leg
 * come from the shots so far. A qualifier or a tournament shows none (owner call 2: no strokes gained on a live
 * competitive round). Its data (`toPar`, `thru`, the last holes, the next hole) is the Lock Screen contract (8.18).
 *
 * A live read that failed is never no card. With the round on screen from before, it stays, with "Can’t refresh right
 * now" (CH-16604). With nothing on screen: when this device still holds a round in progress (deviceRoundInProgress), the
 * card says the live score didn't load and keeps Resume round (CH-2226); otherwise "Live rounds didn’t load" with Try
 * again (CH-2222), the one line for the teammates' card too (TeammatesLiveCard draws nothing then). With teammates
 * still on screen, their card says it can't refresh, and this one draws nothing.
 *
 * `openRound` (home-02) is the round not posted yet, whatever its age: it keeps this place until it is posted or discarded, so a
 * finished round can't drop off Home after a day. The round being played comes first; there is never a second card. An own lane
 * from an earlier day that has gone quiet is that same saved round, so it is drawn as one and not as "in progress".
 */
export function OwnLiveCard({
  initial,
  playerId,
  legs,
  openRound,
  held,
  today,
  frozen = false,
  now: frozenNow,
}: {
  initial: LiveSnapshot;
  playerId: string;
  legs?: OwnLegs | null;
  /** The round not posted yet (ChPlayerHome.openRound). Undefined: it wasn't read, and the live lanes alone decide. */
  openRound?: ChUnfinishedRound | null;
  /** Finished rounds whose course and day already has a posted one (ChPlayerHome.heldRounds): never offered Post round. */
  held?: readonly string[];
  /** The team's today (yyyy-mm-dd). */
  today?: string;
  frozen?: boolean;
  /** The preview and the tests: a fixed clock (epoch ms). */
  now?: number;
}) {
  const live = useLiveRounds({ initial, role: 'player', playerId, frozen });
  const ticking = useNow();
  const now = frozenNow ?? ticking?.getTime() ?? null;
  const saved = (l: LiveLane) => openRound !== undefined && today != null && l.roundDate < today && (now == null || laneFreshness(l, now).kind === 'gone');
  const lane = live.lanes.find((l) => l.playerId === playerId && (l.phase === 'on_course' || l.phase === 'finished') && !saved(l)) ?? null;
  const href = lane ? rebuiltHref(`/golf/dashboard/rounds/continue/${lane.roundId}`, 'player') : null;
  const recent = useMemo(() => (lane ? lastHoles(lane) : []), [lane]);
  const failed = liveReadFailed(live, frozen);
  // The device's own copy, read in the browser after paint, only while the read has failed and no lane is on screen.
  const [deviceRound, setDeviceRound] = useState<string | null>(null);
  const looking = failed && !lane;
  useEffect(() => {
    if (!looking) {
      setDeviceRound(null);
      return;
    }
    let alive = true;
    void deviceRoundInProgress(playerId, Date.now()).then((id) => {
      if (alive) setDeviceRound(id);
    });
    return () => {
      alive = false;
    };
  }, [looking, playerId]);
  if (!lane || !href) {
    // The live read can know first that the round was posted or stopped; a refresh of Home then drops it too.
    const over = live.lanes.some((l) => l.roundId === openRound?.id && (l.phase === 'posted' || l.phase === 'stopped'));
    const kept = openRound && !over ? <OpenRoundCard round={openRound} /> : null;
    if (!failed) return kept;
    const resume = deviceRound ? rebuiltHref(`/golf/dashboard/rounds/continue/${deviceRound}`, 'player') : null;
    // Teammates kept on screen carry "Can’t refresh right now" in their own card (TeammatesLiveCard): no second line here.
    const matesShown = now != null && live.lanes.some((l) => l.playerId !== playerId && l.share === 'team' && isOnCourse(l, now));
    if (kept || !resume) {
      return (
        <>
          {kept}
          {!matesShown && <LiveReadFailed onRetry={live.refresh} />}
        </>
      );
    }
    return (
      <section className="ch-lv-own" aria-labelledby="ch-lv-own-title">
        <h2 id="ch-lv-own-title" className="ch-lv-own__title" data-ch-code="CH-16680">
          {OWN_COPY.title}
        </h2>
        <p className="ch-lv-note" data-tone="warn" role="status" data-ch-code="CH-2226">
          Your live score didn’t load. This device still has your round.
        </p>
        <ResumeRound to={resume} />
      </section>
    );
  }
  const problem = failed ? feedProblem(live.feed === 'offline' ? 'offline' : 'paused') : null;

  const next = nextHole(lane);
  const f = now == null ? { kind: 'fresh' as const } : laneFreshness(lane, now);
  const minutes = now == null ? null : Math.max(0, Math.floor((now - Date.parse(lane.heardAt)) / 60_000));
  const showLegs = lane.roundType === 'practice' && legs != null;
  const done = lane.phase === 'finished' && !held?.includes(lane.roundId);
  const marks = recent.map((h) => `hole ${h.n}, ${KIND_WORDS[holeKind(h.score, h.par)]}`).join('; ');

  return (
    <section className="ch-lv-own" aria-labelledby="ch-lv-own-title">
      <h2 id="ch-lv-own-title" className="ch-lv-own__title" data-ch-code={done ? 'CH-16686' : 'CH-16680'}>
        {done ? OWN_COPY.ready : OWN_COPY.title}
      </h2>
      <div className="ch-lv-own__figure">
        <span className={'ch-lv-own__par ch-num' + (lane.toPar != null && lane.toPar < 0 ? ' is-under' : '')} role="img" aria-label={toParWords(lane.toPar)}>
          {toParText(lane.toPar)}
        </span>
        <span className="ch-lv-own__thru ch-num">{thruText(lane)}</span>
      </div>
      {recent.length > 0 && (
        <div className="ch-lv-own__marks" role="img" aria-label={`Last holes: ${marks}`}>
          {recent.map((h) => (
            <span key={h.n} className="ch-lv-own__mark" aria-hidden="true">
              <span className="ch-num">{h.n}</span>
              <span className="ch-lv-bead" data-kind={holeKind(h.score, h.par)} />
            </span>
          ))}
        </div>
      )}
      {next && (
        <p className="ch-lv-own__next ch-num" data-ch-code="CH-16681">
          {OWN_COPY.next(next.hole, next.par, next.yds)}
        </p>
      )}
      {problem && (
        <p className="ch-lv-note" data-tone="warn" role="status" data-ch-code={problem.code}>
          {problem.text}
        </p>
      )}
      {(f.kind === 'stale' || f.kind === 'quiet') && minutes != null && (
        <p className="ch-lv-note" data-tone="warn" data-ch-code="CH-16683">
          {OWN_COPY.lastSaved(minutes)}
        </p>
      )}
      {showLegs && (
        <dl className="ch-lv-own__legs">
          {(['tee', 'approach', 'short', 'putting'] as const).map((k) => (
            <div key={k}>
              <dt>{OWN_COPY.legs[k]}</dt>
              <dd className="ch-num">{legs[k] == null ? <NoData /> : formatSigned(legs[k])}</dd>
            </div>
          ))}
        </dl>
      )}
      <ResumeRound to={href} label={done ? OWN_COPY.post : OWN_COPY.resume} />
    </section>
  );
}

/** The round not posted yet, from the saved round: its course, its day, how many holes are in, and the one step left. */
function OpenRoundCard({ round }: { round: ChUnfinishedRound }) {
  const done = round.readyToSubmit;
  const to = rebuiltHref(`/golf/dashboard/rounds/continue/${round.id}`, 'player');
  if (!to) return null;
  return (
    <section className="ch-lv-own" aria-labelledby="ch-lv-own-title">
      <h2 id="ch-lv-own-title" className="ch-lv-own__title" data-ch-code={done ? 'CH-16686' : 'CH-16687'}>
        {done ? OWN_COPY.ready : OWN_COPY.unfinished}
      </h2>
      <div className="ch-lv-own__saved">
        <p className="ch-lv-own__course">{round.course}</p>
        <p className="ch-lv-own__meta ch-num" data-ch-code="CH-16688">
          {OWN_COPY.openMeta(shortDay(round.date), { scored: round.played.length, holes: round.holes, failed: round.holesError })}
        </p>
      </div>
      <ResumeRound to={to} label={done ? OWN_COPY.post : OWN_COPY.continue} />
    </section>
  );
}

/** The card's one action: round entry's continue page, for the round on screen, the saved one or the one on this device. */
function ResumeRound({ to, label = OWN_COPY.resume }: { to: string; label?: string }) {
  return (
    <Button data-ctl="CTL-P002-057" variant="primary" href={to} className="ch-lv-own__resume">
      {label}
    </Button>
  );
}
