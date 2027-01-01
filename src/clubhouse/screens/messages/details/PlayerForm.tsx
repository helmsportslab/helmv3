'use client';

import '../../../styles/messages-widgets.css';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { ChFormRound, ChPlayerForm } from '../../../data/thread-context';
import type { ChMessagesApi } from '../api/types';
import { firstName } from '../../../lib/names';
import { formatFixed, formatToPar } from '../../../lib/format';
import { plural } from '../../../lib/plural';
import { rebuiltHref } from '../../../shell/nav';
import { Icon } from '../../../ui/Icon';
import { InlineNotice } from '../../../ui/Notices';
import { Skeleton } from '../../../ui/States';
import { useRead } from './use-read';

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** A change is only said between two sets of this many rounds: fewer is one good or bad day. */
const HALF = 5;

/**
 * "1.2 better than the 5 before": the newest five 18-hole rounds against the five before them. Null under ten rounds, and the
 * sentence says so itself when they are level, as printed to one decimal.
 */
export function formChange(rounds: readonly ChFormRound[]): { text: string; tone: 'is-gain' | 'is-loss' | '' } | null {
  if (rounds.length < HALF * 2) return null;
  const scores = rounds.map((r) => r.score);
  const d = Math.round((mean(scores.slice(-HALF)) - mean(scores.slice(-HALF * 2, -HALF))) * 10) / 10;
  if (d === 0) return { text: `Level with the ${HALF} before`, tone: '' };
  return d < 0 ? { text: `${formatFixed(-d)} better than the ${HALF} before`, tone: 'is-gain' } : { text: `${formatFixed(d)} higher than the ${HALF} before`, tone: 'is-loss' };
}

/** A wall date with no zone: "Oct 14". */
const wallDate = (d: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));

/** The scores as a line, a lower score drawn higher, the newest one a brass marker, with the first and last dates under it. Points sit by percent, so the line fills any width. */
function FormLine({ rounds }: { rounds: readonly ChFormRound[] }) {
  const scores = rounds.map((r) => r.score);
  const lo = Math.min(...scores);
  const hi = Math.max(...scores);
  const x = (i: number) => (i / (scores.length - 1)) * 100;
  const y = (v: number) => (hi === lo ? 50 : ((v - lo) / (hi - lo)) * 100);
  return (
    <div className="ch-msw-line" role="img" aria-label={`Last ${scores.length} scores, oldest first: ${scores.join(', ')}`}>
      <span className="ch-msw-line__k ch-num" aria-hidden="true">
        <span>{lo}</span>
        <span>{hi}</span>
      </span>
      <span className="ch-msw-line__p" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline points={scores.map((v, i) => `${x(i)},${y(v)}`).join(' ')} vectorEffect="non-scaling-stroke" />
        </svg>
        {scores.map((v, i) => (
          <i key={rounds[i]!.id} className={i === scores.length - 1 ? 'is-last' : undefined} style={{ insetInlineStart: `${x(i)}%`, insetBlockStart: `${y(v)}%` }} />
        ))}
      </span>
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
    <section className="ch-msd-lcard ch-msw-card" aria-label={`${first}’s scoring`}>
      <header className="ch-msd-lcard__h">
        <b>{first}’s scoring</b>
        {stats && !!last && (
          <Link data-ctl="CTL-P007-182" className="ch-msd-link ch-msw-more" href={stats}>
            Stats
          </Link>
        )}
      </header>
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
              <p className="ch-msw-fig">
                <b className="ch-num">{formatFixed(mean(five.map((r) => r.score)))}</b>
                <span>
                  <span>{five.length === 1 ? 'Their one 18-hole round' : `Average, last ${plural(five.length, 'round')}`}</span>
                  {change && <span className={'ch-num ' + change.tone}>{change.text}</span>}
                </span>
              </p>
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
    </section>
  );
}
