import { classifyEngagement, countsAsHumanEngagement } from './engagement-quality';

interface MailEvent { event_type: string; occurred_at: string }

/** An open or a click, the two things a mail scanner also does. */
export const isLook = (type: string) => type === 'email.opened' || type === 'email.clicked';

/** When a message arrived. An open or a click is measured from here. */
export const arrivedAt = (events: readonly MailEvent[]): string | null =>
  events.filter((e) => e.event_type === 'email.delivered').map((e) => e.occurred_at).sort()[0] ?? null;

/**
 * One message's events without the mail scanners'. A scanner opens it and presses every link within two minutes of
 * delivery, long before anyone reads it. The TypeScript twin of the view v_crm_people_events.
 */
export function peopleEvents<E extends MailEvent>(events: readonly E[]): E[] {
  const referenceAt = arrivedAt(events);
  return events.filter((e) => !isLook(e.event_type) || countsAsHumanEngagement(classifyEngagement({ occurredAt: e.occurred_at, referenceAt })));
}
