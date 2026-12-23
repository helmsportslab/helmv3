import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));

import { shouldSendEmail } from '../email';
import { shouldSendPush } from '../push';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationPreferences, type NotificationType } from '../types';

// SET-C12: a player picks CoachHelm updates kind by kind, and dispatch.ts checks that list before it sends (stamping
// `coachhelm_category`). The general CoachHelm switch then dropped the same notice again, so "on" in the list sent nothing.
const prefs = (over: Partial<NotificationPreferences> & { quiet_mode?: boolean }): NotificationPreferences => ({ ...DEFAULT_NOTIFICATION_PREFERENCES, ...over });
const off = { push_coachhelm: false, email_coachhelm: false };
const fromList = { coachhelm_category: 'new_insight', audience: 'player' };

describe('a CoachHelm notice the player’s own list let through', () => {
  it('goes out with the general CoachHelm switch off', () => {
    expect(shouldSendPush('coachhelm_insight', prefs(off), fromList)).toBe(true);
    expect(shouldSendEmail('coachhelm_insight', prefs(off), fromList)).toBe(true);
  });

  it('still waits for quiet mode, which pauses everything but team messages', () => {
    expect(shouldSendPush('coachhelm_insight', prefs({ quiet_mode: true }), fromList)).toBe(false);
    expect(shouldSendEmail('coachhelm_insight', prefs({ quiet_mode: true }), fromList)).toBe(false);
  });

  it('leaves a coach’s CoachHelm notice on the general switch', () => {
    expect(shouldSendPush('coachhelm_insight', prefs(off), { insightTitle: 'x' })).toBe(false);
    expect(shouldSendPush('coachhelm_insight', prefs({}), { insightTitle: 'x' })).toBe(true);
    expect(shouldSendEmail('coachhelm_insight', prefs(off), {})).toBe(false);
  });

  it('changes nothing for other kinds of notice', () => {
    expect(shouldSendPush('new_message', prefs({ push_messages: false }), fromList)).toBe(false);
  });
});

// SET-C49: email read the switch alone, so quiet mode stopped pushes and let the emails through.
describe('quiet mode and email', () => {
  const held: NotificationType[] = ['team_announcement', 'round_submitted', 'event_rsvp_reminder', 'qualifier_updated', 'task_reminder', 'task_assigned', 'coachhelm_insight'];

  it.each(held)('holds back a %s email, as it holds back the push', (type) => {
    expect(shouldSendEmail(type, prefs({}))).toBe(true);
    expect(shouldSendEmail(type, prefs({ quiet_mode: true }))).toBe(false);
  });

  it('treats messages the same on both', () => {
    const quiet = prefs({ quiet_mode: true, push_messages: true, email_messages: true });
    expect(shouldSendEmail('new_message', quiet)).toBe(shouldSendPush('new_message', quiet));
  });
});
