'use client';

import { useRef, type CSSProperties } from 'react';
import { formatFixed } from '../../../lib/format';
import type { LiveLane } from '../../../live/model';
import type { ChQBoard, ChQStatus } from '../model';
import { onCourseNow, perRound, raceOf, type ChRaceDot } from './derive';
import { useTweenX } from './motion';
import '../../../styles/qualifier-board-v2.css';

/** A dot is 28 pt on a plot about 340 pt wide, over a 10-stroke axis: dots closer than this (in strokes) share a lane. */
const LANE_GAP = 0.9;
const TICKS = [-2, 0, 2, 4, 6, 8] as const;
const tick = (n: number) => (n === 0 ? 'E' : n > 0 ? `+${n}` : `−${Math.abs(n)}`);
const oneDecimal = (n: number) => formatFixed(Math.round(n * 10) / 10, 1);

/** Stack dots that would overlap into lanes, left to right, so every initial stays readable. */
export function lanesOf(dots: readonly ChRaceDot[]): Map<string, number> {
  const ends: number[] = [];
  const lane = new Map<string, number>();
  for (const d of [...dots].sort((a, b) => a.x - b.x)) {
    let i = ends.findIndex((end) => d.x - end >= LANE_GAP);
    if (i < 0) i = ends.length;
    ends[i] = d.x;
    lane.set(d.playerId, i);
  }
  return lane;
}

/**
 * SPEC §4, "Pace to the line": each scored player as an initials dot on an average-to-par-a-round axis, the score line
 * dashed in brass and the area past the travel cut shaded. A player with a round on the course now wears a mint dot.
 * Hidden until two players have posted. The plot is for the eye; the list under it carries the same figures for a screen
 * reader.
 */
export function BoardV2Race({ board, status, lanes, qualifierId, now }: { board: Pick<ChQBoard, 'rows' | 'topScore' | 'squad'>; status: ChQStatus; lanes: readonly LiveLane[]; qualifierId: string; now: number | null }) {
  const liveIds = new Set(status === 'completed' || now == null ? [] : onCourseNow(lanes, qualifierId, now).map((l) => l.playerId));
  const race = raceOf(board, liveIds);
  const plot = useRef<HTMLDivElement | null>(null);
  // MOTION.md: a re-read glides each dot from where it stood to its new average.
  useTweenX(plot, '.ch-qv2-race__dot', race.dots.map((d) => `${d.playerId}:${d.x}`).join('|'));
  if (race.dots.length < 2) return null;
  const span = race.axis.max - race.axis.min;
  const pct = (x: number) => ((x - race.axis.min) / span) * 100;
  const lane = lanesOf(race.dots);
  const rows = Math.max(...lane.values()) + 1;
  const cut = race.travelCut ?? race.scoreLine;
  const initials = new Map(race.dots.map((d) => [d.playerId, d.initials]));
  return (
    <section className="ch-qv2-race ch-br-frame" aria-label="Pace to the line">
      <header className="ch-qv2-race__h">
        <b>Pace to the line</b>
        <span>Average to par a round</span>
      </header>
      <div ref={plot} className="ch-qv2-race__plot" style={{ '--ch-qv2-rows': rows } as CSSProperties} aria-hidden="true">
        {race.scoreLine != null && <span className="ch-qv2-race__in" style={{ width: `calc(${pct(race.scoreLine)}% + var(--ch-space-4))` }} />}
        {cut != null && race.scoreLine != null && cut > race.scoreLine && <span className="ch-qv2-race__bub" style={{ left: `${pct(race.scoreLine)}%`, width: `${pct(cut) - pct(race.scoreLine)}%` }} />}
        {cut != null && race.scoreLine != null && <span className="ch-qv2-race__shade" style={{ left: `${pct(cut)}%` }} />}
        {race.scoreLine != null && <span className="ch-qv2-race__line" style={{ left: `${pct(race.scoreLine)}%` }} />}
        {race.dots.map((d) => (
          <span key={d.playerId} className="ch-qv2-race__dot" data-player-id={d.playerId} data-zone={d.zone} data-live={d.live || undefined} style={{ left: `${pct(d.x)}%`, bottom: `calc(4px + ${lane.get(d.playerId)!} * var(--ch-qv2-lane))` }}>
            {d.initials}
          </span>
        ))}
      </div>
      <div className="ch-qv2-race__axis" aria-hidden="true">
        {TICKS.map((t) => (
          <span key={t} style={{ left: `${pct(t)}%` }}>
            {tick(t)}
          </span>
        ))}
      </div>
      <details className="ch-qf-key ch-num">
        <summary data-ctl="CTL-P009-087">Players and averages</summary>
        <ul>
          {board.rows.map((r) => {
            const x = perRound(r);
            return x == null ? null : (
              <li key={r.playerId}>
                {initials.get(r.playerId)} · {r.name}, average {oneDecimal(x)} a round{liveIds.has(r.playerId) ? ', on the course now' : ''}
              </li>
            );
          })}
          {race.scoreLine != null && <li>Score line at {oneDecimal(race.scoreLine)} a round</li>}
        </ul>
      </details>
    </section>
  );
}
