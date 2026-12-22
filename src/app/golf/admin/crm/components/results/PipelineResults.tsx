'use client';

/** Results, Pipeline: where everyone stands, how this week went, and who has gone quiet. */
import { useCallback, useMemo } from 'react';
import { getWeeklyKpis, type WeeklyKpiRow } from '@/app/golf/actions/crm-kpis';
import { Button } from '@/components/ui/button';
import { CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { STATUS_CONFIG, type Coach, type CoachStatus } from '../../crm-config';
import { daysAgo, divisionWords } from '../coaches/coach-words';
import { ALL_STAGES, StageWord } from '../coaches/StageMenu';
import { deltaFor, sparkPoints, type WeeklyKpiMetricKey } from '../dashboard/weekly-pulse-math';
import { Facts } from '../shell/Facts';
import { CrmAvatar, CrmCard } from '../shell/parts';
import { Bars, count, Fold, LoadCard, share } from './parts';
import { useLoad } from './use-load';

const WEEK = 7 * 86_400_000;
const OUTSIDE_PIPELINE: readonly CoachStatus[] = ['new_lead', 'won', 'lost', 'nurture'];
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
    const endOfToday = new Date().setHours(23, 59, 59, 999);
    const pipeline = coaches.filter((c) => !OUTSIDE_PIPELINE.includes(c.status));
    const contacted = coaches.filter((c) => c.last_contacted_at);
    return {
      pipeline,
      contacted: contacted.length,
      thisMonth: contacted.filter((c) => now - Date.parse(c.last_contacted_at!) < 30 * 86_400_000).length,
      won: coaches.filter((c) => c.status === 'won').length,
      fresh: coaches.filter((c) => c.status === 'new_lead').length,
      top: coaches.filter((c) => c.priority >= 2).length,
      due: coaches.filter((c) => c.next_follow_up_at && Date.parse(c.next_follow_up_at) <= endOfToday).length,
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

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-busy={loading}>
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
                  <span className="min-w-0 flex-1 text-[15px] leading-5 text-text-primary">{label}</span>
                  <Spark points={sparkPoints(rows, key, 96, 22)} />
                  <span className="w-28 text-right">
                    <span className="block text-[17px] font-semibold leading-6 tabular-nums text-text-primary">{d.current.toLocaleString()}</span>
                    <span className="crm-row-line">{d.previous.toLocaleString()} last week</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </LoadCard>

      <CrmCard title="Gone quiet" note="In your pipeline, no contact in a week" action={s.due > 0 && <Button variant="ghost" onClick={onOpenToday} className={`${CRM_TERTIARY_ACTION_CLASS} -my-2 -mr-2`}>{count(s.due, 'follow-up')} due</Button>}>
        {s.quiet.length === 0 ? <p className="crm-card__empty">{loading ? 'Loading your coaches' : 'Everyone in your pipeline heard from you this week.'}</p> : <Fold rows={s.quiet} first={6}>{people}</Fold>}
      </CrmCard>

      <CrmCard title="Changed most recently">
        {s.recent.length === 0 ? <p className="crm-card__empty">{loading ? 'Loading your coaches' : 'Nobody has left New yet.'}</p> : people(s.recent)}
      </CrmCard>

      <CrmCard title="Divisions"><Fold rows={s.divisions} first={8}>{(rows) => <Bars max={s.divisions[0]?.value} bars={rows.map((b) => ({ ...b, note: share(b.value, total) }))} />}</Fold></CrmCard>
      <CrmCard title="Conferences" note={count(s.conferences.length, 'conference')}>
        <Fold rows={s.conferences} first={8}>{(rows) => <Bars max={s.conferences[0]?.value} bars={rows.map((b) => ({ ...b, note: share(b.value, total) }))} />}</Fold>
      </CrmCard>
    </div>
  );
}

function Spark({ points }: { points: string }) {
  return (
    <svg viewBox="-2 -2 100 26" width={100} height={26} aria-hidden className="shrink-0 text-accent-650 max-sm:hidden">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
