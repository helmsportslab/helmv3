'use client';

/** Results, Pipeline: where everyone stands, how this week went, and who has gone quiet. */
import { useCallback, useMemo, useState } from 'react';
import { getWeeklyKpis, type WeeklyKpiRow } from '@/app/golf/actions/crm-kpis';
import { getMeetingPath } from '@/app/golf/actions/crm-meeting-path';
import { MEETING_STEPS } from '@/lib/crm/meeting-path';
import { SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { OUTSIDE_PIPELINE, STATUS_CONFIG, type Coach } from '../../crm-config';
import { daysAgo, divisionWords } from '../coaches/coach-words';
import { ALL_STAGES, StageWord } from '../coaches/StageMenu';
import { deltaFor, sparkPoints, type WeeklyKpiMetricKey } from '../dashboard/weekly-pulse-math';
import { Facts } from '../shell/Facts';
import { CrmAvatar, CrmCard } from '../shell/parts';
import { planToday } from '../today/today-plan';
import { EMAIL_DATES, startOf, type EmailDates } from './dates';
import { count, share } from './numbers';
import { Bars, DateMenu, Fold, LoadCard } from './parts';
import { useLoad } from './use-load';
import { WhoDialog } from './WhoDialog';

const WEEK = 7 * 86_400_000;
const METRICS: ReadonlyArray<{ key: WeeklyKpiMetricKey; label: string }> = [
  { key: 'sent', label: 'Emails sent' },
  { key: 'opened', label: 'Opened' },
  { key: 'clicked', label: 'Clicked' },
  { key: 'replied', label: 'Replies' },
  { key: 'stage_advances', label: 'Moved up a stage' },
];

/** How many coaches there are of each, largest first. */
export function tally(coaches: readonly Coach[], key: (coach: Coach) => string | null | undefined): Array<{ label: string; value: number }> {
  const counts = new Map<string, number>();
  for (const coach of coaches) {
    const label = key(coach);
    if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/** The weekly numbers. The database returns a row for every week, so none at all is a failed read, not a quiet week. */
async function readWeeks(): Promise<WeeklyKpiRow[]> {
  const rows = await getWeeklyKpis(8);
  if (rows.length === 0) throw new Error('The weekly numbers didn’t load.');
  return rows;
}

export function PipelineResults({ coaches, loading, onOpenStages, onOpenNewLeads, onOpenToday, onOpenCoach }: {
  coaches: readonly Coach[];
  loading: boolean;
  onOpenStages: () => void;
  onOpenNewLeads: () => void;
  onOpenToday: () => void;
  onOpenCoach: (coach: Coach) => void;
}) {
  const weeks = useLoad(useCallback(() => readWeeks(), []));
  const s = useMemo(() => {
    const now = Date.now();
    const pipeline = coaches.filter((c) => !OUTSIDE_PIPELINE.includes(c.status));
    const contacted = coaches.filter((c) => c.last_contacted_at);
    return {
      pipeline,
      contacted: contacted.length,
      thisMonth: contacted.filter((c) => now - Date.parse(c.last_contacted_at!) < 30 * 86_400_000).length,
      won: coaches.filter((c) => c.status === 'won').length,
      fresh: coaches.filter((c) => c.status === 'new_lead').length,
      top: coaches.filter((c) => c.priority >= 2).length,
      due: planToday({ waiting: [], coaches, tasks: [], now: new Date(now) }).followUps.length > 0,
      quiet: pipeline
        .filter((c) => !c.last_contacted_at || now - Date.parse(c.last_contacted_at) > WEEK)
        .sort((a, b) => (a.last_contacted_at ?? '').localeCompare(b.last_contacted_at ?? '')),
      recent: coaches.filter((c) => c.status !== 'new_lead').sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6),
      stages: ALL_STAGES.map((stage) => ({ label: STATUS_CONFIG[stage].label, value: coaches.filter((c) => c.status === stage).length })),
      divisions: tally(coaches, (c) => divisionWords(c.division)),
      conferences: tally(coaches, (c) => c.conference),
    };
  }, [coaches]);
  const total = coaches.length;
  const people = (rows: readonly Coach[]) => (
    <ul className="crm-rows">
      {rows.map((c) => (
        <li key={c.id}>
          <Button variant="ghost" onClick={() => onOpenCoach(c)} className="crm-person">
            <CrmAvatar name={c.name} size={32} />
            <span className="min-w-0 flex-1">
              <span className="crm-row-name">{c.name}</span>
              <span className="crm-row-line">{c.school}</span>
            </span>
            <span className="shrink-0 text-right">
              <StageWord stage={c.status} />
              <span className="crm-row-line">{c.last_contacted_at ? daysAgo(c.last_contacted_at) : 'Never contacted'}</span>
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );

  // Before the coaches arrive every number here would read 0.
  if (loading && total === 0) return <div className="crm-card p-4"><SkeletonList rows={8} label="Loading your coaches" /></div>;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <Facts
          facts={[
            { label: 'Coaches', value: total.toLocaleString(), note: `${s.fresh.toLocaleString()} new, ${s.top.toLocaleString()} high priority` },
            { label: 'Contacted', value: s.contacted.toLocaleString(), note: `${share(s.contacted, total)} of them, ${s.thisMonth.toLocaleString()} in the last 30 days` },
            { label: 'In your pipeline', value: s.pipeline.length.toLocaleString(), note: 'Contacted, engaged or considering a proposal' },
            { label: 'Won', value: s.won.toLocaleString(), note: `${share(s.won, s.contacted)} of those contacted` },
          ]}
        />
      </div>

      <WayToAMeeting coaches={coaches} onOpenCoach={onOpenCoach} />

      <CrmCard title="Every stage" note={count(total, 'coach', 'coaches')} action={<Button variant="ghost" onClick={onOpenStages} className={`${CRM_TERTIARY_ACTION_CLASS} -my-2 -mr-2`}>Open the stages</Button>}>
        <Bars bars={s.stages.map((b) => ({ ...b, note: share(b.value, total) }))} />
        {s.fresh > 0 && <Button variant="ghost" onClick={onOpenNewLeads} className="crm-more">See the {s.fresh.toLocaleString()} new leads</Button>}
      </CrmCard>

      <LoadCard title="This week" note="So far, against last week. Emails include Gmail; opens and clicks are the CRM’s own." from={weeks} rows={5} isEmpty={() => false} empty="">
        {(rows) => (
          <ul className="crm-rows">
            {METRICS.map(({ key, label }) => {
              const d = deltaFor(rows, key);
              return (
                <li key={key} className="flex min-h-13 items-center gap-4 px-4">
                  <span className="min-w-0 flex-1 crm-text">{label}</span>
                  <Spark points={sparkPoints(rows, key, 96, 22)} />
                  <span className="w-28 text-right">
                    <span className="block crm-card__title tabular-nums">{d.current.toLocaleString()}</span>
                    <span className="crm-row-line">{d.previous.toLocaleString()} last week</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </LoadCard>

      <CrmCard title="Gone quiet" note="In your pipeline, no contact in a week" action={s.due && <Button variant="ghost" onClick={onOpenToday} className={`${CRM_TERTIARY_ACTION_CLASS} -my-2 -mr-2`}>See who’s due</Button>}>
        {s.quiet.length === 0 ? <p className="crm-card__empty">Everyone in your pipeline heard from you this week.</p> : <Fold rows={s.quiet} first={6}>{people}</Fold>}
      </CrmCard>

      <CrmCard title="Changed most recently">
        {s.recent.length === 0 ? <p className="crm-card__empty">Nobody has left New yet.</p> : people(s.recent)}
      </CrmCard>

      <CrmCard title="Divisions"><Fold rows={s.divisions} first={8}>{(rows) => <Bars max={s.divisions[0]?.value} bars={rows.map((b) => ({ ...b, note: share(b.value, total) }))} />}</Fold></CrmCard>
      <CrmCard title="Conferences" note={count(s.conferences.length, 'conference')}>
        <Fold rows={s.conferences} first={8}>{(rows) => <Bars max={s.conferences[0]?.value} bars={rows.map((b) => ({ ...b, note: share(b.value, total) }))} />}</Fold>
      </CrmCard>
    </div>
  );
}

/** How far coaches get, from the first email to a meeting. Each counts once in every step they reached. */
function WayToAMeeting({ coaches, onOpenCoach }: { coaches: readonly Coach[]; onOpenCoach: (coach: Coach) => void }) {
  const [dates, setDates] = useState<EmailDates>('all');
  const path = useLoad(useCallback(() => getMeetingPath(startOf(dates)), [dates]));
  const [who, setWho] = useState<{ title: string; coaches: Coach[] } | null>(null);
  const byId = useMemo(() => new Map(coaches.map((c) => [c.id, c] as const)), [coaches]);
  // Only coaches in the lists, so a number and the people behind it are the same. An archived one is in neither.
  const steps = MEETING_STEPS.map((step) => ({ ...step, coaches: (path.data?.steps[step.id] ?? []).flatMap((id) => byId.get(id) ?? []) }));
  const contacted = steps[0]!.coaches.length;
  return (
    <LoadCard
      title="The way to a meeting"
      note={path.data?.calendarConnected === false ? 'Times coaches book don’t count yet: connect Google Calendar in Settings.' : 'Coaches who got to each step.'}
      action={<DateMenu value={dates} options={EMAIL_DATES} onChange={setDates} />}
      from={path}
      rows={6}
      className="lg:col-span-2"
      isEmpty={() => steps.every((s) => s.coaches.length === 0)}
      empty="Nobody was contacted in these dates."
    >
      {() => (
        <>
          <Bars
            max={contacted}
            bars={steps.filter((s) => s.id !== 'no_show' || s.coaches.length > 0).map((s) => ({
              label: s.label,
              value: s.coaches.length,
              note: s.id === 'contacted' ? '' : share(s.coaches.length, contacted),
              onPick: s.id !== 'contacted' && s.coaches.length > 0 ? () => setWho({ title: s.label, coaches: s.coaches }) : undefined,
            }))}
          />
          {who && <WhoDialog {...who} onOpenCoach={(id) => { const coach = byId.get(id); if (coach) onOpenCoach(coach); }} onClose={() => setWho(null)} />}
        </>
      )}
    </LoadCard>
  );
}

function Spark({ points }: { points: string }) {
  return (
    <svg viewBox="-2 -2 100 26" width={100} height={26} aria-hidden className="shrink-0 text-accent-650 max-sm:hidden">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
