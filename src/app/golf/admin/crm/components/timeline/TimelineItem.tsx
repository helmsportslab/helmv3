'use client';

import { useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  IconMessageSquare,
  IconMessage,
  IconMail,
  IconPhone,
  IconCalendar,
  IconFileText,
  IconCheckCircle2,
  IconMonitor,
  IconFlag,
  IconExternalLink,
} from '@/components/icons';
import type { TimelineItem as TimelineItemType } from '@/app/golf/admin/crm/types/foundations';
import { CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { oneParagraph, outcomeLabel, type EmailOutcome } from './build-history';
import { SentEmail } from './SentEmail';
import { CONTACT_ICONS, TIMELINE_CONFIG, type TimelineIconKey } from './timeline-config';

/** Things the coach did, which are what you scan a history for. */
const FROM_THEM = new Set(['reply', 'demo_session', 'demo_request', 'booking_open', 'demo_open']);

const words = (raw: string) => raw.replace(/_/g, ' ');

// Map icon keys to their resolved components. Keeping this here (rather than
// in timeline-config.ts) means the config file stays JSX-free and importable
// from server contexts if ever needed.
const ICON_MAP: Record<TimelineIconKey, typeof IconMail> = {
  IconMessageSquare,
  IconMessage,
  IconMail,
  IconPhone,
  IconCalendar,
  IconFileText,
  IconCheckCircle2,
  IconMonitor,
  IconFlag,
};

interface TimelineItemProps {
  item: TimelineItemType;
  /** What became of an email: delivered, opened, bounced. */
  outcome?: EmailOutcome | null;
  /** What they did next. */
  led?: string | null;
  /** Written over the first row of a month. */
  month?: string | null;
  /** The coach, when the list covers a whole school. */
  who?: string;
  /** A menu for the row: what you can do with a note. */
  action?: ReactNode;
}

/** Longer than this and the text is folded behind "Show more". */
const LONG_BODY = 220;

export function TimelineItem({ item, outcome, led, month, who, action }: TimelineItemProps) {
  const [open, setOpen] = useState(false);
  const cfg = TIMELINE_CONFIG[item.source];
  const Icon = ICON_MAP[(item.source === 'contact_log' && CONTACT_ICONS[item.type]) || cfg.iconKey];

  const at = new Date(item.occurred_at);
  const date = Number.isNaN(at.getTime()) ? '' : format(at, 'MMM d');

  // Build a small metadata footer per source.
  const meta = item.metadata ?? {};
  const metaBits: string[] = [];

  if (item.source === 'crm_event') {
    if (typeof meta.location === 'string' && meta.location) metaBits.push(meta.location);
    if (typeof meta.status === 'string' && meta.status) metaBits.push(words(meta.status));
    if (typeof meta.outcome === 'string' && meta.outcome) metaBits.push(words(meta.outcome));
  } else if (item.source === 'task') {
    if (typeof meta.status === 'string' && meta.status) metaBits.push(words(meta.status));
    if (typeof meta.kind === 'string' && meta.kind && meta.kind !== 'general') metaBits.push(words(meta.kind));
    if (typeof meta.priority === 'string' && meta.priority && meta.priority !== 'normal') {
      metaBits.push(`${words(meta.priority)} priority`);
    }
    if (typeof meta.due_at === 'string' && meta.due_at) {
      try {
        const d = new Date(meta.due_at);
        metaBits.push(`due ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`);
      } catch { /* noop */ }
    }
  } else if (item.source === 'contact_log') {
    const label = outcome && outcomeLabel(outcome);
    if (label) metaBits.push(label);
    if (meta.follow_up === true) metaBits.push('follow-up');
    if (typeof meta.next_action === 'string' && meta.next_action) metaBits.push(`next: ${meta.next_action}`);
  } else if (item.source === 'app_mail') {
    if (meta.bounced === true) metaBits.push('Bounced, never arrived');
  } else if (item.source === 'email_event') {
    if (typeof meta.recipient_email === 'string' && meta.recipient_email) {
      metaBits.push(meta.recipient_email);
    }
  } else if (item.source === 'note') {
    if (meta.is_pinned === true) metaBits.push('Kept at the top');
  } else if (item.source === 'reply') {
    // Who actually replied matters — a reply can arrive from an assistant or a
    // secondary address rather than the coach's address of record.
    if (typeof meta.from_address === 'string' && meta.from_address) {
      metaBits.push(meta.from_address);
    }
  }

  const meetingUrl =
    item.source === 'crm_event' && typeof meta.meeting_url === 'string' && meta.meeting_url
      ? meta.meeting_url
      : null;

  const theirs = FROM_THEM.has(item.source);
  return (
    <li className="crm-event" data-theirs={theirs || undefined}>
      {month && <p className="crm-event__month">{month}</p>}
      <span className="crm-event__mark" aria-hidden><Icon size={14} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className={cn('min-w-0 text-sm leading-5 text-text-primary wrap-anywhere', theirs ? 'font-semibold' : 'font-medium')}>
            {item.title}
          </span>
          <time dateTime={item.occurred_at} title={Number.isNaN(at.getTime()) ? undefined : format(at, 'PPpp')} className="crm-row-when">
            {date}
          </time>
        </div>
        {who && <p className="crm-card__note">{who}</p>}

        {item.body && (
          <p className={cn('mt-0.5 whitespace-pre-wrap text-sm leading-5 text-text-secondary wrap-anywhere', !open && 'line-clamp-3')}>
            {open ? item.body : oneParagraph(item.body)}
          </p>
        )}
        {item.body && item.body.length > LONG_BODY && (
          <Button variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`${CRM_TERTIARY_ACTION_CLASS} -ml-3`}>
            {open ? 'Show less' : 'Show more'}
          </Button>
        )}

        {(metaBits.length > 0 || meetingUrl) && (
          <p className="mt-0.5 crm-card__note first-letter:uppercase">
            {metaBits.join(', ')}
            {meetingUrl && (
              <a href={meetingUrl} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex min-h-11 items-center gap-1 font-semibold text-accent-700 lg:min-h-0">
                Join meeting <IconExternalLink size={12} aria-hidden />
              </a>
            )}
          </p>
        )}
        {led && <p className="crm-event__led">{led}</p>}
        {item.source === 'contact_log' && item.type === 'email' && <SentEmail id={meta.contact_log_id as string} title={item.title} />}
      </div>
      {action && <div className="-my-2 -mr-3 shrink-0">{action}</div>}
    </li>
  );
}
