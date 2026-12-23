'use client';

/**
 * TodayQueue: Today's "Reach out" card, the schools to write to next, best fit first (today/reach-out.ts). Write to one,
 * go through ten in a row, or have Gmail send the same first email to ten at a time.
 */
import { useMemo, useState } from 'react';
import { IconMoreHorizontal } from '@/components/icons';
import { DAILY_GOAL } from '@/lib/crm/settings';
import { cn } from '@/lib/utils';
import { Button, IconButton } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SkeletonList } from '@/components/fairway';
import { type Coach, CRM_ASSIGNEES, type CrmAssignee } from '../crm-config';
import { CRM_ICON_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import type { EnrollmentState } from './enrollment-state';
import { useEmailKit } from './email/email-kit';
import { FirstEmailSelect } from './email/FirstEmailSelect';
import { GMAIL_BATCH, GmailBatchDialog } from './email/GmailBatchDialog';
import { CrmAvatar, CrmCard } from './shell/parts';
import { reachOut } from './today/reach-out';
import { OutreachKeys } from './today/OutreachKeys';
import { pace } from './today/today-plan';

/** Rows before "Show all": this list sits under the people already waiting. */
const SHOWN = 5;
const MAX_ROWS = 40;

interface TodayQueueProps {
  coaches: Coach[];
  onCoachClick: (coach: Coach) => void;
  onLogTouch: (coach: Coach) => void;
  onSetAssignee?: (coachId: string, assignee: CrmAssignee | null) => void;
  /** By coach id. A school that a sequence is writing to is left out. */
  enrollmentMap?: Record<string, EnrollmentState>;
  /** Who a sequence is emailing couldn't be read, so nobody was left out for it. */
  enrollmentsFailed?: boolean;
  /** The coaches aren't in yet, so an empty list doesn't mean there is nobody. */
  loading?: boolean;
  /** Coaches already placed higher up the page, left out so nobody is listed twice. */
  exclude?: ReadonlySet<string>;
  /** Someone in a batch got their email. */
  onSent?: (coachId: string) => void;
}

export function TodayQueue({
  coaches, onCoachClick, onLogTouch, onSetAssignee, enrollmentMap, enrollmentsFailed = false, loading = false, exclude, onSent,
}: TodayQueueProps) {
  const { write, gmail, settings } = useEmailKit();
  const [all, setAll] = useState(false);
  const [batch, setBatch] = useState<Coach[] | null>(null);
  const everyone = useMemo(() => reachOut({ coaches, enrollments: enrollmentMap, exclude }), [coaches, enrollmentMap, exclude]);
  const queue = everyone.slice(0, MAX_ROWS);
  const next = everyone.slice(0, GMAIL_BATCH).map((r) => r.coach);

  const goal = settings.dailyGoal ?? DAILY_GOAL;
  const { done, days } = pace({ coaches, goal, left: everyone.length, now: new Date() });

  const note =
    queue.length === 0 ? undefined
    : everyone.length > queue.length ? `Best ${queue.length} of ${everyone.length} schools, one contact each`
    : `${everyone.length} school${everyone.length === 1 ? '' : 's'}, one contact each`;

  return (
    <CrmCard title="Reach out" note={note} action={queue.length > 0 ? <FirstEmailSelect /> : undefined}>
      {enrollmentsFailed && queue.length > 0 && (
        <p role="alert" className="px-4 pb-3 text-sm text-text-secondary">Couldn’t check who a sequence is already emailing. Look at a coach’s history before you write.</p>
      )}
      {goal > 0 && queue.length > 0 && !loading && (
        <div className="px-4 pb-3">
          <progress className="crm-progress w-full" value={Math.min(done, goal)} max={goal} aria-label="Coaches contacted today" />
          <p className="mt-1.5 crm-card__note tabular-nums">
            {done >= goal ? `${done} contacted today, which is your goal.` : `${done} of ${goal} contacted today.`}
            {days !== null && ` At ${goal} a weekday, you’ll reach all ${everyone.length} in ${days <= 5 ? `${days} day${days === 1 ? '' : 's'}` : `${Math.ceil(days / 5)} weeks`}.`}
          </p>
        </div>
      )}
      {next.length > 1 && (
        <OutreachKeys
          tens={gmail.data?.configured ? { count: next.length, who: 'who never had an email', onSend: () => setBatch(next) } : undefined}
          each={{ count: next.length, onWrite: () => write(next.map((c) => ({ coachId: c.id }))) }}
        />
      )}
      {queue.length === 0 ? (
        loading ? (
          <div className="px-4 pb-4"><SkeletonList rows={4} label="Loading who to reach out to" /></div>
        ) : (
          <div className="crm-card__empty">
            <h3 className="font-semibold text-text-primary">All caught up</h3>
            <p>There are no new leads to write to today.</p>
          </div>
        )
      ) : (
        <ol className="crm-rows">
          {(all ? queue : queue.slice(0, SHOWN)).map(({ coach, why }) => (
            <li key={coach.id} className="crm-person-row">
              <Button variant="ghost" type="button" onClick={() => onCoachClick(coach)} className="crm-person">
                <CrmAvatar name={coach.name} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="crm-row-name">{coach.name}</span>
                  <span className="crm-row-line">{coach.school}{coach.title && <span className="max-md:hidden"> · {coach.title}</span>}</span>
                  <span className="crm-row-line max-md:hidden!">{[why, coach.assigned_to].filter(Boolean).join(' · ')}</span>
                  {/* A phone has room for one reason. */}
                  <span className="crm-row-line md:hidden!">{why.split(' · ')[0]}</span>
                </span>
              </Button>
              <Button variant="ghost" type="button" onClick={() => write({ coachId: coach.id })} aria-label={`Write to ${coach.name}`} className={cn(CRM_SECONDARY_ACTION_CLASS, 'shrink-0 px-3')}>Write</Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton variant="default" aria-label={`More for ${coach.name}`} className={cn(CRM_ICON_ACTION_CLASS, 'shrink-0')}>
                    <IconMoreHorizontal size={18} aria-hidden />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="crm-menu">
                  {(coach.cell_phone || coach.phone) && <DropdownMenuItem asChild><a href={`tel:${coach.cell_phone || coach.phone}`}>Call</a></DropdownMenuItem>}
                  <DropdownMenuItem onSelect={() => onLogTouch(coach)}>Log a contact</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onCoachClick(coach)}>Open coach</DropdownMenuItem>
                  {onSetAssignee && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel>Assigned to</DropdownMenuLabel>
                      {[null, ...CRM_ASSIGNEES].map((who) => (
                        <DropdownMenuItem key={who ?? 'none'} selected={(coach.assigned_to ?? null) === who} onSelect={() => onSetAssignee(coach.id, who)}>
                          {who ?? 'Nobody'}
                        </DropdownMenuItem>
                      ))}
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ol>
      )}
      {queue.length > SHOWN && (
        <Button variant="ghost" type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="crm-more">
          {all ? 'Show fewer' : `Show all ${queue.length}`}
        </Button>
      )}
      {batch && <GmailBatchDialog coaches={batch} onSent={(id) => onSent?.(id)} onClose={() => setBatch(null)} />}
    </CrmCard>
  );
}
