'use client';

import Link from 'next/link';
import { RotateCw } from 'lucide-react';
import { LIVE_COPY, LIVE_ROUTE } from '../../live/copy';
import { feedProblem } from '../../live/FreshnessChip';
import { sortLanes, thruText, toParText, type LiveLane, type LiveSnapshot } from '../../live/model';
import { useLiveRounds } from '../../live/use-live-rounds';
import { useChangedValue } from '../../lib/changed-value';
import { firstName } from '../../lib/names';
import { plural } from '../../lib/plural';
import { Icon } from '../../ui/Icon';
import { LiveReadFailed } from '../home/LiveNowCard';
import { liveReadFailed } from '../home/model';
import '../../styles/live.css';

/**
 * The live round on Team rounds (RD-004): the event in progress as a green feature card in the feature slot. Kicker with a
 * dot that pulses 3 times and rests ("Live · Round 1 of 2"), the type pill, the event name, "course · 5 players on the course",
 * one row per player on the course (first name, "thru 14", to par), then "Updates as each hole is posted". It reads the page's
 * LiveSnapshot and keeps it current like the live band did (`useLiveRounds`); a failed read still says so (CH-2222 when there
 * is nothing to show, CH-16604 on the foot when lanes are kept from before).
 */

/** Rows before "See all": a team can have the whole squad out. */
const ROWS = { phone: 6, desk: 8 } as const;

/** The lanes on the card: on the course in a tournament or qualifier round (practice rounds have no event), by to par. */
export function liveEventLanes(snapshot: LiveSnapshot, scope?: string | null): LiveLane[] {
  return sortLanes(
    snapshot.lanes.filter((l) => l.phase === 'on_course' && l.roundType !== 'practice' && (scope == null || liveLaneScope(l) === scope)),
    'to_par',
  );
}

/** Which event card a lane belongs on: its qualifier's id, or "tournament" (a lane carries no tournament id, so tournaments share one). */
export function liveLaneScope(l: Pick<LiveLane, 'qualifierId' | 'roundType'>): string {
  return l.qualifierId ?? 'tournament';
}

export function LiveEventCard({
  initial,
  phone,
  frozen = false,
  scope,
  eventName,
  eventKind,
  course,
  round,
  rounds,
}: {
  initial: LiveSnapshot;
  phone: boolean;
  /** The preview and the tests: no feed, the snapshot as given. */
  frozen?: boolean;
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
  const live = useLiveRounds({ initial, role: 'coach', frozen });
  // A new score posting restarts the pulse (a new key); the first paint pulses too. .ch-pulse stops by itself.
  const beat = Math.max(0, ...[...live.changes.values()].map((c) => c.n));
  const { seq: pulse } = useChangedValue(beat, { equals: (was, next) => next <= was });

  const lanes = liveEventLanes(live.snapshot, scope);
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
  // The design's line: the team's score is its four best rounds on the course so far ("team +1 counting four"); under four players there is no such score.
  const scored = lanes.filter((l) => l.toPar != null).map((l) => l.toPar as number).sort((a, b) => a - b);
  const counting = scored.length >= 4 ? scored.slice(0, 4).reduce((a, b) => a + b, 0) : null;

  return (
    <section className={'ch-feat ch-trb-feat ch-trb-live' + (phone ? '' : ' is-desk')} aria-label={`${name}, live`}>
      <span className="ch-feat__k">
        <span className="ch-feat__kicker" data-ch-code="CH-11932">
          <span key={pulse} className="ch-trb-livedot ch-pulse" aria-hidden="true" />
          Live · Round {no}
          {rounds ? ` of ${rounds}` : ''}
        </span>
        <span className="ch-feat__chip">{kind === 'qualifier' ? 'Qualifier' : 'Tournament'}</span>
      </span>
      <h2 className="ch-feat__title ch-trb-ft">{name}</h2>
      <span className="ch-feat__line" data-ch-code="CH-11933">
        {where ? `${where} · ` : ''}
        {counting != null ? `team ${toParText(counting)} counting four` : `${plural(lanes.length, 'player')} on the course`}
      </span>
      <ul className="ch-trb-lanes" aria-label={`${name}, players on the course`}>
        {shown.map((l) => (
          <li key={l.roundId} className="ch-trb-lane">
            <b className="ch-trb-lane__nm">{phone ? firstName(l.name) : l.name}</b>
            <span className="ch-trb-lane__thru ch-num">{thruText(l)}</span>
            <span className={'ch-trb-lane__par ch-num' + (l.toPar != null && l.toPar < 0 ? ' is-under' : '')}>{toParText(l.toPar)}</span>
          </li>
        ))}
      </ul>
      {lanes.length > limit && (
        <Link data-ctl="CTL-P011-190" prefetch={false} href={LIVE_ROUTE} className="ch-trb-lanemore" data-ch-code="CH-16606">
          {LIVE_COPY.seeAll(lanes.length)}
        </Link>
      )}
      <div className="ch-feat__foot ch-trb-livefoot" role="status" data-ch-code={problem ? problem.code : 'CH-11934'}>
        <Icon icon={RotateCw} size={14} />
        <span>{problem ? problem.text : 'Updates as each hole is posted'}</span>
      </div>
    </section>
  );
}
