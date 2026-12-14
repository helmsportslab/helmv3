import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/notifications/push', () => ({ sendPushNotification: vi.fn() }));
vi.mock('@/lib/notifications/email', () => ({ sendEmailNotification: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));

import {
  COACHHELM_PER_CATEGORY_IN_APP_TYPES,
  inAppTypeFor,
} from '@/lib/coachhelm/v3/notifications/dispatch';

describe('inAppTypeFor (audit row 53)', () => {
  it('is on: receipts carry their per-category type (enum applied in production)', () => {
    expect(COACHHELM_PER_CATEGORY_IN_APP_TYPES).toBe(true);
    expect(inAppTypeFor('goal_missed')).toBe('coachhelm_goal_missed');
  });

  it('switched off, it falls back to the legacy value', () => {
    expect(inAppTypeFor('goal_missed', false)).toBe('dev_plan_assigned');
  });

  it('writes a per-category type for each category', () => {
    expect(inAppTypeFor('goal_missed', true)).toBe('coachhelm_goal_missed');
    expect(inAppTypeFor('round_review_ready', true)).toBe('coachhelm_round_review_ready');
  });
});
