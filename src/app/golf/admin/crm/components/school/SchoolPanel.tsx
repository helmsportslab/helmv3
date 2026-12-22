'use client';

/**
 * SchoolPanel: one school, its coaches, and every contact with any of them in
 * one history. Opened by a school's name anywhere in the CRM.
 */
import { useMemo } from 'react';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/fairway';
import type { Coach } from '../../crm-config';
import { daysAgo, divisionWords, roleWords } from '../coaches/coach-words';
import { StageWord } from '../coaches/StageMenu';
import { sameGroupKey } from '../group-coaches';
import { Facts } from '../shell/Facts';
import { CrmAvatar, CrmCard } from '../shell/parts';
import { buildHistory, pickHistory, summarizeHistory, totals } from '../timeline/build-history';
import { HistoryList } from '../timeline/HistoryList';
import { useHistory } from '../timeline/use-history';

interface SchoolPanelProps {
  school: string;
  coaches: Coach[];
  onClose: () => void;
  onCoachClick: (coach: Coach) => void;
  /** Bumped when something was logged. */
  refreshKey?: number;
}

const ROLE_ORDER = ['head_coach', 'director', 'associate_head_coach', 'assistant_coach', 'volunteer'];

function roleRank(coach: Coach): number {
  const rank = ROLE_ORDER.indexOf(coach.role_level ?? '');
  return rank === -1 ? ROLE_ORDER.length : rank;
}

export function SchoolPanel({ school, coaches, onClose, onCoachClick, refreshKey }: SchoolPanelProps) {
  const staff = useMemo(
    () => coaches
      .filter((c) => sameGroupKey(c.school, school))
      .sort((a, b) => roleRank(a) - roleRank(b) || a.name.localeCompare(b.name)),
    [coaches, school],
  );
  const first = staff[0];
  const names = useMemo(() => new Map(staff.map((c) => [c.id, c.name] as const)), [staff]);
  const state = useHistory(staff.map((c) => c.id), refreshKey);
  const entries = useMemo(() => pickHistory(buildHistory(state.history?.items ?? []), 'all'), [state.history]);
  const summary = useMemo(() => summarizeHistory(state.history?.items ?? []), [state.history]);
  const day = (iso: string | null) => (iso ? format(new Date(iso), 'MMM d, yyyy') : undefined);
  const lastBy = (iso: string | null) => {
    const who = names.get(state.history?.items.find((i) => i.occurred_at === iso)?.coach_id ?? '');
    return [who, day(iso)].filter(Boolean).join(', ') || undefined;
  };

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }} side="right" mobileSide="bottom" title={school} customTitle className="crm-panel">
      <div className="crm-panel__top">
        <div className="min-w-0 flex-1 pr-10">
          <Sheet.Title className="crm-section wrap-anywhere">{school}</Sheet.Title>
          <p className="text-sm leading-5 text-text-tertiary">{[divisionWords(first?.division), first?.conference].filter(Boolean).join(', ')}</p>
        </div>
      </div>
      <Sheet.Body className="crm-panel__body" data-vaul-no-drag="">
        <Facts
          facts={[
            { label: 'Last contacted', value: state.history ? daysAgo(summary.lastContactAt) : 'Loading', note: lastBy(summary.lastContactAt) },
            { label: 'Last reply', value: state.history ? daysAgo(summary.lastReplyAt) : 'Loading', note: lastBy(summary.lastReplyAt) },
          ]}
        />
        <CrmCard title={staff.length === 1 ? '1 coach' : `${staff.length} coaches`}>
          <ul className="crm-rows">
            {staff.map((coach) => (
              <li key={coach.id}>
                <Button variant="ghost" onClick={() => onCoachClick(coach)} className="crm-person">
                  <CrmAvatar name={coach.name} />
                  <span className="min-w-0 flex-1">
                    <span className="crm-row-name">{coach.name}</span>
                    <span className="crm-row-line whitespace-normal!">
                      {[roleWords(coach), coach.last_contacted_at ? `contacted ${daysAgo(coach.last_contacted_at).toLowerCase()}` : 'never contacted'].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  <StageWord stage={coach.status} className="shrink-0" />
                </Button>
              </li>
            ))}
          </ul>
        </CrmCard>
        <CrmCard title="History" note={totals(summary)}>
          <HistoryList state={state} entries={entries} names={names} initialRows={12} empty="Nobody here has been contacted." />
        </CrmCard>
      </Sheet.Body>
    </Sheet>
  );
}
