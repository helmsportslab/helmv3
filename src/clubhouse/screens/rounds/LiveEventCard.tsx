'use client';

import { useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { LIVE_COPY, LIVE_ROUTE } from '../../live/copy';
import { feedProblem } from '../../live/FreshnessChip';
import { groupLanes, nextHole, orderedHoles, thruText, toParText, toParWords, type LiveLane, type LiveSnapshot } from '../../live/model';
import { useLiveRounds } from '../../live/use-live-rounds';
import { useChangedValue } from '../../lib/changed-value';
import { firstName } from '../../lib/names';
import { plural } from '../../lib/plural';
import { useNow } from '../../lib/use-now';
import { holeLabel } from '../../data/hole-label';
import { Avatar } from '../../ui/Avatar';
import { Tile } from '../../ui/Tile';
import { LiveReadFailed } from '../home/LiveNowCard';
import { liveReadFailed } from '../home/model';
import { CardSub } from './EventBoard';
import '../../styles/live.css';

/**
 * The live round on Team rounds (approved design A, 31 Dec 2026): the event in progress as a white card above the latest event,
 * with "Live · Round 1 of 2" and its dot (it pulses 3 times and rests) at the head's end. One row per player on the course, each
 * opening that player on Live: on desktop hole by hole, on the phone their last five holes; the event's name opens Live. It reads
 * the page's LiveSnapshot and keeps it current like the live band did (`useLiveRounds`); a failed read still says so (CH-2222
 * when there is nothing to show, CH-16604 beside the course when lanes are kept from before).
 */

/** Rows before "See all": a team can have the whole squad out. */
const ROWS = { phone: 6, desk: 8 } as const;

/**
 * The lanes on the card: on the course in a tournament or qualifier round (practice rounds have no event), by to par. A lane not
 * heard from for 90 minutes is off it, as on Home and Live (`groupLanes`), so a phone that died isn't "on the course" all day (RND-C38).
 */
export function liveEventLanes(snapshot: LiveSnapshot, now: number, scope?: string | null): LiveLane[] {
  const inScope = snapshot.lanes.filter((l) => l.phase === 'on_course' && l.roundType !== 'practice' && (scope == null || liveLaneScope(l) === scope));
  return groupLanes(inScope, now, 'to_par').onCourse;
}

/**
 * Where the event stands. A tournament: the team's score, its four best rounds on the course so far, with the holes those four are
 * through ("team +1 counting four, thru 9 to 16"). A qualifier has no team score, so it names the low score still out there. Otherwise
 * how many are playing.
 */
export function liveLine(lanes: readonly LiveLane[], kind: 'tournament' | 'qualifier'): string {
  const scored = lanes.filter((l) => l.toPar != null).sort((a, b) => a.toPar! - b.toPar!);
  const playing = `${plural(lanes.length, 'player')} on the course`;
  if (kind === 'qualifier') {
    if (lanes.length < 2 || !scored.length) return playing;
    const low = scored.filter((l) => l.toPar === scored[0]!.toPar);
    const who = low.length > 2 ? `${plural(low.length, 'player')} tied` : low.map((l) => firstName(l.name)).join(' and ');
    return `Low on the course: ${who}, ${toParText(low[0]!.toPar)}`;
  }
  if (scored.length < 4) return playing;
  const four = scored.slice(0, 4);
  const thru = four.map((l) => l.thru);
  const [from, to] = [Math.min(...thru), Math.max(...thru)];
  return `team ${toParText(four.reduce((a, l) => a + l.toPar!, 0))} counting four, thru ${from === to ? from : `${from} to ${to}`}`;
}

/** Which event card a lane belongs on: its qualifier's id, or "tournament" (a lane carries no tournament id, so tournaments share one). */
export function liveLaneScope(l: Pick<LiveLane, 'qualifierId' | 'roundType'>): string {
  return l.qualifierId ?? 'tournament';
}

export function LiveEventCard({
  initial,
  latest,
  onShown,
  phone,
  frozen = false,
  now: givenNow,
  scope,
  eventName,
  eventKind,
  course,
  round,
  rounds,
}: {
  initial: LiveSnapshot;
  /** What an earlier card's feed last showed, when that is newer than `initial`: a card drawn again starts from it. */
  latest?: LiveSnapshot;
  /** Told each update the feed puts on screen, so the page keeps or drops the card by the same lanes the card draws. */
  onShown?: (snapshot: LiveSnapshot) => void;
  phone: boolean;
  /** The preview and the tests: no feed, the snapshot as given. */
  frozen?: boolean;
  /** The clock the lanes are read against (epoch ms); omitted, the card's own. */
  now?: number;
  /** Only this event's lanes (`liveLaneScope`); omitted: every lane on the course. */
  scope?: string | null;
  /** The event's name when the page knows it; else the tracked tournament's. */
  eventName?: string | null;
  eventKind?: 'tournament' | 'qualifier' | null;
  course?: string | null;
  /** Which round is on the course, and how many the event has (null: unknown, "Round 1" alone). */
  round?: number | null;
  rounds?: number | null;
}) {
  // Read once, as the card is drawn: `latest` moves with this card's own feed, and handing it back would end the pulse.
  const [begun] = useState({ initial, from: latest ?? initial });
  const live = useLiveRounds({ initial: initial === begun.initial ? begun.from : initial, role: 'coach', frozen, onShown });
  // A new score posting restarts the pulse (a new key); the first paint pulses too. .ch-pulse stops by itself.
  const beat = Math.max(0, ...[...live.changes.values()].map((c) => c.n));
  const { seq: pulse } = useChangedValue(beat, { equals: (was, next) => next <= was });

  const ticking = useNow();
  // The snapshot's own time until the clock is known: the server's render and the first one here agree.
  const readAt = Date.parse(live.snapshot.fetchedAt);
  const now = givenNow ?? (frozen ? readAt : (ticking?.getTime() ?? readAt));
  const lanes = liveEventLanes(live.snapshot, now, scope);
  const failed = liveReadFailed(live, frozen);
  if (!lanes.length) return failed ? <LiveReadFailed onRetry={live.refresh} /> : null;

  const problem = feedProblem(failed && live.feed !== 'offline' ? 'paused' : live.feed);
  const first = lanes[0]!;
  const kind = eventKind ?? (first.roundType === 'qualifier' ? 'qualifier' : 'tournament');
  const name = eventName ?? live.snapshot.events[0]?.name ?? (kind === 'qualifier' ? 'Qualifier' : 'Tournament');
  const where = course ?? first.courseName;
  // A qualifier lane knows its round; a tournament's is the page's (the rounds the event already has, plus this one).
  const tagged = lanes.map((l) => l.qualifierRound).filter((n): n is number => n != null);
  const no = tagged.length ? Math.max(...tagged) : (round ?? 1);
  const limit = phone ? ROWS.phone : ROWS.desk;
  const shown = lanes.slice(0, limit);

  const holes = Math.max(9, ...shown.map((l) => l.holesPlanned));

  return (
    <Tile
      flush
      list
      rank="lead"
      className={'ch-trl-card ch-trl-live' + (phone ? '' : ' is-desk')}
      title={
        <Link data-ctl="CTL-P011-242" prefetch={false} href={LIVE_ROUTE} className="ch-trl-name">
          {name}
        </Link>
      }
      action={
        <span className="ch-trl-livenow ch-num" data-ch-code="CH-11932">
          <i key={pulse} className="ch-trl-livedot ch-pulse" aria-hidden="true" />
          Live · Round {no}
          {rounds ? ` of ${rounds}` : ''}
        </span>
      }
    >
      <CardSub>
        <span data-ch-code="CH-11933">
          {where ? `${where}, ` : ''}
          {liveLine(lanes, kind)}.
        </span>{' '}
        <span role="status" data-ch-code={problem ? problem.code : 'CH-11934'}>
          {problem ? problem.text : 'Updates as each hole is posted'}
        </span>
        <span className="ch-sr-only">, {kind}</span>
      </CardSub>
      {!phone && (
        <div className="ch-trl-lane is-head" style={{ '--ch-trl-holes': holes } as CSSProperties} aria-hidden="true">
          <span>Player</span>
          <span />
          {Array.from({ length: holes }, (_, i) => (
            <span key={i} className="ch-trl-lane__h">
              {i + 1}
            </span>
          ))}
          <span className="ch-trl-lane__par">To par</span>
        </div>
      )}
      <ul className="ch-trl-lanes" aria-label={`${name}, players on the course`}>
        {shown.map((l) => (
          <li key={l.roundId} data-rf-row="">
            <Link data-ctl="CTL-P011-194" prefetch={false} href={`${LIVE_ROUTE}?player=${encodeURIComponent(l.playerId)}`} className="ch-trl-lane" style={{ '--ch-trl-holes': holes } as CSSProperties}>
              <span className="ch-trl-lane__who">
                <Avatar name={l.name} id={l.playerId} size="sm" />
                <b className="ch-trl-lane__nm">{l.name}</b>{' '}
                {phone && <span className="ch-trl-lane__thru ch-num">{thruText(l)}</span>}
              </span>{' '}
              {phone ? (
                <LastHoles lane={l} />
              ) : (
                <>
                  <span className="ch-trl-lane__thru ch-num">{thruText(l)}</span> <LaneHoles lane={l} holes={holes} />
                </>
              )}
              <span className={'ch-trl-lane__par ch-num' + (l.toPar != null && l.toPar < 0 ? ' is-under' : '')}>
                <span aria-hidden="true">{toParText(l.toPar)}</span>
                <span className="ch-sr-only">{toParWords(l.toPar)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {lanes.length > limit && (
        <div className="ch-trl-foot">
          <Link data-ctl="CTL-P011-190" prefetch={false} href={LIVE_ROUTE} className="ch-trl-more" data-ch-code="CH-16606" data-rf-row="">
            {LIVE_COPY.seeAll(lanes.length)}
          </Link>
        </div>
      )}
    </Tile>
  );
}

/** The holes a round of nine on the back is saved as are its places 1 to 9, so the columns line up either way. */
const placeOf = (lane: LiveLane, n: number) => (lane.holesPlanned === 9 && n > 9 ? n - 9 : n);
const holeTone = (score: number, par: number | null) => (par == null || score === par ? '' : score < par ? ' is-under' : ' is-over');

/** Desktop: one cell per hole, by its number; the hole the player is on is an empty ring. For the eye: the row says thru and to par. */
function LaneHoles({ lane, holes }: { lane: LiveLane; holes: number }) {
  const byPlace = new Map(orderedHoles(lane).map((h) => [placeOf(lane, h.n), h]));
  const next = nextHole(lane)?.hole ?? null;
  return (
    <>
      {Array.from({ length: holes }, (_, i) => {
        const h = byPlace.get(i + 1);
        const tone = h?.score != null ? holeTone(h.score, h.par) : h != null && h.n === next ? ' is-next' : '';
        return (
          <span key={i} className={'ch-trl-lane__h ch-num' + tone} aria-hidden="true">
            {h?.score}
          </span>
        );
      })}
    </>
  );
}

/** Phone: the last five holes played, oldest first, under par and over par told apart by shape as well as color. */
function LastHoles({ lane }: { lane: LiveLane }) {
  const last = orderedHoles(lane).filter((h) => h.score != null).slice(-5);
  return (
    <span className="ch-trl-lane__last" aria-hidden="true">
      {last.map((h) => (
        <i key={h.n} className={'ch-trl-pip' + holeTone(h.score!, h.par)} title={`Hole ${holeLabel(h.n)}`} />
      ))}
    </span>
  );
}
