'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  IconMessageSquare,
  IconMessage,
  IconMail,
  IconCalendar,
  IconFileText,
  IconCheckCircle2,
  IconMonitor,
  IconExternalLink,
} from '@/components/icons';
import type { TimelineItem as TimelineItemType } from '@/app/golf/admin/crm/types/foundations';
import { outcomeLabel, type EmailOutcome } from './build-history';
import { TIMELINE_CONFIG, type TimelineIconKey } from './timeline-config';

// Map icon keys to their resolved components. Keeping this here (rather than
// in timeline-config.ts) means the config file stays JSX-free and importable
// from server contexts if ever needed.
const ICON_MAP: Record<TimelineIconKey, typeof IconMail> = {
  IconMessageSquare,
  IconMessage,
  IconMail,
  IconCalendar,
  IconFileText,
  IconCheckCircle2,
  IconMonitor,
};

interface TimelineItemProps {
  item: TimelineItemType;
  /** What became of an email: delivered, opened, bounced. */
  outcome?: EmailOutcome | null;
  /** The coach, when the list covers a whole school. */
  who?: string;
}

/** Longer than this and the text is folded behind "Show more". */
const LONG_BODY = 220;

export function TimelineItem({ item, outcome, who }: TimelineItemProps) {
  const [open, setOpen] = useState(false);
  const cfg = TIMELINE_CONFIG[item.source];
  const Icon = ICON_MAP[cfg.iconKey];

  const at = new Date(item.occurred_at);
  const date = Number.isNaN(at.getTime()) ? '' : format(at, 'MMM d, yyyy');

  // Build a small metadata footer per source.
  const meta = item.metadata ?? {};
  const metaBits: string[] = [];

  if (item.source === 'crm_event') {
    if (typeof meta.location === 'string' && meta.location) metaBits.push(meta.location);
    if (typeof meta.status === 'string' && meta.status) metaBits.push(meta.status);
    if (typeof meta.outcome === 'string' && meta.outcome) metaBits.push(meta.outcome);
  } else if (item.source === 'task') {
    if (typeof meta.status === 'string' && meta.status) metaBits.push(meta.status);
    if (typeof meta.kind === 'string' && meta.kind) metaBits.push(meta.kind);
    if (typeof meta.priority === 'string' && meta.priority && meta.priority !== 'normal') {
      metaBits.push(`priority: ${meta.priority}`);
    }
    if (typeof meta.due_at === 'string' && meta.due_at) {
      try {
        const d = new Date(meta.due_at);
        metaBits.push(`due ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`);
      } catch { /* noop */ }
    }
  } else if (item.source === 'contact_log' && outcome) {
    const label = outcomeLabel(outcome);
    if (label) metaBits.push(label);
  } else if (item.source === 'email_event') {
    if (typeof meta.recipient_email === 'string' && meta.recipient_email) {
      metaBits.push(meta.recipient_email);
    }
  } else if (item.source === 'note') {
    if (meta.is_pinned === true) metaBits.push('pinned');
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

  return (
    <li className="relative pb-5">
      {/* Dot */}
      <span
        className={cn(
          'absolute left-[-13px] top-0.5 w-[22px] h-[22px] rounded-full flex items-center justify-center bg-surface ring-2',
          cfg.ringColor,
        )}
        aria-hidden="true"
      >
        <Icon size={11} className={cfg.color} />
      </span>

      {/* Body */}
      <div className="ml-4">
        <div className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 text-sm font-medium text-text-primary wrap-anywhere">
            {item.title}
          </span>
          <time dateTime={item.occurred_at} title={Number.isNaN(at.getTime()) ? undefined : format(at, 'PPpp')} className="shrink-0 text-xs tabular-nums text-text-tertiary">
            {date}
          </time>
        </div>
        {who && <p className="text-xs font-medium text-text-secondary">{who}</p>}

        {item.body && (
          <p className={cn('mt-0.5 whitespace-pre-wrap text-xs leading-relaxed text-text-secondary wrap-anywhere', !open && 'line-clamp-3')}>
            {item.body}
          </p>
        )}
        {item.body && item.body.length > LONG_BODY && (
          <Button variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="-ml-2 min-h-11 px-2 text-xs font-medium text-accent-700">
            {open ? 'Show less' : 'Show more'}
          </Button>
        )}

        {(metaBits.length > 0 || meetingUrl) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-caption text-text-tertiary">
            {metaBits.map((bit, i) => (
              <span key={i}>{bit}</span>
            ))}
            {meetingUrl && (
              <a
                href={meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-accent-700 hover:text-text-secondary"
              >
                <IconExternalLink size={10} /> Join meeting
              </a>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
