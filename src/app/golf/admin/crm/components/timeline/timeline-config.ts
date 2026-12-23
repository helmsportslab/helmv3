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
  | 'IconPhone'
  | 'IconCalendar'
  | 'IconFileText'
  | 'IconCheckCircle2'
  // Not contact_log's icon: a reply must not look like our own outreach.
  | 'IconMessage'
  | 'IconMonitor'
  | 'IconFlag';

/** What we did, told apart at a glance. An email, and anything not named here, keeps its source's icon. */
export const CONTACT_ICONS: Readonly<Record<string, TimelineIconKey>> = { call: 'IconPhone', text: 'IconMessageSquare', demo: 'IconCalendar', meeting: 'IconCalendar', note: 'IconFileText' };

export const TIMELINE_CONFIG: Record<TimelineSource, TimelineSourceConfig> = {
  contact_log: { iconKey: 'IconMail', label: 'Contact' },
  app_mail: { iconKey: 'IconMail', label: 'App mail' },
  email_event: { iconKey: 'IconMail', label: 'Email' },
  crm_event: { iconKey: 'IconCalendar', label: 'Event' },
  note: { iconKey: 'IconFileText', label: 'Note' },
  task: { iconKey: 'IconCheckCircle2', label: 'Task' },
  reply: { iconKey: 'IconMessage', label: 'Reply' },
  demo_session: { iconKey: 'IconMonitor', label: 'Demo' },
  demo_request: { iconKey: 'IconMessage', label: 'Demo request' },
  booking_open: { iconKey: 'IconCalendar', label: 'Your times' },
  demo_open: { iconKey: 'IconMonitor', label: 'Demo link' },
  stage: { iconKey: 'IconFlag', label: 'Stage' },
};
