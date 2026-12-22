'use client';

/**
 * SchoolPanel — one school: its coaches, and every contact with any of them in
 * one history. Opened by a school's name anywhere in the CRM.
 */
import { useMemo } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Sheet, StatusPill } from '@/components/fairway';
import { STATUS_CONFIG, type Coach } from '../../crm-config';
import { sameGroupKey } from '../group-coaches';
import { CoachTimeline } from '../timeline/CoachTimeline';

interface SchoolPanelProps {
  school: string;
  coaches: Coach[];
  onClose: () => void;
  onCoachClick: (coach: Coach) => void;
}

const ROLE_ORDER = ['head_coach', 'director', 'associate_head_coach', 'assistant_coach', 'volunteer'];

function roleRank(coach: Coach): number {
  const rank = ROLE_ORDER.indexOf(coach.role_level ?? '');
  return rank === -1 ? ROLE_ORDER.length : rank;
}

export function SchoolPanel({ school, coaches, onClose, onCoachClick }: SchoolPanelProps) {
  const staff = useMemo(
    () => coaches
      .filter((c) => sameGroupKey(c.school, school))
      .sort((a, b) => roleRank(a) - roleRank(b) || a.name.localeCompare(b.name)),
    [coaches, school],
  );
  const first = staff[0];

  return (
    <Sheet
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      side="right"
      mobileSide="bottom"
      title={school}
      description={[first?.conference, first?.division].filter(Boolean).join(' · ') || undefined}
    >
      <Sheet.Body className="space-y-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <section aria-labelledby="school-coaches">
          <h3 id="school-coaches" className="text-sm font-semibold text-text-primary">
            {staff.length === 1 ? '1 coach' : `${staff.length} coaches`}
          </h3>
          <ul className="mt-2 divide-y divide-border-subtle">
            {staff.map((coach) => (
              <li key={coach.id}>
                <Button
                  variant="ghost"
                  onClick={() => onCoachClick(coach)}
                  className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-3 px-2 py-2.5 text-left hover:bg-surface-tint"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-text-primary">{coach.name}</span>
                    <span className="block truncate text-xs font-normal text-text-secondary">
                      {[
                        coach.title,
                        coach.last_contacted_at
                          ? `Contacted ${formatDistanceToNow(new Date(coach.last_contacted_at), { addSuffix: true })}`
                          : 'Never contacted',
                      ].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <StatusPill tone={coach.status === 'won' ? 'accent' : 'neutral'} size="sm" dot={false}>
                    {STATUS_CONFIG[coach.status]?.label ?? coach.status}
                  </StatusPill>
                </Button>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="school-history">
          <h3 id="school-history" className="mb-3 text-sm font-semibold text-text-primary">Contact history</h3>
          <CoachTimeline coaches={staff} initialRows={12} />
        </section>
      </Sheet.Body>
    </Sheet>
  );
}
