'use client';

import { ChevronDown } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { ENTRY_OUT_LABEL } from '@/lib/golf/qualifier-adjustments';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { PlayerPeek } from '../../../ui/PlayerPeek';
import { formatClock, weekdayMonthDay } from '../../../lib/dates';
import { formatToPar } from '../../../lib/format';
import { haptic } from '../../../lib/haptics';
import { chTrail } from '../../../lib/track';
import type { LiveLane } from '../../../live/model';
import type { ChQDetailCore } from '../../../data/qualifiers';
import { CrossWash, RankChip } from '../RankChip';
import { lineCrossing } from '../rank-slide';
import { plural, SAVED_LABEL, type ChQBoard, type ChQRow, type ChQSelectionState, type ChQStatus } from '../model';
import { qualifierPeek } from '../parts';
import { cutLine, foldRounds, foldStats, gapToLine, oneDecimal, onCourseNow, roundDots, zonesOf, type ChSegment, type ChZone } from './derive';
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
export function cutBetween(board: Pick<ChQBoard, 'rows' | 'topScore' | 'squad'>, status: ChQStatus, selectionState: ChQSelectionState, above: ChZone, below: ChZone | undefined): ChSegment[] | null {
  // Players level at the cut are their own zone, so its head says it and no line splits them from the rest.
  if (!below || above.id === 'tie' || below.id === 'tie') return null;
  if (above.id === 'inside' || above.id === 'score' || above.id === 'made') return below.id === 'yet' ? null : cutLine(board, status, selectionState, 'score');
  if (above.id === 'bubble' && below.id === 'outside') return cutLine(board, status, selectionState, 'travel');
  return null;
}


/** "Wed, Sep 24" from a plain date (SPEC §8): lib/dates reads it at noon UTC so no time zone moves the day. */
export const weekdayDay = (d: string): string => weekdayMonthDay(d.slice(0, 10));

/** To par a round to one decimal: "+1.5", "−0.5", "E". */
export function paceLabel(n: number | null): string {
  if (n == null) return '—';
  if (Math.round(n * 10) === 0) return 'E';
  return `${n > 0 ? '+' : '−'}${oneDecimal(n)}`;
}

/** SPEC §8: the panel under an open card: each round, then Total, Average and Pace. Mounted on first open, so the time of day is never drawn on the server. */
function Fold({ row, lane, numRounds, zone, onScorecard }: { row: ChQRow; lane: LiveLane | null; numRounds: number; zone: ChZone['id']; onScorecard: () => void }) {
  const rounds = foldRounds(row, numRounds, lane?.qualifierRound ?? null);
  const stats = foldStats(row);
  return (
    <div className="ch-qv2-panel" data-zone={zone}>
      <p className="ch-qv2-panel__k">Round by round</p>
      <ol className="ch-qv2-rounds">
        {rounds.map((r) => (
          <li key={r.number} data-state={r.state}>
            <span className="ch-qv2-rchip ch-num">R{r.number}</span>
            {r.state === 'played' && r.round ? (
              <>
                <span className="ch-qv2-rinfo">
                  <b>{weekdayDay(r.round.date)}</b>
                  {r.round.course && <small>{r.round.course}</small>}
                  {r.round.corrected && <small className="ch-qv2-corrected">Corrected{r.round.corrected.from != null ? `, was ${r.round.corrected.from}` : ', entered by the coach'}</small>}
                </span>
                <span className="ch-qv2-rscore">
                  <b className="ch-num">{r.round.total}</b>
                  <i className="ch-num">{formatToPar(r.round.toPar)}</i>
                </span>
              </>
            ) : r.state === 'live' && lane ? (
              <span className="ch-qv2-rinfo ch-qv2-rinfo--live">
                <b>
                  On course at {formatClock(lane.heardAt)} · thru {lane.thru}
                </b>
              </span>
            ) : (
              <span className="ch-qv2-rinfo">
                <b>Not played yet</b>
                <small>Round {r.number} is still open</small>
              </span>
            )}
          </li>
        ))}
      </ol>
      <dl className="ch-qv2-stats">
        <div>
          <dt>Total</dt>
          <dd className="ch-num">{stats.total ?? '—'}</dd>
        </div>
        <div>
          <dt>Average</dt>
          <dd className="ch-num">{stats.average ?? '—'}</dd>
        </div>
        <div>
          <dt>Pace</dt>
          <dd className="ch-num">{paceLabel(stats.pace)}</dd>
        </div>
      </dl>
      <button type="button" className="ch-qv2-scorecard" data-ctl="CTL-P009-079" onClick={onScorecard}>
        Scorecards
      </button>
    </div>
  );
}

/** SPEC §9: small chips (avatar and name) in a wrap, for players who have not posted (and, empty, for every entrant). */
export function PlayerChips({ rows, note }: { rows: readonly ChQRow[]; note?: (r: ChQRow) => string }) {
  return (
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
  onPeek,
  offline = false,
  openFirst = null,
  quiet,
  fresh,
}: {
  data: ChQDetailCore;
  board: ChQBoard;
  status: ChQStatus;
  lanes: readonly LiveLane[];
  /** The clock for "on the course now", from useNow: null until the page has mounted. */
  now: number | null;
  /** useRankMovers: who the latest re-read moved, for the rank chips. The cards' slide is motion.ts's (useBoardReplay). */
  moved: ReadonlyMap<string, number>;
  onPeek: (id: string) => void;
  /** STATES.md, offline: the board is frozen, so a live line says when the player was last heard from, not "thru". */
  offline?: boolean;
  /** STATES.md, first round: the one card that opens on that visit. */
  openFirst?: string | null;
  /** SPEC §7: how far each card moved this visit; once its chip's moment is over it stays as a quiet chip. */
  quiet?: ReadonlyMap<string, number>;
  /** SPEC §7, last-seen.ts: players with a round new to this coach, and its strokes ("Posted 68"). Kept for the visit. */
  fresh?: ReadonlyMap<string, number | null>;
}) {
  const coach = data.role === 'coach';
  // Which cards are open, and which have ever been (their panel is mounted from the first open on, so it can fold away).
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(openFirst ? [openFirst] : []));
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(openFirst ? [openFirst] : []));
  const toggle = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpen(next);
    setSeen(new Set([...seen, ...next]));
  };
  const zones = zonesOf(board, status, data.selectionState);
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
    const isNew = !!fresh?.has(r.playerId);
    const posted = fresh?.get(r.playerId);
    const sub = lane ? (offline ? `On course at ${formatClock(lane.heardAt)}` : `R${lane.qualifierRound ?? '?'} ${formatToPar(lane.toPar)} thru ${lane.thru}`) : isNew && posted != null ? `Posted ${posted}` : [pace, r.saved ? SAVED_LABEL : r.classYear].filter(Boolean).join(' · ');
    const sep = <span className="ch-sr-only">, </span>;
    const isOpen = open.has(r.playerId);
    // The chip's loud moment is RankChip's; after it the move stays as a quiet chip for the visit.
    const calm = by ? 0 : (quiet?.get(r.playerId) ?? 0);
    const toggleBtn = (
      <button
        type="button"
        data-ctl="CTL-P009-078"
        data-print-visible=""
        className="ch-qv2-card__btn"
        aria-expanded={isOpen}
        aria-controls={`ch-qv2-fold-${r.playerId}`}
        onClick={() => {
          haptic('select');
          chTrail('qualifiers open card fold');
          toggle(r.playerId);
        }}
      >
        {crossing && <CrossWash tone={crossing.tone} />}
        <span className="ch-qv2-badgecol">
          <span className="ch-qv2-badge" data-zone={zone.id} data-lead={lead || undefined}>
            <span className="ch-qv2-badge__n ch-num">
              {r.tied && <span className="ch-qv2-badge__t">T</span>}
              {r.position ?? '—'}
            </span>
          </span>
          {calm ? (
            <span className="ch-qv2-qchip ch-num" data-dir={calm > 0 ? 'up' : 'down'}>
              {calm > 0 ? '↑' : '↓'}
              {Math.abs(calm)}
              <span className="ch-sr-only">{calm > 0 ? ' places up' : ' places down'}</span>
            </span>
          ) : null}
        </span>
        {sep}
        <span className="ch-qv2-card__n">
          <b>
            {r.name}
            {isNew && (
              <>
                {' '}
                <span className="ch-qv2-newtag">New</span>
              </>
            )}
          </b>
          <span className="ch-qv2-card__l" data-live={lane ? '' : undefined} data-new={!lane && isNew && posted != null ? '' : undefined}>
            <span className="ch-qv2-dots" aria-hidden="true">
              {dots.map((d, i) => (
                <i key={i} data-dot={d} data-n={i + 1} />
              ))}
            </span>
            <span>{sub}</span>
          </span>
        </span>
        {sep}
        <span className="ch-qv2-card__s">
          <b className={'ch-num' + (under ? ' is-under' : '')}>{formatToPar(r.toPar)}</b>
          {gap && (
            <span className="ch-qv2-card__g" data-zone={zone.id}>
              {gap}
            </span>
          )}
        </span>
        <span className="ch-qv2-chev" aria-hidden="true" data-open={isOpen || undefined}>
          <Icon icon={ChevronDown} size={16} />
        </span>
        <span className="ch-sr-only">{r.total != null ? `, ${r.total} strokes` : ''}</span>
      </button>
    );
    const row = (
      // No RankSlot: the cards move by motion.ts's FLIP (MOTION.md), and a view-transition boundary arming after the first
      // paint would remount every card under the first-paint motion.
      <>
        <div className={'ch-qv2-card' + (lead ? ' is-lead' : '')} data-zone={zone.id} data-live={lane ? '' : undefined} data-cross={crossing?.tone} data-open={isOpen || undefined} data-new={isNew || undefined}>
          {/* MOTION.md: the new round's tint, drawn at rest as nothing and run by motion.ts. */}
          <span className="ch-qv2-wash" aria-hidden="true" />
          {coach ? <PlayerPeek player={qualifierPeek(r, data.numRounds)}>{toggleBtn}</PlayerPeek> : toggleBtn}
          <div className="ch-qv2-fold" id={`ch-qv2-fold-${r.playerId}`} data-open={isOpen || undefined} inert={!isOpen}>
            <div className="ch-qv2-fold__in">{seen.has(r.playerId) || isOpen ? <Fold row={r} lane={lane} numRounds={data.numRounds} zone={zone.id} onScorecard={() => onPeek(r.playerId)} /> : null}</div>
          </div>
        </div>
      </>
    );
    return (
      <li key={r.playerId} className="ch-qv2-item" data-rank-id={r.playerId}>
        {/* MOTION.md: the lift's shadow under the card, drawn at rest as nothing and run by motion.ts. */}
        <span className="ch-qv2-lift" aria-hidden="true" />
        {by ? <RankChip by={by} crossing={crossing} /> : null}
        {row}
      </li>
    );
  };

  const chips = (rows: ChQRow[], note?: (r: ChQRow) => string) => <PlayerChips rows={rows} note={note} />;

  return (
    <div className="ch-qv2-zones">
      {zones.map((zone, i) => {
        const line = cutBetween(board, status, data.selectionState, zone, zones[i + 1]);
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
