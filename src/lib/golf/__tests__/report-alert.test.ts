/** The alert that a report came in: which kind, the team and the report number, never the words. Made-up data only. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  row: { data: { team_id: 't1', golf_teams: { name: 'Test Team' } }, error: null } as { data: unknown; error: { message: string } | null },
  send: vi.fn(async (..._args: unknown[]) => ({ sent: true, skipped: false })),
  log: vi.fn(async (..._args: unknown[]) => undefined),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: state.log }));
vi.mock('@/lib/admin/digest/transport', () => ({ sendOpsAlert: state.send }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => state.row }) }) }) }),
}));

import { alertOpsOfReport } from '../report-alert';

const sent = () => state.send.mock.calls[0]![0] as { subject: string; text: string };

beforeEach(() => {
  state.row = { data: { team_id: 't1', golf_teams: { name: 'Test Team' } }, error: null };
  state.send.mockClear();
  state.log.mockClear();
});

describe('alertOpsOfReport', () => {
  it('a message and a CoachHelm answer each say which they are', async () => {
    await alertOpsOfReport({ reportId: 'r1', reason: 'spam', what: 'message' });
    expect(sent().subject).toMatch(/Message reported \(spam\) · Test Team$/);
    state.send.mockClear();
    await alertOpsOfReport({ reportId: 'r2', reason: 'offensive or harmful', what: 'answer' });
    expect(sent().subject).toMatch(/CoachHelm answer reported \(offensive or harmful\) · Test Team$/);
    expect(sent().text).toContain('Report r2.');
    expect(sent().text).toContain('/admin/reports');
  });

  it('a report with no team, or a failed team read, still sends', async () => {
    state.row = { data: null, error: { message: 'no' } };
    await alertOpsOfReport({ reportId: 'r3', reason: 'other', what: 'answer' });
    expect(sent().subject).toContain('a team');
    expect(state.log).toHaveBeenCalledTimes(1);
  });

  it('never throws', async () => {
    state.send.mockRejectedValueOnce(new Error('down'));
    await expect(alertOpsOfReport({ reportId: 'r4', reason: 'other', what: 'message' })).resolves.toBeUndefined();
    expect(state.log).toHaveBeenCalledTimes(1);
  });
});
