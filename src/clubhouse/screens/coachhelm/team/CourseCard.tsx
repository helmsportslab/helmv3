'use client';

import { ChartColumn, MapPin, ShipWheel } from 'lucide-react';
import { BrassSeat } from '../../../ui/Brass';
import { ChartValues } from '../../../ui/charts/ChartValues';
import { useChPhone } from '../../../lib/use-phone';
import { Notice } from './parts';
import { Badge } from '../../../ui/Badge';
import { Skeleton } from '../../../ui/States';
import { formatWith } from '../../../lib/dates';
import { pluralWord } from '../../../lib/plural';

import { Suspense, use, useRef, useState, type ReactNode } from 'react';
import { boardPlayerWords, courseReads, type ChTeamBoardData, type ChTeamPlayer, type ChTourRow } from '../../../data/coachhelm-team-shape';
import type { CourseHistory, CourseHistoryRow } from '@/lib/coachhelm/v3/team-board/course-shape';
import { formatFixed, MINUS } from '../../../lib/format';
import { weekShares } from '../../../lib/chart';
import { Chevron, ReadRow } from './parts';
import { useContentIn } from './team-motion';

const COURSE_CAP = 4;
const READ_CAP = 3;

/** To par: "+6.4", "E" at zero (AC-COURSE-02). */
export const toPar = (v: number): string => {
  const r = Math.round(v * 10) / 10;
  return r === 0 ? 'E' : `${r < 0 ? MINUS : '+'}${formatFixed(Math.abs(r), 1)}`;
};

/** A calendar day, never moved by the viewer's zone (CP-TEAM-16). */
export const day = (iso: string) => formatWith(new Date(`${iso}T00:00:00Z`), { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** The weekly line, lowest score on top; it draws once and a Show more doesn't redraw it (AC-COURSE-03, AC-COURSEALL-03). */
function Trend({ history }: { history: CourseHistory }) {
  const w = 320;
  const h = 118;
  const L = 6;
  const R = 40;
  const T = 14;
  const B = 24;
  const weeks = history.weeks;
  const season = history.season ?? 0;
  const vs = [...weeks.map((p) => p.value), season];
  const lo = Math.min(...vs) - 0.35;
  const hi = Math.max(...vs) + 0.35;
  const n = weeks.length;
  // Weeks sit by their dates (stats and charts audit 2026-11-15, CH-11): a month with no rounds is a month of width, not one step.
  const share = weekShares(n, weeks.map((p) => p.start));
  const x = (i: number) => L + share[i]! * (w - L - R);
  const y = (v: number) => T + ((v - lo) / (hi - lo)) * (h - T - B);
  const pts = weeks.map((p, i) => [x(i), y(p.value)] as const);
  const last = pts[n - 1];
  const first = weeks[0];
  const newest = weeks[n - 1];
  if (!first || !newest || !last) return null;
  return (
    <svg className="trend" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Team average to par, week by week this season, from ${toPar(first.value)} in the week of ${day(first.start)} to ${toPar(newest.value)} in the week of ${day(newest.start)}. Season ${toPar(season)}. Higher on the chart is better.`}>
      <line className="gl" x1={L} x2={w - R + 8} y1={h - B + 6} y2={h - B + 6} />
      <line className="av" x1={L} x2={w - R + 8} y1={y(season)} y2={y(season)} />
      <text className="avl" x={w - R + 12} y={y(season) + 4}>
        {toPar(season)}
      </text>
      <path className="ln" d={'M' + pts.map((p) => `${Math.round(p[0] * 10) / 10} ${Math.round(p[1] * 10) / 10}`).join(' L')} />
      {pts.map((p, i) => (
        <circle key={weeks[i]!.start} className={'d' + (i === n - 1 ? ' last' : '')} cx={p[0]} cy={p[1]} r={i === n - 1 ? 4.6 : 3.1} />
      ))}
      <text className="lv" x={last[0]} y={last[1] - 10} textAnchor="middle">
        {toPar(newest.value)}
      </text>
      {weeks.map((p, i) => {
        const m = day(p.start).slice(0, 3);
        if (i > 0 && day(weeks[i - 1]!.start).slice(0, 3) === m) return null;
        return (
          <text key={p.start} className="mo" x={x(i)} y={h - 4} textAnchor={i === 0 ? 'start' : 'middle'}>
            {m}
          </text>
        );
      })}
    </svg>
  );
}

const TOUR_WORDS: Record<ChTourRow['id'], { label: string; unit: string; fmt: (v: number) => string }> = {
  scoring_par_3: { label: 'Par 3s', unit: 'a hole', fmt: (v) => signed2(v) },
  scoring_par_4: { label: 'Par 4s', unit: 'a hole', fmt: (v) => signed2(v) },
  scoring_par_5: { label: 'Par 5s', unit: 'a hole', fmt: (v) => signed2(v) },
  penalty_rate_per_round: { label: 'Penalty strokes', unit: 'a round', fmt: (v) => formatFixed(v, 1) },
  big_number_rate: { label: 'Double or worse', unit: 'of holes', fmt: (v) => `${formatFixed(v, 1)}%` },
  opening_hole_delta: { label: 'First hole', unit: 'vs average hole', fmt: (v) => signed2(v) },
};
function signed2(v: number): string {
  return `${v < 0 ? MINUS : '+'}${formatFixed(Math.abs(v), 2)}`;
}

function CourseRow({ row, season, readCount, onCourse }: { row: CourseHistoryRow; season: number; readCount: number; onCourse: (id: string) => void }) {
  const d = Math.round((row.value - season) * 10) / 10;
  return (
    <button data-ctl="CTL-P013-242" type="button" className="cr tapp" data-ch-press-scale=".97" data-ch-team-course={row.id} onClick={() => onCourse(row.id)}>
      <span className="cn">
        <b>{row.name}</b>
        <span>
          {row.rounds} rounds · last {day(row.last)}
          {readCount ? ` · ${readCount} ${pluralWord(readCount, 'read', 'reads')}` : ''}
        </span>
      </span>
      <span className="cv">
        <b className="ch-num">{toPar(row.value)}</b>
        <span className={d > 0 ? 'l' : d < 0 ? 'g' : 'e'}>{d ? `${formatFixed(Math.abs(d), 1)} ${d > 0 ? 'over' : 'under'} season` : 'Level with season'}</span>
      </span>
      <Chevron />
    </button>
  );
}

/** The Course tab: scoring history, the reads with no spot, team against Tour, courses (S-TEAM.course). */
export function CourseCard({ data, initialAll = false, onRead, onCourse, onRetry }: { initialAll?: boolean; data: ChTeamBoardData; onRead: (id: string) => void; onCourse: (id: string) => void; onRetry?: () => void }) {
  const phone = useChPhone();
  const card = useRef<HTMLElement | null>(null);
  useContentIn(card, 'course', '.ch, .cmh, .crsw, .cmr, .shpw');
  const [allCourses, setAllCourses] = useState(initialAll);
  const [allReads, setAllReads] = useState(initialAll);
  const list = data.players.list;
  const reads = courseReads(list);
  const byId = new Map<string, ChTeamPlayer>(list.map((p) => [p.id, p]));
  const history = data.course.history;
  const season = history?.season ?? 0;
  const failed = (
    <div role="status">
      <Notice title="This part didn’t load" onRetry={onRetry} />
    </div>
  );
  const chip =
    history?.last4 == null ? (
      <Badge>Early season</Badge>
    ) : (
      <Badge tone={history.last4 < season ? 'positive' : history.last4 > season ? 'warning' : 'neutral'}>Last 4 weeks {toPar(history.last4)}</Badge>
    );
  const courses = history?.courses ?? [];
  const shownCourses = allCourses ? courses : courses.slice(0, COURSE_CAP);
  const shownReads = allReads ? reads : reads.slice(0, READ_CAP);
  const courseReadCount = (row: CourseHistoryRow) => reads.filter((r) => r.courseId === row.id).length;
  const historyBlock = history ? (
    <div className="cmh">
      <div className="cmk">
        <b className="ch-num">{toPar(season)}</b>
        <span>
          a round to par
          <br />
          This season · {history.rounds} rounds
        </span>
        {chip}
      </div>
      <Trend history={history} />
      <ChartValues title="Weekly team scores" headings={['Week of', 'Average to par']} rows={history.weeks.map((p) => [day(p.start), toPar(p.value)])} />
      <div className="tkey">
        <span>
          <i className="kl" />
          Team, week by week
        </span>
        <span>
          <i className="ka" />
          Season
        </span>
        <span>Higher is better</span>
      </div>
    </div>
  ) : (
    failed
  );
  const coursesBlock = history ? (
    <div className="crsw">
      <div className="subh is-seated">
        <BrassSeat icon={MapPin} size="sm" />
        Courses this season · {courses.length}
      </div>
      <div className="crs">
        {shownCourses.map((row) => (
          <CourseRow key={row.id} row={row} season={season} readCount={courseReadCount(row)} onCourse={onCourse} />
        ))}
      </div>
      {courses.length > COURSE_CAP && (
        <button data-ctl="CTL-P013-243" type="button" className="more" aria-expanded={allCourses} data-ch-team-more="courses" onClick={() => setAllCourses((v) => !v)}>
          {allCourses ? 'Show fewer' : `Show all ${courses.length} courses`}
        </button>
      )}
    </div>
  ) : null;
  const readsBlock = (
    <div className="cmr">
      <div className="subh is-seated">
        <BrassSeat icon={ShipWheel} size="sm" />
        What CoachHelm sees here{reads.length ? ` · ${reads.length} open ${pluralWord(reads.length, 'read', 'reads')}` : ''}
      </div>
      <div className="rds">
        {shownReads.map((r) => {
          const p = byId.get(r.playerId);
          return p ? <ReadRow key={r.id} player={p} read={r} onOpen={onRead} drill /> : null;
        })}
        {!reads.length && <p className="nordss">No course or scoring reads yet. Penalties, big numbers, par scoring and the first hole get read once a player has enough rounds to stand behind it.</p>}
      </div>
      {reads.length > READ_CAP && (
        <button data-ctl="CTL-P013-244" type="button" className="more" aria-expanded={allReads} data-ch-team-more="reads" onClick={() => setAllReads((v) => !v)}>
          {allReads ? 'Show fewer' : `Show ${reads.length - READ_CAP} more`}
        </button>
      )}
    </div>
  );
  const against = (
    <div className="shpw">
      {/* These six read each player's standing row, which covers every round on file (`loadPlayersStandingMap`): not the season's
          rounds the trend above reads, so the heading says so. */}
      <div className="subh is-seated">
        <BrassSeat icon={ChartColumn} size="sm" />
        Team against Tour · all time
      </div>
      <AgainstRows value={data.course.against} failed={failed} />
    </div>
  );
  return (
    <section ref={card} className="card spot cm ch-br-rim" data-spot="" data-ch-team-card="spot" aria-label="Course and scoring">
      <div className="ch">
        <BrassSeat icon="flag" />
        <h2>Course and scoring</h2>
        <span className="meta">Not on the hole · {reads.length ? `${reads.length} open ${pluralWord(reads.length, 'read', 'reads')}` : 'No open reads yet'}</span>
      </div>
      {/* One layout in the DOM (FID-TEAM-20). */}
      {phone ? (
        <div className="ch-htb-coursephone">
          {historyBlock}
          {readsBlock}
          {against}
          {coursesBlock}
        </div>
      ) : (
        <div className="spl ch-htb-coursedesk">
          <div className="spl-l">
            {historyBlock}
            {coursesBlock}
          </div>
          <div className="spl-r">
            {readsBlock}
            {against}
          </div>
        </div>
      )}
    </section>
  );
}

/** The six Tour rows, or the part's own failure; a comparison still on its way waits as its rows' shape (N13-13). */
function AgainstRows({ value, failed }: { value: ChTourRow[] | null | Promise<ChTourRow[] | null>; failed: ReactNode }) {
  if (value != null && 'then' in value)
    return (
      <Suspense fallback={<AgainstWaiting />}>
        <AgainstLanded value={value} failed={failed} />
      </Suspense>
    );
  return <AgainstDrawn rows={value} failed={failed} />;
}

function AgainstLanded({ value, failed }: { value: Promise<ChTourRow[] | null>; failed: ReactNode }) {
  return <AgainstDrawn rows={use(value)} failed={failed} />;
}

function AgainstWaiting() {
  return (
    <div className="shape" role="status" aria-busy="true" aria-label="Loading the Tour comparison">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} aria-hidden="true">
          <Skeleton width={80} height={12} />
          <Skeleton width={36} height={16} radius={4} />
        </div>
      ))}
    </div>
  );
}

function AgainstDrawn({ rows, failed }: { rows: ChTourRow[] | null; failed: ReactNode }) {
  if (!rows) return <>{failed}</>;
  // Each figure is a plain average of the players' own values, so the card says how many (CH-C45): once for the card, and again on a row
  // that fewer players reach.
  const most = Math.max(0, ...rows.map((r) => (r.team == null ? 0 : r.n)));
  return (
    <>
      {most > 0 && <p className="shpn">Each is the {boardPlayerWords(most)}</p>}
      <div className="shape">
        {rows.map((row) => {
          const w = TOUR_WORDS[row.id];
          return (
            <div key={row.id}>
              <span className="sl">{w.label}</span>
              <span className="sv">{row.team == null ? '—' : w.fmt(row.team)}</span>
              {row.team != null && (
                <span className="st">
                  {w.unit}
                  {row.tour != null ? ` · Tour ${w.fmt(row.tour)}` : ''}
                  {row.n < most ? ` · ${boardPlayerWords(row.n)}` : ''}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
