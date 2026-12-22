'use client';

import { IconCheckCircle2, IconChevronRight } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { SkeletonList } from '@/components/fairway';
import type { WaitingItem } from '@/lib/crm/activity-model';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { useEmailKit } from '../email/email-kit';
import { age, askOf, saidBy, stopButton, waitingKey, whoIs, type InboxCoach, type WaitingList } from '../inbox/use-waiting';
import { CrmAvatar, CrmCard } from '../shell/parts';
import { CrmNotice } from '../shell/CrmNotice';

/** Rows beside the green card; everyone else is one press away in the Inbox. */
const ALSO = 3;

interface AnswerNextProps {
  list: WaitingList;
  coachById: ReadonlyMap<string, InboxCoach>;
  onOpenCoach: (coachId: string) => void;
  onOpenInbox: (person?: string) => void;
}

/** The first thing on Today: the person who has waited longest, on the page's one green card, and who is next. */
export function AnswerNext({ list, coachById, onOpenCoach, onOpenInbox }: AnswerNextProps) {
  const { waiting, error, reload } = list;
  const { write } = useEmailKit();
  if (error) {
    return (
      <CrmNotice
        tone="danger"
        title="Couldn’t work out who is waiting"
        action={<Button variant="ghost" onClick={reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}
      >
        {error}
      </CrmNotice>
    );
  }
  if (!waiting) return <div className="crm-card p-4"><SkeletonList rows={3} label="Loading who is waiting" /></div>;

  const [first, ...rest] = waiting;
  if (!first) {
    return (
      <div className="crm-card flex items-center gap-3 px-4 py-4">
        <IconCheckCircle2 size={20} className="shrink-0 text-accent-700" aria-hidden />
        <p className="crm-row-name">Everyone who got in touch has an answer.</p>
      </div>
    );
  }

  const coachOf = (item: WaitingItem) => (item.coachId ? coachById.get(item.coachId) : undefined);
  const who = whoIs(first, coachOf(first));
  const busy = list.busy === waitingKey(first);
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,453fr)_minmax(0,643fr)] lg:gap-6">
      <section aria-label="Answer next" className="crm-feature">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="crm-feature__kicker">Answer next</h2>
          <p className="crm-feature__kicker tabular-nums">Waiting {age(first.at)}</p>
        </div>
        <Button
          variant="ghost"
          onClick={() => (first.coachId && !first.archived ? onOpenCoach(first.coachId) : onOpenInbox(waitingKey(first)))}
          className="crm-feature__who"
        >
          <span className="min-w-0 flex-1">
            <span className="crm-feature__name block truncate">{who.name}</span>
            <span className="block text-sm leading-5">{askOf(first)}</span>
            {who.school && <span className="block truncate text-sm leading-5 opacity-85">{who.school}</span>}
          </span>
          <IconChevronRight size={18} aria-hidden className="shrink-0 opacity-70" />
        </Button>
        {saidBy(first) ? (
          <p className="mt-3 line-clamp-4 crm-text wrap-anywhere">{saidBy(first)}</p>
        ) : (
          <p className="mt-3 crm-text wrap-anywhere">{first.kind !== 'visit' && 'They left no message. '}{first.email}</p>
        )}
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          {first.stop
            ? <Button variant="ghost" disabled={busy} onClick={stopButton(first, list).run} className="crm-feature__key">{stopButton(first, list).label}</Button>
            : <Button variant="ghost" onClick={() => write({ coachId: first.coachId, waiting: first })} className="crm-feature__key">Answer</Button>}
          {!first.stop && first.kind !== 'visit' && (
            <Button variant="ghost" disabled={busy} onClick={() => list.handle(first, 'answered')} className="crm-feature__quiet">Already answered</Button>
          )}
        </div>
      </section>

      <CrmCard title="Also waiting">
        {rest.length === 0 ? (
          <p className="crm-card__empty">Nobody else. Answer this one and you&rsquo;re caught up.</p>
        ) : (
          <ul className="crm-rows">
            {rest.slice(0, ALSO).map((item) => {
              const w = whoIs(item, coachOf(item));
              return (
                <li key={waitingKey(item)}>
                  <Button variant="ghost" onClick={() => onOpenInbox(waitingKey(item))} className="crm-person">
                    <CrmAvatar name={w.name} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="crm-row-name">{w.name}</span>
                      <span className="crm-row-line">
                        {askOf(item)}{saidBy(item) ? ` · ${saidBy(item)}` : w.school ? ` · ${w.school}` : ''}
                      </span>
                    </span>
                    <span className="crm-row-when">{age(item.at)}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {waiting.length > 1 && (
          <Button variant="ghost" onClick={() => onOpenInbox()} className="crm-more">All {waiting.length} in Inbox</Button>
        )}
      </CrmCard>
    </div>
  );
}
