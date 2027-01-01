'use client';

import { useRouter } from 'next/navigation';
import { useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import type { PlanArea } from '@/lib/coachhelm/v3/practice-plan/model';
import {
  areaMix,
  dayWords,
  hoursCsv,
  hoursWeeks,
  hoursWords,
  inDays,
  insightWindow,
  INSIGHT_WEEKS,
  LEG_OF_AREA,
  LEG_WORDS,
  type ChAreaRow,
  type ChHoursWeek,
  type ChInsightsData,
  type ChInsightsLimits,
  type ChInsightWeeks,
  type ChSgLeg,
  type ChSgRead,
} from '../../data/practice-insights-shape';
import { plural } from '../../lib/plural';
import { limitsAssumed, weekLimit, weekStartNote } from './insights-limits';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DeltaChip } from '../../ui/DeltaChip';
import { ExportButton } from '../../ui/ExportButton';
import { GroupList, GroupRow } from '../../ui/GroupList';
import { LargeTitle } from '../../ui/LargeTitle';
import { BackLink } from '../../ui/Section';
import { Segmented } from '../../ui/Segmented';
import { EmptyState } from '../../ui/States';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { AREA_WORDS } from './starters';
import { AreaSeat } from './AreaSeat';
import { GameLead, HoursLead, PracticeBoard } from './InsightsWidgets';

export type InsightsView = 'insights' | 'hours';
const HOME = '/golf/dashboard/practice';

const bucketWord = (b: ChAreaRow['bucket']) => (b === 'unassigned' ? 'Unassigned' : b === 'own' ? 'Own work' : AREA_WORDS[b]);
const legOf = (b: ChAreaRow['bucket']): Exclude<ChSgLeg, 'total'> | undefined => (b === 'own' || b === 'unassigned' ? undefined : LEG_OF_AREA[b as PlanArea]);

const seatOf = (b: ChAreaRow['bucket']) => (b === 'unassigned' ? null : b);

/** What the strokes-gained read says when it has no figure: never a zero. */
function sgNone(read: ChSgRead): string | null {
  if (read.status === 'failed') return 'Strokes gained didn’t load';
  if (read.status === 'none') return 'No rounds in this window';
  if (read.status === 'thin') return `${plural(read.rounds, 'round')} in this window; strokes gained needs 3 from a player`;
  return null;
}

/** The strokes-gained change on an area's part of the game: painted only past its standard error (`DeltaChip`). */
function SgValue({ read, leg, weeks }: { read: ChSgRead; leg: ChSgLeg | undefined; weeks: ChInsightWeeks }) {
  if (!leg || read.status !== 'ready' || read.change[leg] == null) return null;
  return <DeltaChip value={read.change[leg]} se={read.se[leg]} better="higher" unit="sg" against={`than the ${weeks} weeks before`} />;
}

function SgCell({ read, leg, weeks }: { read: ChSgRead; leg: ChSgLeg | undefined; weeks: ChInsightWeeks }) {
  const v = SgValue({ read, leg, weeks });
  return v ? <td className="ch-num is-n">{v}</td> : <td className="ch-num is-n ch-pin-tbl__none">—</td>;
}

/** "21% · SG +0.4" under a phone row's time: the share, and the strokes-gained change when there is one. */
function ShareLine({ pct, read, leg, weeks }: { pct: number; read: ChSgRead; leg: ChSgLeg | undefined; weeks: ChInsightWeeks }) {
  const sg = SgValue({ read, leg, weeks });
  return (
    <span className="ch-pin-row__s ch-num">
      {pct}%
      {sg && (
        <>
          {' · SG '}
          {sg}
        </>
      )}
    </span>
  );
}

/**
 * #2929: on a phone each table is a grouped list (DESIGN_LANGUAGE law 6, §10 "tables on phone"): the name on the left with its
 * secondary words under it, the one figure that matters on the right with the rest of the row's figures under it.
 */
function PhoneRow({ seat, title, sub, value, detail, planned = false }: { seat?: ReactNode; title: ReactNode; sub?: ReactNode; value: ReactNode; detail?: ReactNode; planned?: boolean }) {
  return (
    <GroupRow twoLine className={'ch-pin-row' + (planned ? ' is-planned' : '')}>
      {seat}
      <span className="ch-pin-row__l">
        <span className="ch-pin-row__t">{title}</span>
        {sub && <span className="ch-pin-row__s">{sub}</span>}
      </span>
      <span className="ch-pin-row__r">
        <span className="ch-pin-row__v ch-num">{value}</span>
        {detail}
      </span>
    </GroupRow>
  );
}

function InsightsTab({ data, weeks, phone }: { data: ChInsightsData; weeks: ChInsightWeeks; phone: boolean }) {
  const w = insightWindow(data.today, weeks);
  const mix = useMemo(() => areaMix(data.practices, w.from, w.to), [data.practices, w.from, w.to]);
  const read = data.sg[weeks].team;
  if (mix.practices === 0) {
    // This tab counts a practice once it has started; Planned hours counts it from the day it is published. With only coming ones
    // in the window, saying there is no published practice contradicted the tab beside it.
    const coming = data.practices.filter((p) => p.upcoming && inDays(p, w.from, w.to)).length;
    return (
      <div className="ch-br-empty">
      <EmptyState
        size="page"
        shape="chart"
        title={coming ? 'No published practice has started in these weeks' : 'No published practice in these weeks'}
        body={
          coming
            ? `${plural(coming, 'published practice')} still to come. Minutes show here once a practice starts, beside the team’s strokes gained. Planned hours counts them now.`
            : 'Insights reads published plans. Publish a plan and its minutes show here once the practice starts, beside the team’s strokes gained.'
        }
        action={<Button data-ctl="CTL-P017-145" href={HOME}>Go to Practice</Button>}
      />
      </div>
    );
  }
  const none = sgNone(read);
  // No part has a figure: the line above the table says why, and a column of dashes would say nothing.
  const anySg = read.status === 'ready' && Object.values(read.change).some((v) => v != null);
  const breaks = mix.breakMinutes > 0 ? ` (${hoursWords(mix.breakMinutes)})` : '';
  if (phone) {
    const totalSg = SgValue({ read, leg: 'total', weeks });
    return (
      <>
      <div className="ch-prw-pair">
        <SectionBoundary surface="practice.insights.lead" label="Time against strokes" code="CH-13204">
          <GameLead data={data} weeks={weeks} />
        </SectionBoundary>
        <SectionBoundary surface="practice.insights.board" label="Practice by practice" code="CH-13204">
          <PracticeBoard data={data} weeks={weeks} />
        </SectionBoundary>
      </div>
      <section className="ch-prc-card ch-pin-areas" aria-labelledby="ch-pin-areas-h">
        <header className="ch-pin-week__h">
          <div>
            <h2 id="ch-pin-areas-h" className="ch-pin-h">
              Minutes by area
            </h2>
            <p className="ch-pin-sub ch-num">
              {plural(mix.practices, 'practice')} · {dayWords(w.from)} to {dayWords(data.today)}
            </p>
          </div>
          <p className="ch-pin-week__t ch-num" data-ch="areas-total">
            <b>{hoursWords(mix.total)}</b>
            {totalSg && (
              <span className="ch-pin-week__sg">
                SG {totalSg}
              </span>
            )}
          </p>
        </header>
        {none && <p className="ch-pin-sg is-none">{none}</p>}
        <GroupList inset="0" className="ch-pin-list">
          {mix.rows.map((r) => {
            const leg = legOf(r.bucket);
            return (
              <PhoneRow
                key={r.bucket}
                seat={<AreaSeat part={seatOf(r.bucket)} />}
                title={bucketWord(r.bucket)}
                sub={leg && anySg ? LEG_WORDS[leg] : undefined}
                value={hoursWords(r.minutes)}
                detail={<ShareLine pct={r.pct} read={read} leg={leg} weeks={weeks} />}
              />
            );
          })}
        </GroupList>
        <p className="ch-pin-foot">
          {anySg && `SG: a round, against the ${weeks} weeks before; tournament and qualifying rounds. `}Breaks left out{breaks}.
        </p>
      </section>
      </>
    );
  }
  return (
    <>
      <div className="ch-prw-pair">
        <SectionBoundary surface="practice.insights.lead" label="Time against strokes" code="CH-13204">
          <GameLead data={data} weeks={weeks} />
        </SectionBoundary>
        <SectionBoundary surface="practice.insights.board" label="Practice by practice" code="CH-13204">
          <PracticeBoard data={data} weeks={weeks} />
        </SectionBoundary>
      </div>
    <section className="ch-prc-card ch-pin-areas" aria-labelledby="ch-pin-areas-h">
      <h2 id="ch-pin-areas-h" className="ch-pin-h">Minutes by area</h2>
      <p className="ch-pin-sub ch-num">
        {plural(mix.practices, 'practice')} · {dayWords(w.from)} to {dayWords(data.today)}
      </p>
      {none && <p className="ch-pin-sg is-none">{none}</p>}
      <table className="ch-pin-tbl">
        <thead>
          <tr>
            <th scope="col">Area</th>
            <th scope="col" className="is-n">
              Time
            </th>
            <th scope="col" className="is-n">
              Share
            </th>
            {anySg && (
              <th scope="col" className="is-n">
                SG change
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {mix.rows.map((r) => {
            const leg = legOf(r.bucket);
            return (
              <tr key={r.bucket} data-bucket={r.bucket}>
                <th scope="row">
                  <span className="ch-pin-tbl__a">
                    <AreaSeat part={seatOf(r.bucket)} />
                    <span>
                      <span className="ch-pin-tbl__d">{bucketWord(r.bucket)}</span>
                      {leg && anySg && <span className="ch-pin-tbl__p">{LEG_WORDS[leg]}</span>}
                    </span>
                  </span>
                </th>
                <td className="ch-num is-n">{hoursWords(r.minutes)}</td>
                <td className="ch-num is-n">
                  <span className="ch-pin-tbl__bar" aria-hidden="true">
                    <i style={{ ['--ch-prw-to' as string]: `${100 - r.pct}%` }} />
                  </span>
                  <span className="ch-pin-tbl__pct">{r.pct}%</span>
                </td>
                {anySg && <SgCell read={read} leg={leg} weeks={weeks} />}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="ch-num is-n">{hoursWords(mix.total)}</td>
            <td className="ch-num is-n">100%</td>
            {anySg && <SgCell read={read} leg="total" weeks={weeks} />}
          </tr>
        </tfoot>
      </table>
      <p className="ch-pin-foot">
        {anySg && `SG change: the team’s strokes gained a round in these ${weeks} weeks against the ${weeks} before, tournament and qualifying rounds only. `}Unassigned blocks have no drill and no area. Breaks are left out{breaks}.
      </p>
    </section>
    </>
  );
}

/** Calendar's Practice hours: where a team's division and season are set (PRAC-3), and the log of what each player attended (practice-77). */
const HOURS_SETTINGS = '/golf/dashboard/calendar/hours';

function WeekCard({ week, today, limits, phone, ruled }: { /** The newest week under its limit says the limit; the weeks before it under the same one don't say it again. */ ruled: boolean; week: ChHoursWeek; today: string; limits: ChInsightsLimits; phone: boolean }) {
  // PRAC-3: the week against the team's own limit for the part of the season its Monday is in, never a flat 20 h.
  const read = weekLimit(limits, week, today);
  const over = read.overMin != null;
  const current = today >= week.monday && today <= week.sunday;
  return (
    <section className="ch-prc-card ch-pin-week" aria-label={`Week of ${dayWords(week.monday)}`}>
      <header className="ch-pin-week__h">
        <div>
          <h3 className="ch-pin-h">
            Week of {dayWords(week.monday)}
            {current && <Badge tone="neutral">This week</Badge>}
          </h3>
          <p className="ch-pin-sub ch-num">
            {dayWords(week.monday, { month: 'short', day: 'numeric' })} to {dayWords(week.sunday, { month: 'short', day: 'numeric' })}
            {week.plannedMinutes > 0 && (
              <>
                {' · '}
                <span className="ch-pin-nw">{hoursWords(week.plannedMinutes)} still planned</span>
              </>
            )}
          </p>
        </div>
        <p className={'ch-pin-week__t ch-num' + (over ? ' is-over' : '')} data-ch="week-limit">
          <b>{hoursWords(week.minutes)}</b> {read.figure}
        </p>
      </header>
      {read.warn && (
        <p className="ch-pin-warn ch-num" data-ch="week-over">
          {read.warn}
        </p>
      )}
      {(ruled || read.daysOff) && (
        <p className="ch-pin-sub ch-num" data-ch="week-rule">
          {ruled && read.rule}
          {read.daysOff && <span className={read.shortOfDaysOff ? 'ch-pin-short' : undefined}> {read.daysOff}</span>}
        </p>
      )}
      {week.rows.length === 0 ? (
        <p className="ch-pin-sg is-none">No published practice this week.</p>
      ) : phone ? (
        <>
          <GroupList inset="0" className="ch-pin-list">
            {week.rows.map((p) => (
              <PhoneRow
                key={p.planId}
                planned={p.upcoming}
                title={`${dayWords(p.day, { weekday: 'short' })} ${Number(p.day.slice(8))}`}
                sub={`${p.title}${p.upcoming ? ' · Planned' : ''}`}
                value={`${p.minutes} min`}
                detail={
                  <span className="ch-pin-row__s ch-num">
                    {p.allDay ? 'All day' : `${p.start} to ${p.end}${p.endsNextDay ? ' (next day)' : ''}`}
                    {p.ownMinutes ? ` · own ${p.ownMinutes}` : ''}
                  </span>
                }
              />
            ))}
          </GroupList>
          <p className="ch-pin-sub ch-num" data-ch="week-total">
            Week {week.minutes} min · own work {week.ownMinutes || '—'}
          </p>
        </>
      ) : (
        <table className="ch-pin-tbl">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Start</th>
              <th scope="col">End</th>
              <th scope="col" className="is-n">
                Minutes
              </th>
              <th scope="col" className="is-n">
                Own work
              </th>
            </tr>
          </thead>
          <tbody>
            {week.rows.map((p) => (
              <tr key={p.planId} className={p.upcoming ? 'is-planned' : undefined}>
                <th scope="row">
                  <span className="ch-pin-tbl__d">{`${dayWords(p.day, { weekday: 'short' })} ${Number(p.day.slice(8))}`}</span>
                  <span className="ch-pin-tbl__p">
                    {p.title}
                    {p.upcoming && ' · Planned'}
                  </span>
                </th>
                <td className="ch-num">{p.allDay ? 'All day' : p.start}</td>
                <td className="ch-num">{p.allDay ? '—' : `${p.end}${p.endsNextDay ? ' (next day)' : ''}`}</td>
                <td className="ch-num is-n">{p.minutes}</td>
                <td className="ch-num is-n">{p.ownMinutes || '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={3}>
                Week
              </th>
              <td className="ch-num is-n">{week.minutes}</td>
              <td className="ch-num is-n">{week.ownMinutes || '—'}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </section>
  );
}

function HoursTab({ data, weeks, phone }: { data: ChInsightsData; weeks: ChInsightWeeks; phone: boolean }) {
  const w = insightWindow(data.today, weeks);
  const list = useMemo(() => hoursWeeks(data.practices, w.from, w.to), [data.practices, w.from, w.to]);
  const any = list.some((wk) => wk.rows.length > 0);
  const ruleOf = (wk: ChHoursWeek) => weekLimit(data.limits, wk, data.today).rule;
  const assumed = limitsAssumed(data.limits, list);
  const note = weekStartNote(data.limits);
  // What the page is, and what it assumes: under the answer, or first when there is no answer yet.
  const notes = (
    <>
      <div className="ch-pin-draft" role="note">
        <b>Draft for compliance, not a certified record</b>
        <span>Planned minutes from published plans, Monday to Sunday on the team’s clock, read against the limits in Calendar › Practice hours. Planned practice, not attendance.{note ? ` ${note}` : ''}</span>
      </div>
      {assumed && (
        <p className="ch-pin-assumed" role="note" data-ch="limits-assumed">
          {assumed}{' '}
          <Button data-ctl="CTL-P017-170" variant="ghost" size="sm" href={HOURS_SETTINGS}>
            Set your division and season in Calendar › Practice hours
          </Button>
        </p>
      )}
      <div className="ch-pin-tools">
        <ExportButton data-ctl="CTL-P017-146" file={() => hoursCsv(list, data.teamName, { from: w.from, to: w.to })} done={(f) => `Planned hours exported · ${plural(f.rows.length, 'practice')}`} failed="Couldn’t export the planned hours" code="CH-13204" surface="practice.insights.hours" label="Export CSV" />
        <Button data-ctl="CTL-P017-281" variant="ghost" size="sm" href={HOURS_SETTINGS}>
          Hours each player attended
        </Button>
      </div>
    </>
  );
  return (
    <div className="ch-pin-hours">
      {!any ? (
        <>
        {notes}
        <div className="ch-br-empty"><EmptyState size="page" shape="week" title="No published practice in these weeks" body="Planned hours read published plans. Publish a plan and its minutes show here." action={<Button data-ctl="CTL-P017-107" href={HOME}>Go to Practice</Button>} /></div>
        </>
      ) : (
        <>
          <SectionBoundary surface="practice.insights.weeks" label="Week by week" code="CH-13204">
            <HoursLead data={data} weeks={weeks} />
          </SectionBoundary>
          {notes}
          <div className="ch-pin-weeks">
            {list.map((wk, i) => (
              <WeekCard key={wk.monday} week={wk} today={data.today} limits={data.limits} phone={phone} ruled={list.findIndex((o) => ruleOf(o) === ruleOf(wk)) === i} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Practice insights (RULES.md E, F1 and F2), a coach's: where the planned minutes went with the team's strokes gained beside them,
 * and the planned hours a week (Planned hours: Calendar's Practice hours is the attended log, a different record). The window and the tab are the address's (`?view=hours&weeks=2`), kept in place with
 * `replaceState` so a switch never reloads the page: every window was read at once.
 */
export function InsightsPage({ data, view: initialView = 'insights', weeks: initialWeeks = 4 }: { data: ChInsightsData; view?: InsightsView; weeks?: ChInsightWeeks }) {
  const phone = useChPhone();
  const router = useRouter();
  const [view, setView] = useState<InsightsView>(initialView);
  const [weeks, setWeeks] = useState<ChInsightWeeks>(initialWeeks);
  // Back from a plan draws the page's first read again: the address still holds the view and the weeks that were picked.
  useLayoutEffect(() => {
    const q = new URL(window.location.href).searchParams;
    const w = q.get('weeks');
    if (q.get('view') === 'hours') setView('hours');
    if (w === '2' || w === '6') setWeeks(w === '2' ? 2 : 6);
  }, []);
  const remember = (v: InsightsView, k: ChInsightWeeks) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (v === 'hours') url.searchParams.set('view', 'hours');
    else url.searchParams.delete('view');
    if (k === 4) url.searchParams.delete('weeks');
    else url.searchParams.set('weeks', String(k));
    // Null, never this entry's own state: only then does Next's router learn the address, for a later Back to this page.
    window.history.replaceState(null, '', url);
  };
  // Planned hours, never "Practice hours": that name is Calendar's log of what was attended (one name, one place).
  const title = view === 'hours' ? 'Planned hours' : 'Practice insights';
  return (
    <main className={'ch-page ch-prc ch-pin' + (phone ? ' is-phone' : '')} data-ch="practice-insights" aria-labelledby="ch-pin-title">
      {phone && <PhoneTop heading={false} title="Insights" back={{ label: 'Practice', onBack: () => router.push(HOME) }} />}
      {!phone && (
        <BackLink data-ctl="CTL-P017-108" href={HOME}>
          Practice
        </BackLink>
      )}
      <header className="ch-prc-h">
        <div>
          <LargeTitle id="ch-pin-title">{title}</LargeTitle>
          <p className="ch-prc-h__line">From published plans{data.teamName ? ` · ${data.teamName}` : ''}</p>
        </div>
      </header>
      <div className="ch-pin-controls ch-br-seg">
        <Segmented<InsightsView>
          label="Insights or planned hours"
          block={phone}
          value={view}
          redraws
          options={[
            { value: 'insights', label: 'Insights' },
            { value: 'hours', label: 'Planned hours' },
          ]}
          onChange={(v) => {
            setView(v);
            remember(v, weeks);
          }}
        />
        <Segmented<string>
          label="Weeks"
          size="sm"
          block={phone}
          value={String(weeks)}
          options={INSIGHT_WEEKS.map((k) => ({ value: String(k), label: `${k} weeks` }))}
          onChange={(v) => {
            const k = Number(v) as ChInsightWeeks;
            setWeeks(k);
            remember(view, k);
          }}
        />
      </div>
      {view === 'hours' ? <HoursTab data={data} weeks={weeks} phone={phone} /> : <InsightsTab data={data} weeks={weeks} phone={phone} />}
    </main>
  );
}
