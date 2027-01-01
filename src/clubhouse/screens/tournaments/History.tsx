'use client';

import { ChartLine, Plus, Rows3 } from 'lucide-react';
import { CH_SECTION_ICON } from '../../shell/nav';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type CSSProperties } from 'react';
import { Button } from '../../ui/Button';
import { InlineNotice } from '../../ui/Notices';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { EmptyState } from '../../ui/States';
import { useRefresh } from '../../lib/use-refresh';
import { NoData } from '../../ui/NoData';
import { formatSigned, plural, tourDay } from './format';
import { barAxis, barLength, ratingGap, seasonRuns, trendNote, trendPoints, trendScale, trendX, trendY, type TrendPoint } from './history-model';
import { HEAD_LINE, TourCard, TourFailed, tourGate, TourHead, TourLoading, TourMain, TourPhoneTop, TourViewSwitch, useTourPhone } from './parts';
import { useTourPaths } from './paths';
import { TourBars } from './TourBars';
import { LeadFigure, parScale, strokes } from './ParChart';
import { against, perRound, SeasonsSideBySide, TeamsWeMeet, years } from './SeasonWidgets';
import { SeasonLedger } from './SeasonLedger';
import type { ChTourHistoryData, ChTourHistorySearch, HistoryProps } from './types';
import '../../styles/tournaments-review.css';

const TITLE_ID = 'ch-tour-hist-title';
/** The chart's drawing units; the plot is stretched to its box, so the stroke stays one width (non-scaling). */
const W = 1000;
const H = 220;
const TOP = 18;
const SPAN = H - 50;

/**
 * History (board `History`; phone `MHistory`): the team's scoring against the course rating at every finished event, one
 * line a season, then the ledger of every event. Actual lineups or returning players, against the rating or against the
 * field; each point opens its event. Head-to-head, the splits and the middle-50% band have no board and are not drawn.
 */
export function History({ data, search, load, phone: forced }: HistoryProps) {
  const phone = useTourPhone(forced);
  return tourGate(load, {
    loading: () => (
      <TourLoading view="history" phone={phone} title="Tournaments" className="ch-tour-rev-hist">
        <TourBars view="history" phone={phone} />
      </TourLoading>
    ),
    failed: () => <TourFailed view="history" phone={phone} id={TITLE_ID} eyebrow={data.seasons[0] ? [data.teamName, data.seasons[0].label].filter(Boolean).join(' · ') : 'Tournaments'} title="Tournaments" className="ch-tour-rev-hist" />,
    ready: () => <HistoryReady data={data} search={search} phone={phone} />,
  });
}

/**
 * The phone's one filter (G17): the three views the trend has. Returning players has no figure against the field, so of
 * the desk's two filters only three pairs exist, and a phone shows them as one control rather than two stacked before
 * any content. Each writes the same address the desk's pair does.
 */
type Lens = 'rating' | 'returning' | 'field';
const LENSES: Record<Lens, ChTourHistorySearch> = { rating: { mode: 'actual', adjust: 'raw' }, returning: { mode: 'matched', adjust: 'raw' }, field: { mode: 'actual', adjust: 'field' } };
const lensOf = (s: ChTourHistorySearch): Lens => (s.adjust === 'field' ? 'field' : s.mode === 'matched' ? 'returning' : 'rating');

const historyHref = (base: string, s: ChTourHistorySearch) => {
  const q = new URLSearchParams();
  if (s.mode !== 'actual') q.set('mode', s.mode);
  if (s.adjust !== 'raw') q.set('adjust', s.adjust);
  const rest = q.toString();
  return rest ? `${base}${base.includes('?') ? '&' : '?'}${rest}` : base;
};

function HistoryReady({ data, search, phone }: { data: ChTourHistoryData; search: ChTourHistorySearch; phone: boolean }) {
  const paths = useTourPaths();
  const router = useRouter();
  const { refresh, refreshing } = useRefresh();
  // The URL’s state, kept here so a press answers at once; it follows the URL when the URL changes under it.
  const key = `${search.mode}|${search.adjust}`;
  const [seen, setSeen] = useState(key);
  const [state, setState] = useState<ChTourHistorySearch>(search);
  if (seen !== key) {
    setSeen(key);
    setState(search);
  }
  const move = (next: Partial<ChTourHistorySearch>) => {
    const s = { ...state, ...next };
    setState(s);
    router.replace(historyHref(paths.history(), s), { scroll: false });
  };
  const empty = data.events.length === 0 && !data.errors.trend;
  const current = data.seasons[0]?.id ?? '';
  const courseName = (id: string | undefined) => (id ? (data.courses[id]?.name ?? null) : null);
  const points = trendPoints(data, state);
  const note = [trendNote(data, state), ratingGap(points, state)].filter(Boolean).join(' ') || null;

  return (
    <TourMain view="history" phone={phone} labelledBy={TITLE_ID} className="ch-tour-rev-hist">
      <TourPhoneTop phone={phone} title="Tournaments" add={!empty} />
      <TourHead
        id={TITLE_ID}
        phone={phone}
        eyebrow={data.seasons[0] ? [data.teamName, data.seasons[0].label].filter(Boolean).join(' · ') : 'Tournaments'}
        title="Tournaments"
        line={phone ? undefined : HEAD_LINE.season}
        actions={
          <>
            <TourViewSwitch current="history" phone={phone} />
            {/* Add event is the head's quiet key on Events, Compare and History alike (owner, 11 Nov 2026): the three are one
                page under one switch, so the key beside it never turns green on one view. A phone has it in the bar. */}
            {!phone && !empty && (
              <Button data-ctl="CTL-P016-031" leftIcon={Plus} href={paths.newEvent()}>
                Add event
              </Button>
            )}
          </>
        }
      />
      {empty ? (
        <div className="ch-br-empty"><EmptyState
          size="page"
          code="CH-16340"
          icon={CH_SECTION_ICON.tournaments}
          title="No results to compare yet"
          body="Once events are finished, the team’s scoring against the course rating shows here, season by season."
          action={
            <Button data-ctl="CTL-P016-032" variant="primary" leftIcon={Plus} href={paths.newEvent()}>
              Add event
            </Button>
          }
        /></div>
      ) : (
        <>
          {/* The roster or the season profiles failed (GAP-S-08): the results still show, the names and seasons may be short. */}
          {data.errors.profiles && <InlineNotice code="CH-16295" title="Player names didn’t load" body="The results below are unaffected. Try again." onRetry={refresh} retrying={refreshing} />}
          <TourCard
            id="ch-tour-hist-across"
            icon={ChartLine}
            rank="lead"
            title="Across seasons"
            actions={
              !phone && (
                <div className="ch-tour-rev-tools ch-br-seg">
                  <Segmented size="sm" label="Lineup mode" value={state.adjust === 'field' ? 'actual' : state.mode} onChange={(v) => move({ mode: v })} options={[{ value: 'actual', label: 'Actual lineups' }, { value: 'matched', label: 'Returning players', disabled: state.adjust === 'field' }]} />
                  <Segmented size="sm" label="Measured against" value={state.adjust} onChange={(v) => move({ adjust: v })} options={[{ value: 'raw', label: 'Course rating' }, { value: 'field', label: 'The field' }]} />
                </div>
              )
            }
          >
            {phone && (
              <div className="ch-tour-rev-tools ch-br-seg">
                <Segmented size="sm" block label="What the trend shows" value={lensOf(state)} onChange={(v) => move(LENSES[v])} options={[{ value: 'rating', label: 'Rating' }, { value: 'returning', label: 'Returning' }, { value: 'field', label: 'The field' }]} />
              </div>
            )}
            {data.errors.trend ? (
              <InlineNotice code="CH-16236" title="The trend didn’t load" body="The events below are unaffected. Try again." onRetry={refresh} retrying={refreshing} />
            ) : (
              // GAP-S-10: the chart is its own section, so a crash in it leaves every event below.
              <SectionBoundary surface="tournaments.history.trend" label="The trend" code="CH-16294">
                {phone ? <TrendBars points={points} data={data} state={state} note={note} /> : <Trend points={points} state={state} note={note} />}
              </SectionBoundary>
            )}
          </TourCard>
          <SectionBoundary surface="tournaments.history.seasons" label="Season by season" code="CH-16294">
            <div className="ch-tour-cols is-two">
              <SeasonsSideBySide data={data} phone={phone} />
              <TeamsWeMeet data={data} />
            </div>
          </SectionBoundary>
          {!phone && (
            <TourCard id="ch-tour-hist-every" icon={Rows3} title="Every event" note="Graduated players stay with the events they played">
              <SectionBoundary surface="tournaments.history.ledger" label="Every event" code="CH-16294">
                <SeasonLedger events={data.events} seasons={data.seasons} players={data.players} courseName={courseName} currentSeasonId={current} phone={false} />
              </SectionBoundary>
            </TourCard>
          )}
        </>
      )}
    </TourMain>
  );
}

const WHAT: Record<ChTourHistorySearch['adjust'], { title: string; line: string }> = {
  raw: { title: 'Team scoring against course rating', line: 'Average of every team round with rated tees, minus that rating · lower is better' },
  field: { title: 'Team scoring against the field', line: 'Our average per round, minus the field’s where the field is entered · lower is better' },
};
const lineup = (s: ChTourHistorySearch) => (s.adjust === 'field' || s.mode === 'actual' ? 'actual lineups' : 'returning players only');
const label = (p: TrendPoint) => `${p.event.name}: ${p.value == null ? 'no figure' : `${formatSigned(p.value, 1)} a round`}${p.scorecardsOnly ? ', scorecards only' : ''}`;
/** A share of the track, to three places, for a bar's CSS length. */
const share = (v: number) => Math.round(v * 1000) / 1000;
const when = (p: TrendPoint) => `${p.event.short} · ${tourDay(p.event.startDate, { month: 'short', year: 'numeric' })}`;

/** The newest season on the chart in one figure, read against the season before it there. */
function TrendLead({ points, state }: { points: readonly TrendPoint[]; state: ChTourHistorySearch }) {
  const plotted = points.filter((p): p is TrendPoint & { value: number } => p.value != null);
  const ids = [...new Set(plotted.map((p) => p.event.seasonId))].sort();
  const average = (id: string | undefined) => {
    const some = plotted.filter((p) => p.event.seasonId === id);
    return some.length ? some.reduce((s, p) => s + p.value, 0) / some.length : null;
  };
  const now = average(ids[ids.length - 1]);
  const before = average(ids[ids.length - 2]);
  if (now == null) return null;
  return (
    <LeadFigure value={perRound(now)} unit={`Against the ${state.adjust === 'field' ? 'field' : 'rating'} a round, ${years(ids[ids.length - 1]!)}`}>
      {before == null ? undefined : against(now, before, years(ids[ids.length - 2]!))}
    </LeadFigure>
  );
}

/** The desktop chart (board `Trend`): a line a season, a dashed mean, a point per event that opens it, the figure under it. */
function Trend({ points, state, note }: { points: TrendPoint[]; state: ChTourHistorySearch; note: string | null }) {
  const paths = useTourPaths();
  const n = points.length;
  const { mean } = trendScale(points);
  const { lo, hi, ticks } = parScale([...points.flatMap((p) => (p.value == null ? [] : [p.value])), mean ?? 0]);
  const newest = points.reduce((a, p, i) => (p.value == null ? a : i), -1);
  const px = (i: number) => trendX(i, n) * W;
  const py = (v: number) => TOP + trendY(v, lo, hi) * SPAN;
  const runs = seasonRuns(points);
  return (
    <div className="ch-tour-rev-trend">
      <div className="ch-tour-rev-trend__top">
        <p className="ch-tour-rev-trend__t">{WHAT[state.adjust].title}</p>
        <p className="ch-tour-rev-trend__s">
          {WHAT[state.adjust].line} · {lineup(state)}
        </p>
      </div>
      <TrendLead points={points} state={state} />
      {points.every((p) => p.value == null) ? (
        // Nothing to plot: the note below says why, in place of a blank chart.
        !note && <p className="ch-tour-rev-trend__note">No event has a figure to show yet.</p>
      ) : (
        <>
      <div className="ch-tour-rev-trend__plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {ticks.map((t) => (
            <line key={`t${t}`} className={'ch-tour-rev-trend__tick' + (t === 0 ? ' is-zero' : '')} x1={0} x2={W} y1={py(t)} y2={py(t)} vectorEffect="non-scaling-stroke" />
          ))}
          {mean != null && <line className="ch-tour-rev-trend__mean" x1={0} x2={W} y1={py(mean)} y2={py(mean)} vectorEffect="non-scaling-stroke" />}
          {runs.slice(1).map((r) => {
            const x = (px(r.from - 1) + px(r.from)) / 2;
            return <line key={`d${r.from}`} className="ch-tour-rev-trend__div" x1={x} x2={x} y1={8} y2={H - 26} vectorEffect="non-scaling-stroke" />;
          })}
          {runs.map((r) => {
            // A line breaks where a point has no figure; a single point is a dot and no line.
            const parts: string[] = [];
            let pen = false;
            for (let i = r.from; i <= r.to; i += 1) {
              const v = points[i]?.value;
              if (v == null) pen = false;
              else {
                parts.push(`${pen ? 'L' : 'M'}${px(i)},${py(v)}`);
                pen = true;
              }
            }
            return parts.length > 1 ? <path key={r.from} className="ch-tour-rev-trend__line" d={parts.join('')} vectorEffect="non-scaling-stroke" /> : null;
          })}
        </svg>
        {ticks.map((t) => (
          <span key={t} className={'ch-num ch-tour-rev-trend__y' + (t === 0 ? ' is-zero' : '')} style={{ top: `${(py(t) / H) * 100}%` }} aria-hidden="true">
            {t === 0 ? (state.adjust === 'field' ? 'Field' : 'Rating') : strokes(t)}
          </span>
        ))}
        {points.map((p, i) =>
          p.value == null ? null : (
            <Link data-ctl="CTL-P016-033" key={p.event.id} href={paths.desk(p.event.id)} className={'ch-tour-rev-dot' + (p.scorecardsOnly ? ' is-cards' : '') + (i === newest ? ' is-new' : '')} style={{ left: `${trendX(i, n) * 100}%`, top: `${((TOP + trendY(p.value, lo, hi) * SPAN) / H) * 100}%` }} aria-label={label(p)} title={`${p.event.name} · ${plural(p.figure.rounds, 'round')} · ${plural(p.figure.players, 'player')}`}>
              <i />
            </Link>
          ),
        )}
      </div>
      <ol className="ch-tour-rev-trend__labels" style={{ gridTemplateColumns: `repeat(${Math.max(n, 1)}, minmax(0, 1fr))` }}>
        {points.map((p) => (
          <li key={p.event.id}>
            <b className="ch-num">{p.value == null ? <NoData /> : formatSigned(p.value, 1)}</b>
            {when(p)}
          </li>
        ))}
      </ol>
      {mean != null && (
        <p className="ch-tour-par__key">
          <i aria-hidden="true" />
          {`Average of these events, ${perRound(mean)} a round`}
        </p>
      )}
      <p className="ch-tour-rev-trend__key">{`A point opens its event. The newest is in brass.${points.some((p) => p.scorecardsOnly && p.value != null) ? ' A grey ring means scorecards only.' : ''}`}</p>
        </>
      )}
      {note && <p className="ch-tour-rev-trend__note">{note}</p>}
    </div>
  );
}

/**
 * The phone's History (board `MHistory`): one bar a finished event, down the page in the order they were played. The
 * event's full name stands at the left, its bar beside it and the figure at the row's end. A season is named over its events
 * and this season's bars are the green ones. (Upright bars left each name a seventh of the card, so every one was cut to a
 * stub.)
 *
 * The bars run from a zero rule, the rating or the field, on one scale (stats and charts audit 2026-11-15, CH-02): better than
 * the mark to the right, worse to the left, the length the figure itself. They once ran from a seventh of the track to all of it
 * across the season's own range, so +5.0 against +5.4 drew as one against seven.
 */
function TrendBars({ points, data, state, note }: { points: TrendPoint[]; data: ChTourHistoryData; state: ChTourHistorySearch; note: string | null }) {
  const paths = useTourPaths();
  const bars = barLength(points);
  const { zero, unit } = barAxis(points);
  const current = data.seasons[0]?.id;
  const runs = seasonRuns(points);
  const mark = state.adjust === 'field' ? 'the field' : 'the rating';
  return (
    <div className="ch-tour-rev-trend is-phone">
      <p className="ch-tour-rev-trend__t">{WHAT[state.adjust].title}</p>
      <p className="ch-tour-rev-trend__s">Per round · right of the line beats {mark} · {lineup(state)}</p>
      <TrendLead points={points} state={state} />
      <div className="ch-tour-rev-bars">
        {runs.map((r) => {
          const season = data.seasons.find((x) => x.id === r.seasonId)?.label;
          return (
            <section key={r.from} className="ch-tour-rev-bars__g" aria-label={season}>
              {season && runs.length > 1 && <p className="ch-tour-rev-bars__k ch-num">{season}</p>}
              <ol>
                {points.slice(r.from, r.to + 1).map((p, k) => {
                  const bar = bars[r.from + k];
                  return (
                    <li key={p.event.id}>
                      <Link data-ctl="CTL-P016-034" href={paths.desk(p.event.id)} className={'ch-tour-rev-bar' + (p.event.seasonId === current ? ' is-now' : '')} aria-label={label(p)}>
                        <span className="ch-tour-rev-bar__n">{p.event.name}</span>
                        <span className="ch-tour-rev-bar__t" style={{ '--ch-tour-rev-zero': share(zero) } as CSSProperties}>
                          <span className="ch-tour-rev-bar__track">
                            {bar && bar.side !== 'even' && <i data-side={bar.side} style={{ '--ch-tour-rev-len': share(bar.len * unit) } as CSSProperties} />}
                          </span>
                          <b className="ch-num">{p.value == null ? <NoData /> : formatSigned(p.value, 1)}</b>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
      {note && <p className="ch-tour-rev-trend__note">{note}</p>}
    </div>
  );
}
