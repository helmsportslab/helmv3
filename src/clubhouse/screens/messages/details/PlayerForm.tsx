'use client';

import '../../../styles/messages-widgets.css';
import Link from 'next/link';
import { ChartLine, ChevronRight } from 'lucide-react';
import type { ChFormRound, ChPlayerForm } from '../../../data/thread-context';
import type { ChMessagesApi } from '../api/types';
import { formatWith } from '../../../lib/dates';
import { firstName } from '../../../lib/names';
import { formatFixed, formatToPar } from '../../../lib/format';
import { diffSe, spreadFor, standardError } from '../../../lib/stats-signal';
import { plural } from '../../../lib/plural';
import { rebuiltHref } from '../../../shell/nav';
import { Spark, StatFigure } from '../../../ui/Brass';
import { DeltaChip } from '../../../ui/DeltaChip';
import { Icon } from '../../../ui/Icon';
import { InlineNotice } from '../../../ui/Notices';
import { Skeleton } from '../../../ui/States';
import { Tile } from '../../../ui/Tile';
import { useRead } from './use-read';

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** A change is only said between two sets of this many rounds: fewer is one good or bad day. */
const HALF = 5;

/**
 * The newest five 18-hole rounds against the five before them, with the error two fives of rounds carry, so the chip colors a
 * change only when it is more than noise. Null under ten rounds.
 */
export function formChange(rounds: readonly ChFormRound[]): { value: number; se: number | null } | null {
  if (rounds.length < HALF * 2) return null;
  const scores = rounds.map((r) => r.score);
  const se = standardError(spreadFor(scores, 'score'), HALF);
  return { value: mean(scores.slice(-HALF)) - mean(scores.slice(-HALF * 2, -HALF)), se: diffSe(se, se) };
}

/** A wall date with no zone: "Oct 14". */
const wallDate = (d: string) => formatWith(new Date(`${d}T12:00:00Z`), { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** The shared trend, a lower score drawn higher, between its best and worst scores and over its first and last dates. */
function FormLine({ rounds }: { rounds: readonly ChFormRound[] }) {
  const scores = rounds.map((r) => r.score);
  return (
    <div className="ch-msw-line">
      <span className="ch-msw-line__k ch-num" aria-hidden="true">
        <span>{Math.min(...scores)}</span>
        <span>{Math.max(...scores)}</span>
      </span>
      <Spark values={scores} lowerIsUp label={`Last ${scores.length} scores, oldest first: ${scores.join(', ')}`} />
      <span className="ch-msw-line__x ch-num" aria-hidden="true">
        <span>{wallDate(rounds[0]!.date)}</span>
        <span>Lower is better</span>
        <span>{wallDate(rounds.at(-1)!.date)}</span>
      </span>
    </div>
  );
}

/**
 * A coach's conversation with a player: how that player has been scoring, without leaving the chat. The average of their newest
 * five 18-hole rounds and how it moved, the rounds as a line, and the last round, which opens. Coaches only: a player never sees
 * a teammate's or a coach's card.
 */
export function PlayerForm({ api, playerId, name }: { api: ChMessagesApi; playerId: string; name: string }) {
  // Asked only for a coach: the answer is theirs alone, and RLS is the second guard, not the first.
  const load = api.viewer.role === 'coach' ? api.playerForm : undefined;
  const { value, failed, retry } = useRead<ChPlayerForm>(load ? () => load(playerId) : null, `form:${playerId}`);
  if (!load) return null;
  const first = firstName(name);
  const stats = rebuiltHref(`/golf/dashboard/stats?player=${encodeURIComponent(playerId)}`, 'coach');
  const last = value?.last ?? null;
  const lastHref = last && rebuiltHref(`/golf/dashboard/rounds/${last.id}`, 'coach');
  const five = value?.rounds.slice(-HALF) ?? [];
  const change = value ? formChange(value.rounds) : null;
  const row = last && (
    <>
      <span className="ch-msw-seat is-fig ch-num">{last.score}</span>
      <span className="ch-msw-row__b">
        <b>{last.practice ? 'Last practice round' : 'Last round'}{last.toPar !== null && <span className="ch-num"> {formatToPar(last.toPar)}</span>}</b>
        <span className="ch-num">{[last.course, last.holes && last.holes !== 18 ? `${last.holes} holes` : null, wallDate(last.date)].filter(Boolean).join(' · ')}</span>
      </span>
    </>
  );
  return (
    <Tile
      title={`${first}’s scoring`}
      icon={ChartLine}
      level={3}
      rank="rim"
      flush
      list
      className="ch-msw-card"
      action={
        stats && !!last ? (
          <Link data-ctl="CTL-P007-182" className="ch-msd-link ch-msw-more" href={stats}>
            Stats
          </Link>
        ) : undefined
      }
    >
      {failed ? (
        <InlineNotice code="CH-7222" title={`${first}’s rounds didn’t load`} body="Try again." onRetry={retry} />
      ) : !value ? (
        <div className="ch-msw-pad" aria-busy="true" data-ch-code="CH-7412">
          <Skeleton height={40} width="60%" />
          <Skeleton height={56} />
          <Skeleton height={44} />
        </div>
      ) : !last ? (
        <p className="ch-msp-none" data-ch-code="CH-7311">
          No finished rounds yet. Scores show here after {first}’s first one.
        </p>
      ) : (
        <>
          {five.length > 0 && (
            <div className="ch-msw-pad">
              <StatFigure
                label={five.length === 1 ? 'Their one 18-hole round' : `Average, last ${plural(five.length, 'round')}`}
                value={formatFixed(mean(five.map((r) => r.score)))}
                delta={change && <DeltaChip {...change} better="lower" against={`against the ${HALF} before`} />}
                context={change && `Against the ${HALF} before`}
              />
              {value.rounds.length >= 3 && <FormLine rounds={value.rounds} />}
            </div>
          )}
          {lastHref ? (
            <Link data-ctl="CTL-P007-183" className="ch-msw-row" href={lastHref}>
              {row}
              <Icon icon={ChevronRight} size={16} className="ch-msp-chev" />
            </Link>
          ) : (
            <div className="ch-msw-row">{row}</div>
          )}
        </>
      )}
    </Tile>
  );
}
