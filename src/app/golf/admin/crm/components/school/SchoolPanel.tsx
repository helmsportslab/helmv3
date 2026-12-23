'use client';

/**
 * SchoolPanel: one school, its coaches, and every contact with any of them in
 * one history. Opened by a school's name anywhere in the CRM.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { createClient } from '@/lib/supabase/client';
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
import { lastWords, useHistory, type HistoryState } from '../timeline/use-history';

interface SchoolPanelProps {
  school: string;
  coaches: Coach[];
  onClose: () => void;
  onCoachClick: (coach: Coach) => void;
  /** Bumped when something was logged. */
  refreshKey?: number;
  /** A card of its own between the dates and the coaches: what they use. */
  children?: ReactNode;
}

const ROLE_ORDER = ['head_coach', 'director', 'associate_head_coach', 'assistant_coach', 'volunteer'];

function roleRank(coach: Coach): number {
  const rank = ROLE_ORDER.indexOf(coach.role_level ?? '');
  return rank === -1 ? ROLE_ORDER.length : rank;
}

export function SchoolPanel({ school, coaches, onClose, onCoachClick, refreshKey, children }: SchoolPanelProps) {
  const staff = useMemo(
    () => coaches
      .filter((c) => sameGroupKey(c.school, school))
      .sort((a, b) => roleRank(a) - roleRank(b) || a.name.localeCompare(b.name)),
    [coaches, school],
  );
  // Archived coaches are in no list, but what was said to them is part of the school's history.
  const [archived, setArchived] = useState<Coach[] | 'failed' | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setArchived(null);
    createClient().from('crm_coaches').select('*').eq('is_archived', true).ilike('school', `%${school.trim().replace(/[\\%_]/g, '\\$&')}%`).order('name').limit(200).then(({ data, error }) => {
      if (cancelled) return;
      setArchived(error ? 'failed' : (data as Coach[]).filter((c) => sameGroupKey(c.school, school)));
    });
    return () => { cancelled = true; };
  }, [school, tries]);
  const everyone = useMemo(() => [...staff, ...(Array.isArray(archived) ? archived : []).filter((c) => !staff.some((s) => s.id === c.id))], [staff, archived]);
  const first = everyone[0];
  const names = useMemo(() => new Map(everyone.map((c) => [c.id, c.name] as const)), [everyone]);
  const read = useHistory(everyone.map((c) => c.id), refreshKey);
  // Until the archived coaches are read, or when that fails, "Never" could be wrong.
  const state = useMemo<HistoryState>(() => ({
    ...read,
    history: !read.history || archived === null ? null
      : archived === 'failed' ? { ...read.history, failedSources: [...read.history.failedSources, 'archived coaches'] }
      : read.history,
    retry: () => { read.retry(); if (archived === 'failed') setTries((n) => n + 1); },
  }), [read, archived]);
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
            { label: 'Last contacted', value: lastWords(state, summary.lastContactAt), note: lastBy(summary.lastContactAt) },
            { label: 'Last reply', value: lastWords(state, summary.lastReplyAt), note: lastBy(summary.lastReplyAt) },
          ]}
        />
        {children}
        <CrmCard title={`${staff.length} coach${staff.length === 1 ? '' : 'es'}${everyone.length > staff.length ? `, ${everyone.length - staff.length} archived` : ''}`}>
          <ul className="crm-rows">
            {everyone.map((coach) => (
              <li key={coach.id}>
                <Button variant="ghost" onClick={() => onCoachClick(coach)} className="crm-person">
                  <CrmAvatar name={coach.name} />
                  <span className="min-w-0 flex-1">
                    <span className="crm-row-name">{coach.name}</span>
                    <span className="crm-row-line whitespace-normal! first-letter:uppercase">
                      {[roleWords(coach), coach.last_contacted_at ? `contacted ${daysAgo(coach.last_contacted_at).toLowerCase()}` : 'never contacted'].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  {coach.is_archived ? <span className="crm-row-when">Archived</span> : <StageWord stage={coach.status} className="shrink-0" />}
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
