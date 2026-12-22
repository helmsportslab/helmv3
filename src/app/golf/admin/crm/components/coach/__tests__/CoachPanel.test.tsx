import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { render } from '@/test/utils';
import type { Coach } from '../../../crm-config';

const mocks = vi.hoisted(() => ({ history: vi.fn(), waiting: vi.fn(), details: { internal_comments: 'Likes mornings' } as Record<string, unknown> }));
vi.mock('@/app/golf/actions/crm-timeline', () => ({ getCoachHistory: mocks.history }));
vi.mock('@/app/golf/actions/crm-stage-history', () => ({ getCoachStageHistory: vi.fn(async () => []) }));
vi.mock('@/app/golf/actions/crm-activity', () => ({ getWaiting: mocks.waiting }));
vi.mock('@/app/golf/actions/crm-foundations', () => ({ deleteCoachNote: vi.fn(), updateCoachNote: vi.fn(), listCoachTasks: vi.fn(async () => []) }));
vi.mock('../../tasks/ToDoCard', () => ({ ToDoCard: () => <p>To do</p> }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const query: object = new Proxy({}, { get: (_t, step: string) => (step === 'then' ? (done: (r: unknown) => unknown) => Promise.resolve({ data: mocks.details, error: null }).then(done) : () => query) });
    return query;
  },
}));

import { CoachPanel } from '../CoachPanel';

const coach = (over: Partial<Coach> = {}) => ({
  id: 'c1', name: 'Pat Tester', school: 'Example College', email: 'pat@example.edu', status: 'contacted', priority: 0,
  email_status: 'valid', last_contacted_at: null, next_follow_up_at: null, is_archived: false, tags: ['golf'], ...over,
}) as Coach;
const open = (over: Partial<Coach> = {}, onBringBack?: () => Promise<void>) => render(
  <CoachPanel coach={coach(over)} onBringBack={onBringBack} onClose={vi.fn()} onUpdate={vi.fn(async () => true)} onSetAssignee={vi.fn()} onOpenSchool={vi.fn()} onSchedule={vi.fn()} onAnswered={vi.fn()} refreshKey={0} />,
);

describe('CoachPanel', () => {
  it('shows an archived coach’s history, offers to bring them back, and nothing that writes to them', async () => {
    mocks.waiting.mockResolvedValue([]);
    mocks.history.mockResolvedValue({ items: [{ id: 'l1', source: 'contact_log', type: 'email', occurred_at: '2026-06-11T10:00:00Z', title: 'Pricing', body: null, actor_id: null, coach_id: 'c1', metadata: {} }], failedSources: [] });
    const bringBack = vi.fn(async () => {});
    const view = open({ is_archived: true }, bringBack);
    expect(await view.findByText(/Pricing/)).toBeInTheDocument();
    for (const name of ['Star', 'Edit', 'Email']) expect(view.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(view.queryByRole('link', { name: 'Email' })).not.toBeInTheDocument();
    expect(view.queryByText('To do')).not.toBeInTheDocument();
    fireEvent.click(view.getByRole('button', { name: 'Bring back' }));
    expect(bringBack).toHaveBeenCalledOnce();
  });

  it('does not say “Never” when part of the history, or who is waiting, could not be read', async () => {
    mocks.waiting.mockRejectedValue(new Error('down'));
    mocks.history.mockResolvedValue({ items: [], failedSources: ['emails and calls'] });
    const view = open();
    expect(await view.findAllByText('Unknown')).toHaveLength(2);
    expect(view.queryByText('Never')).not.toBeInTheDocument();
    expect(await view.findByText('Couldn’t check if they are waiting for an answer')).toBeInTheDocument();
  });

  it('never says “Never contacted” under a contact date', async () => {
    mocks.waiting.mockResolvedValue([]);
    mocks.history.mockResolvedValue({ items: [], failedSources: [] });
    const view = open({ last_contacted_at: '2026-06-11T10:00:00Z' });
    expect(await view.findByText('Nothing is on record about that contact.')).toBeInTheDocument();
    expect(view.queryByText(/Never contacted/)).not.toBeInTheDocument();
  });

  it('has no Email button for someone on the do-not-email list, and says why', async () => {
    mocks.waiting.mockResolvedValue([]);
    mocks.history.mockResolvedValue({ items: [], failedSources: [] });
    const view = open({ email_status: 'blocked' });
    expect(await view.findByText('On the do-not-email list')).toBeInTheDocument();
    expect(view.queryByRole('link', { name: 'Email' })).not.toBeInTheDocument();
  });
});
