import { describe, expect, it } from 'vitest';
import { STALLED_AFTER_DAYS, isEnrollmentStalled, isEnrollmentWorking } from '../enrollment-state';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const due = (days: number) => new Date(NOW + days * 86_400_000).toISOString();

describe('enrollment state', () => {
  it('is stalled only once the send is well overdue', () => {
    expect(isEnrollmentStalled({ status: 'active', next_send_at: due(-STALLED_AFTER_DAYS + 1) }, NOW)).toBe(false);
    expect(isEnrollmentStalled({ status: 'active', next_send_at: due(-STALLED_AFTER_DAYS - 1) }, NOW)).toBe(true);
  });

  it('never calls a paused or finished enrollment stalled', () => {
    expect(isEnrollmentStalled({ status: 'paused', next_send_at: due(-100) }, NOW)).toBe(false);
    expect(isEnrollmentStalled({ status: 'completed', next_send_at: due(-100) }, NOW)).toBe(false);
  });

  it('counts an active enrollment without a send date as working', () => {
    expect(isEnrollmentWorking({ status: 'active', next_send_at: null }, NOW)).toBe(true);
    expect(isEnrollmentWorking({ status: 'active', next_send_at: due(-100) }, NOW)).toBe(false);
    expect(isEnrollmentWorking(undefined, NOW)).toBe(false);
  });
});
