import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

/** Reported messages are private: each time an admin opens them it is recorded, and nothing is shown unrecorded. */

const { state, insert, fromAdmin, logServerError } = vi.hoisted(() => {
  const state: { reports: unknown[]; insertError: { code: string; message: string } | null } = { reports: [], insertError: null };
  const insert = vi.fn(async (_row: unknown) => ({ error: state.insertError }));
  return { state, insert, fromAdmin: vi.fn(), logServerError: vi.fn(async (..._args: unknown[]) => {}) };
});

vi.mock('server-only', () => ({}));
vi.mock('@/lib/admin/require-super-admin', () => ({ requireSuperAdmin: vi.fn(async () => ({ userId: 'admin-1' })) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: () => {
      const query = { select: () => query, eq: () => query, order: () => query, limit: async () => ({ data: state.reports, error: null }) };
      return query;
    },
  })),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: fromAdmin }) }));
vi.mock('../ReportActions', () => ({ ReportActions: () => null }));

import ReportsPage from '../page';

const REPORT = {
  id: 'report-1',
  reporter_id: 'user-1',
  reported_user_id: 'user-2',
  team_id: 'team-1',
  message_id: 'message-1',
  reason: 'spam',
  note: null,
  content_snapshot: 'the reported words',
  snapshot_has_attachments: false,
  created_at: '2026-12-01T12:00:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  state.reports = [REPORT];
  state.insertError = null;
  fromAdmin.mockImplementation((table: string) =>
    table === 'audit_log' ? { insert } : { select: () => ({ in: async () => ({ data: [], error: null }) }) },
  );
});

describe('the reported messages page', () => {
  it('records who opened which reports, without the words, and shows them', async () => {
    render(await ReportsPage());

    expect(screen.getByText('the reported words')).toBeInTheDocument();
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith({
      user_id: 'admin-1',
      action: 'golf_reported_messages_viewed',
      table_name: 'golf_content_reports',
      record_id: null,
      new_data: { report_ids: ['report-1'] },
    });
    expect(JSON.stringify(insert.mock.calls)).not.toContain('the reported words');
  });

  it('shows no message when the reading could not be recorded', async () => {
    state.insertError = { code: '23514', message: 'refused: a value' };
    render(await ReportsPage());

    expect(screen.queryByText('the reported words')).not.toBeInTheDocument();
    expect(screen.getByText('The reports didn’t load')).toBeInTheDocument();
    expect(fromAdmin.mock.calls.map(([table]) => table)).toEqual(['audit_log']);
    expect(String(logServerError.mock.calls[0]?.[0])).toContain('23514');
    expect(String(logServerError.mock.calls[0]?.[0])).not.toContain('refused: a value');
  });

  it('records nothing when there is nothing to read', async () => {
    state.reports = [];
    render(await ReportsPage());

    expect(screen.getByText('No open reports')).toBeInTheDocument();
    expect(insert).not.toHaveBeenCalled();
  });
});
