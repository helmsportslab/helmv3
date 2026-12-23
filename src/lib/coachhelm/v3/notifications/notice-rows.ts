import { DELIVERY_NOTIFICATION_GROUPS, type DeliveryNotificationKey } from './types';

/**
 * Who can get each notice, and by which way (SET-C9). Settings draws its email and push rows from this, so a coach is never
 * offered a switch that nothing sent to a coach reads, and nothing is sent to someone who has no switch for it.
 *
 * `type` is the kind handed to `sendPushNotification` / `sendEmailNotification`; `key` is the switch those senders read for it
 * (`shouldSendPush`, `shouldSendEmail`). A new golf sender needs its line here: notice-rows.test.ts reads the senders and fails without one.
 *
 * Not here: a player's CoachHelm updates, which have a list of their own, kind by kind (`dispatch.ts`), and what only the bell shows
 * (requests to join, and the day's finished rounds), which has no switch.
 */
export type NoticeRole = 'coach' | 'player';
export interface NoticeSender {
  type: string;
  by: 'email' | 'push';
  to: readonly NoticeRole[];
  key: DeliveryNotificationKey;
}

const BOTH = ['coach', 'player'] as const;
const COACH = ['coach'] as const;
const PLAYER = ['player'] as const;

export const NOTICE_SENDERS: readonly NoticeSender[] = [
  { type: 'new_message', by: 'email', to: BOTH, key: 'email_messages' },
  { type: 'new_message', by: 'push', to: BOTH, key: 'push_messages' },
  { type: 'event_rsvp_reminder', by: 'email', to: PLAYER, key: 'email_event_reminders' },
  { type: 'event_rsvp_reminder', by: 'push', to: PLAYER, key: 'push_events' },
  { type: 'qualifier_created', by: 'email', to: PLAYER, key: 'email_event_reminders' },
  { type: 'qualifier_created', by: 'push', to: PLAYER, key: 'push_events' },
  { type: 'qualifier_updated', by: 'email', to: PLAYER, key: 'email_event_reminders' },
  { type: 'qualifier_updated', by: 'push', to: PLAYER, key: 'push_events' },
  { type: 'practice_plan', by: 'push', to: PLAYER, key: 'push_events' },
  { type: 'tournament_lineup', by: 'push', to: PLAYER, key: 'push_events' },
  { type: 'round_submitted', by: 'push', to: COACH, key: 'push_events' },
  { type: 'team_announcement', by: 'email', to: PLAYER, key: 'email_announcements' },
  { type: 'team_announcement', by: 'push', to: PLAYER, key: 'push_announcements' },
  // A coach who asked to join gets this once too, before they are on a team, so it earns no row of its own on a coach's page.
  { type: 'team_join_approved', by: 'email', to: PLAYER, key: 'email_announcements' },
  { type: 'team_join_approved', by: 'push', to: PLAYER, key: 'push_announcements' },
  { type: 'task_assigned', by: 'email', to: PLAYER, key: 'email_task_reminders' },
  { type: 'task_reminder', by: 'push', to: PLAYER, key: 'push_task_reminders' },
  { type: 'dev_plan_assigned', by: 'email', to: PLAYER, key: 'email_task_reminders' },
  { type: 'coachhelm_insight', by: 'push', to: COACH, key: 'push_coachhelm' },
];

export interface NoticeRow {
  id: string;
  label: string;
  description: string;
  emailKey?: DeliveryNotificationKey;
  pushKey?: DeliveryNotificationKey;
  quietExempt: boolean;
}

/** Where a row holds something narrower for one role than its shared name says. */
const WORDS: Record<NoticeRole, Partial<Record<string, Pick<NoticeRow, 'label' | 'description'>>>> = {
  coach: {
    events: { label: 'Finished rounds', description: 'When a player on your team finishes a round.' },
    coachhelm: { label: 'CoachHelm AI', description: 'New insights after a round, and your question digest.' },
  },
  player: {
    announcements: { label: 'Announcements', description: 'Team announcements and cancelled events.' },
    tasks: { label: 'Tasks', description: 'New tasks and focus areas from your coach, and task reminders.' },
  },
};

function rowsFor(role: NoticeRole): readonly NoticeRow[] {
  const live = new Set(NOTICE_SENDERS.filter((s) => s.to.includes(role)).map((s) => s.key));
  return DELIVERY_NOTIFICATION_GROUPS.flatMap((g) => {
    const emailKey = live.has(g.emailKey) ? g.emailKey : undefined;
    const pushKey = g.pushKey && live.has(g.pushKey) ? g.pushKey : undefined;
    if (!emailKey && !pushKey) return [];
    const words = WORDS[role][g.id] ?? { label: g.label, description: g.description };
    return [{ id: g.id, ...words, emailKey, pushKey, quietExempt: g.quietExempt }];
  });
}

const ROWS: Record<NoticeRole, readonly NoticeRow[]> = { coach: rowsFor('coach'), player: rowsFor('player') };

/** The email and push rows Settings draws for this role, each switch one that something sent to this role reads. */
export const noticeRowsFor = (role: NoticeRole): readonly NoticeRow[] => ROWS[role];

/** Said on a coach's page, because neither has a switch to find: a request to join, and the day's rounds (rounds-posted-notice.ts), are bell rows. */
export const BELL_ONLY_FOR_COACH = 'Requests to join your team show in the bell. So does one line a day for finished rounds.';
