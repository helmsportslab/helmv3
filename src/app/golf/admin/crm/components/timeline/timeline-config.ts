// Which icon and word each kind of history item gets. Icon keys rather than
// components, so this file stays JSX-free. A coach's own actions (a reply, a
// demo visit) are coloured by TimelineItem; everything else is grey.

import type { TimelineSource } from '@/app/golf/admin/crm/types/foundations';

export interface TimelineSourceConfig {
  iconKey: TimelineIconKey;
  label: string;
}

export type TimelineIconKey =
  | 'IconMessageSquare'
  | 'IconMail'
  | 'IconCalendar'
  | 'IconFileText'
  | 'IconCheckCircle2'
  // Not contact_log's icon: a reply must not look like our own outreach.
  | 'IconMessage'
  | 'IconMonitor'
  | 'IconFlag';

export const TIMELINE_CONFIG: Record<TimelineSource, TimelineSourceConfig> = {
  contact_log: { iconKey: 'IconMessageSquare', label: 'Contact' },
  email_event: { iconKey: 'IconMail', label: 'Email' },
  crm_event: { iconKey: 'IconCalendar', label: 'Event' },
  note: { iconKey: 'IconFileText', label: 'Note' },
  task: { iconKey: 'IconCheckCircle2', label: 'Task' },
  reply: { iconKey: 'IconMessage', label: 'Reply' },
  demo_session: { iconKey: 'IconMonitor', label: 'Demo' },
  stage: { iconKey: 'IconFlag', label: 'Stage' },
};
