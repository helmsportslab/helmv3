import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerException: vi.fn() }));
import { generatePushPayload, shouldSendPush } from '../push';
import { __testables, shouldSendEmail } from '../email';
import { DEFAULT_NOTIFICATION_PREFERENCES as ON } from '../types';

/** settings-64: an approval says which team, and its switch and quiet mode hold. */
describe('the words and the switches of an approval', () => {
  it('names the team on the phone and in the inbox', () => {
    const push = generatePushPayload('team_join_approved', { teamName: 'Made Up Golf' });
    expect([push.title, push.body]).toEqual(["You're on the team", 'Made Up Golf let you in. Open the app to get started.']);
    const mail = __testables.generateEmailTemplate('team_join_approved', { teamName: 'Made Up <Golf>', as: 'player' });
    expect(mail.subject).toBe("You're on the team: Made Up <Golf>");
    expect(mail.html).toContain('Made Up &lt;Golf&gt; was approved');
    expect(__testables.generateEmailTemplate('team_join_approved', { teamName: 'Made Up Golf', as: 'coach' }).text).toContain('approved as an assistant coach for Made Up Golf');
  });
  it('follows the announcements switch and quiet mode', () => {
    expect(shouldSendPush('team_join_approved', ON)).toBe(true);
    expect(shouldSendPush('team_join_approved', { ...ON, push_announcements: false })).toBe(false);
    expect(shouldSendEmail('team_join_approved', { ...ON, email_announcements: false })).toBe(false);
    expect(shouldSendEmail('team_join_approved', { ...ON, quiet_mode: true } as typeof ON)).toBe(false);
  });
});
