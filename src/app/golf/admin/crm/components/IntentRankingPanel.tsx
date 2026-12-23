'use client';

/**
 * Today's "Showing interest" card: who asked, wrote back, toured the demo or opened an outreach email, strongest first.
 * It reads the same signs as the Interest column on Coaches, so mail scanners and automatic replies are never in it.
 * A failed read shows as an error, never as "nobody is interested".
 */
import { useEffect, useMemo, useState } from 'react';
import { EmptyState, SkeletonList } from '@/components/fairway';
import { IconMonitor } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { signOrder, signsOf, type SignsByCoach } from '@/lib/crm/coach-signs';
import type { Coach } from '../crm-config';
import { CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { daysAgo } from './coaches/coach-words';
import type { Loaded } from './results/use-load';
import { CrmNotice } from './shell/CrmNotice';
import { CrmAvatar, CrmCard } from './shell/parts';

/** It sits beside the day's work, so it opens on the strongest few. */
const COLLAPSED_ROWS = 5;
const NOBODY: ReadonlySet<string> = new Set();

export function IntentRankingPanel({ signs, coaches, onCoachClick, exclude = NOBODY, onShown }: {
  signs: Loaded<SignsByCoach>;
  coaches: readonly Coach[];
  onCoachClick: (coachId: string) => void;
  /** Coaches already placed higher up the page, left out so nobody is listed twice. */
  exclude?: ReadonlySet<string>;
  /** The coaches this card is showing now, so a list below can leave them out. */
  onShown?: (coachIds: string[]) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { data } = signs;
  // A customer's visit isn't a lead, and neither is a deal that was lost.
  const everyone = useMemo(
    () => (data ? coaches.filter((c) => data[c.id] && c.status !== 'won' && c.status !== 'lost').sort((a, b) => (signOrder(data[b.id]) ?? 0) - (signOrder(data[a.id]) ?? 0)) : []),
    [data, coaches],
  );
  const people = useMemo(() => everyone.filter((c) => !exclude.has(c.id)), [everyone, exclude]);
  const shown = useMemo(() => (expanded ? people : people.slice(0, COLLAPSED_ROWS)), [people, expanded]);
  useEffect(() => { if (data) onShown?.(shown.map((c) => c.id)); }, [data, shown, onShown]);

  return (
    <CrmCard title="Showing interest">
      {!data && !signs.error && <div className="px-4 pb-4"><SkeletonList rows={5} label="Loading who is showing interest" /></div>}
      {!data && signs.error && (
        <div className="px-4 pb-4">
          <CrmNotice tone="danger" title="Couldn't load who is showing interest" action={<Button variant="ghost" type="button" onClick={signs.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>
            {signs.error}
          </CrmNotice>
        </div>
      )}
      {data && everyone.length === 0 && (
        <EmptyState variant="subtle" icon={<IconMonitor size={20} />} title="Nobody yet" description="Coaches show here when they ask for a demo, write back, visit the demo or open an email." />
      )}
      {everyone.length > 0 && people.length === 0 && <p className="crm-card__empty">Everyone showing interest is already listed above.</p>}
      {shown.length > 0 && (
        <>
          <ul className="crm-rows">
            {shown.map((coach) => {
              const did = signsOf(data?.[coach.id]);
              return (
                <li key={coach.id}>
                  <Button variant="ghost" type="button" haptic="none" onClick={() => onCoachClick(coach.id)} className="crm-person">
                    <CrmAvatar name={coach.name || '?'} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="crm-row-name">{coach.name || 'Unnamed coach'}</span>
                      <span className="crm-row-line">{coach.school || 'No school'}</span>
                      <span className="crm-row-line">{did.map((d, i) => (i === 0 ? d.label : d.label.toLowerCase())).join(', ')}</span>
                    </span>
                    <span className="crm-row-when">{daysAgo(did[0]!.at)}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
          {people.length > COLLAPSED_ROWS && (
            <Button variant="ghost" type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="crm-more">
              {expanded ? 'Show fewer' : `Show all ${people.length}`}
            </Button>
          )}
        </>
      )}
    </CrmCard>
  );
}
