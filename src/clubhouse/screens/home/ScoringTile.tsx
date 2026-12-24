'use client';

import type { ReactNode } from 'react';
import type { ChTeamForm } from '../../data/home';
import type { ChPlayerHome } from '../../data/player-home';
import { spanWords, type ChFormWindow } from '../../data/span';
import { filterFor, statsHref } from '../../data/stats-filter';
import { formatWith } from '../../lib/dates';
import { formatFixed, formatSigned } from '../../lib/format';
import { plural } from '../../lib/plural';
import { deltaWords, halvesTone } from '../../lib/stats-signal';
import { DigitRoll } from '../../ui/DigitRoll';
import { rebuiltHref } from '../../shell/nav';
import { HomeSpanSwitch } from './HomeSpanSwitch';
import { HomeTile, type HomeTileProps } from './HomeTile';
import { ScoreLine } from './ScoreLine';
import { ScoreScrub } from './ScoreScrub';
import { TILE_FAILED, playerScoring } from './board-model';
import type { Fail } from './board-fail';

const shortDay = (ymd: string) => formatWith(new Date(`${ymd}T12:00:00Z`), { timeZone: 'UTC', month: 'short', day: 'numeric' });

/** The empty card's outline: a dashed baseline with ten hollow round markers, evenly spaced. Nothing here is data. */
function OutlineLine() {
  return (
    <span className="ch-h-oline" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

/** Stats on the window this card shows, in the address Stats itself writes. */
const statsFor = (win: ChFormWindow) => rebuiltHref(statsHref('/golf/dashboard/stats', win === 'season' ? filterFor('season') : win === 'all' ? filterFor('last10', undefined, 'all') : filterFor()));

/** The verdict as one line: a signed change only when it clears its standard error, else the words alone (HOME-P-09). */
function coachVerdict(form: ChTeamForm, win: ChFormWindow, thin: boolean): string {
  if (thin) return `Team average over ${plural(form.basis.rounds, 'round')}`;
  // Season and All time read different kinds of round, so the card says which (span.ts).
  if (win !== 'last10') return spanWords(win);
  if (form.delta == null) return 'Team average, each player’s last rounds';
  // A change that prints as 0.0 is neither a gain nor a loss, however tightly it is measured (F-54).
  const tone = halvesTone({ delta: form.delta, se: form.deltaSe ?? null }, true);
  const words = deltaWords(form.delta, tone, 'vs previous 10');
  return tone ? `${formatSigned(form.delta)} · ${words}` : words;
}

/** One point isn't a trend yet: the card says how many rounds the average rests on instead. */
const soFar = (rounds: number) => `${plural(rounds, 'round')} so far`;

type Common = { fail: Fail; phone: boolean; className?: string; /** A coach's one action on the empty card (Invite players), already decided by the board. */ action?: ReactNode };

/** Team scoring (coach): the average, one verdict line, the line. Empty until a first 18-hole round. */
export function TeamScoringTile({ form, win, ...c }: Common & { form: ChTeamForm | null; win: ChFormWindow }) {
  const base = { tile: 'scoring', title: 'Team scoring', className: c.className } as const;
  if (c.fail) return <HomeTile {...base} mode="failed" what={TILE_FAILED.scoring.what} reassure={TILE_FAILED.scoring.reassure} quiet={c.fail === 'quiet'} />;
  if (!form || !form.line.length)
    return <HomeTile {...base} mode="empty" visual={<OutlineLine />} line="No scoring line yet" sentence="The team line starts once players post 18-hole rounds. Each dot is a day your team played." action={c.action} />;
  const thin = win === 'last10' && form.basis.rounds < 10;
  const days = form.lineDays?.length === form.line.length ? form.lineDays : null;
  const points = form.line.map((v, i) => ({ value: v, label: days ? shortDay(days[i]!) : '' }));
  const label =
    points.length === 1
      ? `Team scoring, the team’s average on its one round day, ${formatFixed(points[0]!.value)}.`
      : `Team scoring, the team’s average on each of its last ${points.length} round days, from ${formatFixed(points[0]?.value)} to ${formatFixed(points[points.length - 1]?.value)}.`;
  return (
    <HomeTile data-ctl="CTL-P002-100" {...base} meta={c.phone ? undefined : <HomeSpanSwitch value={win} />} href={statsFor(win)} linkLabel="Open team stats" ctl="CTL-P002-071">
      {c.phone && <HomeSpanSwitch value={win} />}
      {points.length === 1 ? (
        // One round is a dot and how many rounds it rests on: there is nothing to drag through.
        <>
          <Average value={form.avg} verdict={soFar(form.basis.rounds)} />
          <ScoreLine points={points} format={(v) => formatFixed(v)} label={label} />
        </>
      ) : (
        <ScoreScrub points={points} format={(v) => formatFixed(v)} label={label}>
          <Average value={form.avg} verdict={coachVerdict(form, win, thin)} />
        </ScoreScrub>
      )}
    </HomeTile>
  );
}

/** Scoring (player): the player's average over their newest ten 18-hole rounds, the verdict, the line against par. */
export function PlayerScoringTile({ data, ...c }: Common & { data: Pick<ChPlayerHome, 'scoring' | 'scoringLast10'> }) {
  const base = { tile: 'scoring', title: 'Scoring', className: c.className } as const;
  if (c.fail) return <HomeTile {...base} mode="failed" what={TILE_FAILED.scoring.what} reassure={TILE_FAILED.scoring.reassure} quiet={c.fail === 'quiet'} />;
  const m = playerScoring(data.scoring.points);
  if (!m.points.length) return <HomeTile {...base} mode="empty" visual={<OutlineLine />} line="No scoring line yet" sentence="Your average and scoring line start with your first 18-hole round." />;
  const avg = data.scoringLast10?.avg ?? m.avg;
  const stats = rebuiltHref('/golf/dashboard/stats', 'player');
  const label = m.points.length === 1 ? `Your scoring, one round of ${formatFixed(m.points[0]!.value)}.` : `Your scoring over your last ${m.points.length} rounds, from ${formatFixed(m.points[0]?.value)} to ${formatFixed(m.points[m.points.length - 1]?.value)}.`;
  return (
    <HomeTile data-ctl="CTL-P002-101" {...base} meta={m.points.length === 1 ? 'One round' : `Last ${m.points.length}`} href={stats} linkLabel="Open your stats" ctl="CTL-P002-072">
      <Average value={avg} verdict={m.points.length === 1 ? soFar(1) : (m.verdict ?? 'Your average over your last rounds')} />
      <ScoreLine points={m.points} format={(v) => formatFixed(v)} par={m.par} parLabel={m.par != null ? `Par ${m.par}` : undefined} label={label} />
    </HomeTile>
  );
}

function Average({ value, verdict }: { value: number | null; verdict: string }) {
  return (
    <>
      <p className="ch-h-avg">
        <b className="ch-num">{value == null ? '—' : <DigitRoll value={formatFixed(value)} countIn="home" />}</b>
        <span>average</span>
      </p>
      <p className="ch-h-verdict">{verdict}</p>
    </>
  );
}

export type { HomeTileProps };
