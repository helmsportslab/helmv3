import { describe, expect, it } from 'vitest';
import { gmailStopped } from '../gmail-stopped';

const now = Date.parse('2026-12-21T12:00:00Z');
const job = (lastOkAt: string | null, blockedReason: string | null = null) => ({ lastOkAt, blockedReason, failuresThisWeek: 0 });

describe('gmailStopped', () => {
  it('allows three hours between runs of an hourly job', () => {
    expect(gmailStopped(job('2026-12-21T09:30:00Z'), now)).toBe(false);
    expect(gmailStopped(job('2026-12-21T08:30:00Z'), now)).toBe(true);
  });
  it('counts a refusal, and never having run, as stopped', () => {
    expect(gmailStopped(job('2026-12-21T11:59:00Z', 'not-armed'), now)).toBe(true);
    expect(gmailStopped(job(null), now)).toBe(true);
  });
});
