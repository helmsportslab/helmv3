'use client';

import type { ReactNode } from 'react';
import type { ChTeamForm } from '../../data/home';
import type { ChPlayerHome } from '../../data/player-home';
import { spanWords, type ChFormWindow } from '../../data/span';
import { filterFor, statsHref } from '../../data/stats-filter';
import { formatWith } from '../../lib/dates';
import { formatFixed, formatHcp, formatPct, formatSG, formatSigned } from '../../lib/format';
import { plural, pluralWord } from '../../lib/plural';
import { deltaWords, halvesTone, type DeltaTone } from '../../lib/stats-signal';
import { DigitRoll } from '../../ui/DigitRoll';
import { rebuiltHref } from '../../shell/nav';
import { HomeSpanSwitch } from './HomeSpanSwitch';
import { HomeTile, type HomeTileProps } from './HomeTile';
import { ScoreLine } from './ScoreLine';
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

/** One supporting figure: what it is, the figure, and one line of context (its change, or what it rests on). */
interface Fig {
  key: string;
  label: string;
  value: string | null;
  /** Said in place of a value that isn't there yet ("Needs 2 rounds"). */
  none?: string;
  note?: string | null;
  tone?: DeltaTone;
}

function Figures({ figs }: { figs: Fig[] }) {
  return (
    <dl className={'ch-h-figs' + (figs.length === 3 ? ' is-list' : '')}>
      {figs.map((f) => (
        <div key={f.key}>
          <dt>{f.label}</dt>
          <dd>
            <b className={'ch-num' + (f.value == null ? ' is-none' : '')}>{f.value ?? f.none ?? 'Not yet'}</b>
            {f.note && <span className={'ch-num' + (f.tone ? ` ${f.tone}` : '')}>{f.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A change for a small figure: signed only when it clears its standard error, else said as no clear change; null with none measured. */
function change(delta: number | null, se: number | null | undefined, lowerIsBetter: boolean, digits: number, unit = ''): Pick<Fig, 'note' | 'tone'> {
  if (delta == null) return { note: null };
  const tone = halvesTone({ delta, se: se ?? null }, lowerIsBetter, digits);
  return { note: tone ? `${formatSigned(delta, digits)}${unit}, ${tone === 'is-gain' ? 'better' : 'worse'}` : 'No clear change', tone };
}

/** The newest of the lowest points. */
const lowest = <P extends { value: number; label: string }>(points: readonly P[]): P | null => points.reduce<P | null>((a, p) => (!a || p.value <= a.value ? p : a), null);

type Common = { fail: Fail; phone: boolean; className?: string; /** A coach's one action on the empty card (Invite players), already decided by the board. */ action?: ReactNode };

/** Team scoring (coach): the average, one verdict line, the line. Empty until a first 18-hole round. */
export function TeamScoringTile({ form, win, statsFailed = false, ...c }: Common & { form: ChTeamForm | null; win: ChFormWindow; /** Greens and putts come from the rounds' stats read: when it failed they say so. */ statsFailed?: boolean }) {
  const base = { tile: 'scoring', title: 'Team scoring', className: c.className } as const;
  if (c.fail) return <HomeTile {...base} mode="failed" what={TILE_FAILED.scoring.what} reassure={TILE_FAILED.scoring.reassure} quiet={c.fail === 'quiet'} visual={<OutlineLine />} />;
  if (!form || !form.line.length)
    return <HomeTile {...base} mode="empty" visual={<OutlineLine />} line="No scoring line yet" sentence="The team line starts once players post 18-hole rounds. Each dot is a day your team played." action={win === 'last10' ? c.action : <HomeSpanSwitch value={win} />} />;
  const thin = win === 'last10' && form.basis.rounds < 10;
  const days = form.lineDays?.length === form.line.length ? form.lineDays : null;
  const points = form.line.map((v, i) => ({ value: v, date: days?.[i], rounds: form.lineCounts?.[i], label: days ? shortDay(days[i]!) : '' }));
  const best = points.length > 1 && days ? lowest(points) : null;
  const figs: Fig[] = [
    { key: 'gir', label: 'Greens', value: form.gir.pct == null ? null : formatPct(form.gir.pct), none: statsFailed ? 'Didn’t load' : form.gir.needs, ...change(form.gir.delta, form.gir.se, false, 0, ' points') },
    { key: 'putts', label: 'Putts', value: form.putts.avg == null ? null : formatFixed(form.putts.avg), none: statsFailed ? 'Didn’t load' : undefined, ...change(form.putts.delta, form.putts.se, true, 1) },
    ...(best ? [{ key: 'best', label: 'Lowest day', value: formatFixed(best.value), note: best.rounds ? `${best.label}, ${plural(best.rounds, 'round')}` : best.label }] : []),
    { key: 'week', label: 'This week', value: String(form.roundsThisWeek), note: pluralWord(form.roundsThisWeek, 'scoring round') },
  ];
  // Season and All time say their kinds of round in the verdict (span.ts); Last 10 says it here.
  const basis = `Each dot is a day your team played. From ${plural(form.basis.rounds, 'round')}, ${shortDay(form.basis.from)}${form.basis.to === form.basis.from ? '' : ` to ${shortDay(form.basis.to)}`}${win === 'last10' ? '. Practice rounds aren’t counted.' : '.'}`;
  const label =
    points.length === 1
      ? `Team scoring, the team’s average on its one round day, ${formatFixed(points[0]!.value)}.`
      : `Team scoring, the team’s average on each of its last ${points.length} round days, from ${formatFixed(points[0]?.value)} to ${formatFixed(points[points.length - 1]?.value)}.`;
  return (
    <HomeTile data-ctl="CTL-P002-100" {...base} meta={c.phone ? undefined : <HomeSpanSwitch value={win} />} href={statsFor(win)} linkLabel="Open team stats">
      {c.phone && <HomeSpanSwitch value={win} />}
      <div className="ch-h-score">
        <Average unit="strokes per round" value={form.avg} verdict={points.length === 1 ? soFar(form.basis.rounds) : coachVerdict(form, win, thin)} />
        <div className="ch-h-score__line">
          <ScoreLine points={points} format={(v) => formatFixed(v)} par={form.avg} parLabel={form.avg != null ? `Avg ${formatFixed(form.avg)}` : undefined} label={label} best />
        </div>
        <Figures figs={figs} />
        <p className="ch-h-score__basis ch-num">{basis}</p>
      </div>
    </HomeTile>
  );
}

/** Scoring (player): the player's average over their newest ten 18-hole rounds, the verdict, the line against par. */
export function PlayerScoringTile({ data, ...c }: Common & { data: Pick<ChPlayerHome, 'scoring' | 'scoringLast10'> & Partial<Pick<ChPlayerHome, 'sgPerRound' | 'sgBasisUnknown' | 'handicap'>> }) {
  const base = { tile: 'scoring', title: 'Scoring', className: c.className } as const;
  if (c.fail) return <HomeTile {...base} mode="failed" what={TILE_FAILED.scoring.what} reassure={TILE_FAILED.scoring.reassure} quiet={c.fail === 'quiet'} visual={<OutlineLine />} />;
  const m = playerScoring(data.scoring.points);
  if (!m.points.length) return <HomeTile {...base} mode="empty" visual={<OutlineLine />} line="No scoring line yet" sentence="Your average and scoring line start with your first 18-hole round." />;
  const avg = data.scoringLast10?.avg ?? m.avg;
  const stats = rebuiltHref('/golf/dashboard/stats', 'player');
  // A round is a whole number of strokes, and is said as one.
  const strokes = (v: number | undefined) => (Number.isInteger(v) ? String(v) : formatFixed(v));
  const best = m.points.length > 1 ? lowest(m.points) : null;
  const figs: Fig[] = [
    // A figure whose basis didn't load is not called measured.
    ...(data.sgPerRound === undefined ? [] : [{ key: 'sg', label: 'Strokes gained', value: data.sgPerRound == null ? null : formatSG(data.sgPerRound), none: 'Not yet', note: data.sgPerRound == null ? 'Needs 3 rounds hole by hole' : data.sgBasisUnknown ? 'a round, may be estimated' : 'a round, last 10' }]),
    ...(data.handicap === undefined ? [] : [{ key: 'handicap', label: 'Handicap', value: data.handicap == null ? null : formatHcp(data.handicap), none: 'Not set' }]),
    ...(best ? [{ key: 'best', label: `Best of last ${m.points.length}`, value: String(best.value), note: best.label }] : []),
  ];
  const label = m.points.length === 1 ? `Your scoring, one round of ${strokes(m.points[0]!.value)}.` : `Your scoring over your last ${m.points.length} rounds, from ${strokes(m.points[0]?.value)} to ${strokes(m.points[m.points.length - 1]?.value)}.`;
  return (
    <HomeTile data-ctl="CTL-P002-101" {...base} meta={m.points.length === 1 ? 'One round' : `Last ${m.points.length}`} href={stats} linkLabel="Open your stats">
      <div className="ch-h-score">
        <Average value={avg} verdict={m.points.length === 1 ? soFar(1) : (m.verdict ?? 'Your average over your last rounds')} />
        <div className="ch-h-score__line">
          <ScoreLine points={m.points} format={strokes} par={m.par} parLabel={m.par != null ? `Par ${m.par}` : undefined} label={label} best />
        </div>
        <Figures figs={figs} />
      </div>
    </HomeTile>
  );
}

function Average({ value, verdict, unit = 'average' }: { value: number | null; verdict: string; unit?: string }) {
  return (
    <div className="ch-h-score__top">
      <p className="ch-h-avg">
        <b className="ch-num">{value == null ? '—' : <DigitRoll value={formatFixed(value)} countIn="home" />}</b>
        <span>{unit}</span>
      </p>
      <p className="ch-h-verdict">{verdict}</p>
    </div>
  );
}

export type { HomeTileProps };
