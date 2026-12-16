'use client';

import { Fragment, type ReactNode } from 'react';
import { ENTRY_OUT_LABEL } from '@/lib/golf/qualifier-adjustments';
import { Avatar } from '../../../ui/Avatar';
import { PlayerPeek } from '../../../ui/PlayerPeek';
import { formatToPar } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';
import { chTrail } from '../../../lib/track';
import type { LiveLane } from '../../../live/model';
import type { ChQDetailCore } from '../../../data/qualifiers';
import { CrossWash, RankChip } from '../RankChip';
import { lineCrossing } from '../rank-slide';
import { RankSlot } from '../RankSlot';
import { plural, type ChQBoard, type ChQRow, type ChQStatus } from '../model';
import { qualifierPeek } from '../parts';
import { cutLine, gapToLine, onCourseNow, roundDots, zonesOf, type ChSegment, type ChZone } from './derive';
import '../../../styles/qualifier-board-v2.css';

/** SPEC §6: bold names inside a cut line's sentence. */
function Segments({ parts }: { parts: ChSegment[] }) {
  return (
    <>
      {parts.map((p, i) => (p.bold ? <b key={i}>{p.text}</b> : <Fragment key={i}>{p.text}</Fragment>))}
    </>
  );
}

/** The dashed line between two zones that count (SPEC §6): the score line between Inside and what follows, the travel cut after the bubble. */
export function cutBetween(board: Pick<ChQBoard, 'rows' | 'topScore' | 'squad'>, status: ChQStatus, above: ChZone, below: ChZone | undefined): ChSegment[] | null {
  if (!below) return null;
  if (above.id === 'inside' || above.id === 'made') return below.id === 'yet' ? null : cutLine(board, status, 'score');
  if (above.id === 'bubble' && below.id === 'outside') return cutLine(board, status, 'travel');
  return null;
}

function Pill({ zone }: { zone: ChZone }) {
  return (
    <div className="ch-qv2-zhead">
      <span className="ch-qv2-zpill" data-zone={zone.id}>
        {zone.label}
      </span>
      <span className="ch-qv2-zcap">{zone.caption}</span>
    </div>
  );
}

/**
 * Zones + Race, SPEC §6 to §9 (step 3): the field in zones, a cut line between the ones that count, a card a scored player
 * and small chips for the players yet to post. Same rows, ranks, rank-slide and peek as today's list; only the drawing is
 * new. A card taps open the player's rounds sheet, as a row does today (the fold is the next step).
 */
export function BoardV2Zones({
  data,
  board,
  status,
  lanes,
  now,
  moved,
  slide,
  armed,
  onPeek,
}: {
  data: ChQDetailCore;
  board: ChQBoard;
  status: ChQStatus;
  lanes: readonly LiveLane[];
  /** The clock for "on the course now", from useNow: null until the page has mounted. */
  now: number | null;
  moved: ReadonlyMap<string, number>;
  slide: boolean;
  armed: boolean;
  onPeek: (id: string) => void;
}) {
  const coach = data.role === 'coach';
  const zones = zonesOf(board, status);
  const liveBy = new Map(now == null ? [] : onCourseNow(lanes, data.id, now).map((l) => [l.playerId, l] as const));
  const confirmed = data.selectionState === 'selected';

  const card = (r: ChQRow, zone: ChZone): ReactNode => {
    const index = board.rows.indexOf(r);
    const lane = liveBy.get(r.playerId) ?? null;
    const by = moved.get(r.playerId) ?? 0;
    const crossing = by && coach && index >= 0 ? lineCrossing({ index, by, topScore: board.topScore, squad: board.squad, state: r.state, confirmed }) : null;
    const dots = roundDots(r, data.numRounds, lane?.qualifierRound ?? null);
    const gap = gapToLine(r, board, status);
    const lead = r.position === 1 && r.played > 0;
    const under = r.toPar != null && r.toPar < 0;
    const pace = `${r.played} of ${plural(data.numRounds, 'round')}`;
    const sub = lane ? `R${lane.qualifierRound ?? '?'} ${formatToPar(lane.toPar)} thru ${lane.thru}` : [pace, r.classYear].filter(Boolean).join(' · ');
    const sep = <span className="ch-sr-only">, </span>;
    const row = (
      <RankSlot id={r.playerId} slide={slide && moved.has(r.playerId)} armed={armed}>
        <button
          type="button"
          data-ctl="CTL-P009-078"
          data-print-visible=""
          className={'ch-qv2-card' + (lead ? ' is-lead' : '')}
          data-zone={zone.id}
          data-live={lane ? '' : undefined}
          data-cross={crossing?.tone}
          onClick={() => {
            haptic('select');
            chTrail('qualifiers open rounds sheet');
            onPeek(r.playerId);
          }}
        >
          {crossing && <CrossWash tone={crossing.tone} />}
          <span className="ch-qv2-badge" data-zone={zone.id} data-lead={lead || undefined}>
            <span className="ch-qv2-badge__n ch-num">
              {r.tied && <span className="ch-qv2-badge__t">T</span>}
              {r.position ?? '—'}
            </span>
          </span>
          {sep}
          <span className="ch-qv2-card__n">
            <b>{r.name}</b>
            <span className="ch-qv2-card__l" data-live={lane ? '' : undefined}>
              <span className="ch-qv2-dots" aria-hidden="true">
                {dots.map((d, i) => (
                  <i key={i} data-dot={d} />
                ))}
              </span>
              <span>{sub}</span>
            </span>
          </span>
          {sep}
          <span className="ch-qv2-card__s">
            <b className={'ch-num' + (under ? ' is-under' : '')}>{formatToPar(r.toPar)}</b>
            {gap && <span className="ch-qv2-card__g" data-zone={zone.id}>{gap}</span>}
          </span>
          <span className="ch-sr-only">
            {r.total != null ? `, ${r.total} strokes` : ''}. Show their rounds
          </span>
        </button>
      </RankSlot>
    );
    return (
      <li key={r.playerId} className="ch-qv2-item">
        {by ? <RankChip by={by} crossing={crossing} /> : null}
        {coach ? <PlayerPeek player={qualifierPeek(r, data.numRounds)}>{row}</PlayerPeek> : row}
      </li>
    );
  };

  const chips = (rows: ChQRow[], note?: (r: ChQRow) => string) => (
    <ul className="ch-qv2-chips">
      {rows.map((r) => (
        <li key={r.playerId} className="ch-qv2-chip">
          <Avatar name={r.name} id={r.playerId} size="xs" />
          <span>{r.name}</span>
          {note && <small>{note(r)}</small>}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="ch-qv2-zones">
      {zones.map((zone, i) => {
        const line = cutBetween(board, status, zone, zones[i + 1]);
        return (
          <Fragment key={zone.id}>
            <section className="ch-qv2-zone" data-zone={zone.id} aria-label={zone.label}>
              <Pill zone={zone} />
              {zone.id === 'yet' ? chips(zone.rows) : <ol className="ch-qv2-list">{zone.rows.map((r) => card(r, zone))}</ol>}
            </section>
            {line && (
              <div className="ch-qv2-cut" role="note">
                <span>
                  <Segments parts={line} />
                </span>
              </div>
            )}
          </Fragment>
        );
      })}
      {(board.out ?? []).length > 0 && (
        <section className="ch-qv2-zone" data-zone="out" aria-label="Out of the field">
          <div className="ch-qv2-zhead">
            <span className="ch-qv2-zpill" data-zone="out">
              Out of the field
            </span>
            <span className="ch-qv2-zcap">{plural(board.out!.length, 'player')}</span>
          </div>
          {chips(board.out!, (r) => (r.out ? ENTRY_OUT_LABEL[r.out].label : ''))}
        </section>
      )}
    </div>
  );
}
