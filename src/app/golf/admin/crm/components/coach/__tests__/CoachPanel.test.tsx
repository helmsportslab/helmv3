import { describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { render } from '@/test/utils';
import type { Coach } from '../../../crm-config';

const mocks = vi.hoisted(() => ({ history: vi.fn(), waiting: vi.fn(), details: { budget_range: '$1,000' } as Record<string, unknown> }));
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
const open = (over: Partial<Coach> = {}, onBringBack?: () => Promise<void>, saves = true) => render(
  <CoachPanel coach={coach(over)} onBringBack={onBringBack} onClose={vi.fn()} onUpdate={vi.fn(async () => saves)} onSetAssignee={vi.fn()} onOpenSchool={vi.fn()} onSchedule={vi.fn()} onAnswered={vi.fn()} refreshKey={0} />,
);

describe('CoachPanel', () => {
  it('shows an archived coach’s history, offers to bring them back, and nothing that writes to them', async () => {
    mocks.waiting.mockResolvedValue([{ kind: 'reply', id: 'r1', coachId: 'c1', email: 'pat@example.edu', at: '2026-06-12T10:00:00Z', text: 'How much?', messageId: 'm1', archived: true }]);
    const item = (id: string, source: string, title: string) => ({ id, source, type: source === 'note' ? 'note' : 'email', occurred_at: '2026-06-11T10:00:00Z', title, body: null, actor_id: null, coach_id: 'c1', metadata: {} });
    mocks.history.mockResolvedValue({ items: [item('l1', 'contact_log', 'Pricing'), item('n1', 'note', 'Prefers texts')], failedSources: [] });
    const bringBack = vi.fn(async () => {});
    const view = open({ is_archived: true }, bringBack);
    expect(await view.findByText(/Pricing/)).toBeInTheDocument();
    expect(await view.findByText(/Bring them back to answer/)).toBeInTheDocument();
    for (const name of ['Star', 'Edit', 'Email', 'Already answered', 'More for this note']) expect(view.queryByRole('button', { name })).not.toBeInTheDocument();
    for (const name of ['Email', 'Reply in Gmail']) expect(view.queryByRole('link', { name })).not.toBeInTheDocument();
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

  it('puts back what was there when an edit does not save', async () => {
    mocks.waiting.mockResolvedValue([]);
    mocks.history.mockResolvedValue({ items: [], failedSources: [] });
    const view = open({}, undefined, false);
    expect(await view.findByText('$1,000')).toBeInTheDocument();
    fireEvent.click(view.getByRole('button', { name: 'Edit' }));
    fireEvent.change(await view.findByLabelText(/Budget/), { target: { value: '$2,000' } });
    fireEvent.click(view.getByRole('button', { name: 'Save' }));
    expect(await view.findByText('$1,000')).toBeInTheDocument();
    expect(view.queryByText('$2,000')).not.toBeInTheDocument();
  });

  it('keeps the office and the cell apart, with the page they were checked on', async () => {
    mocks.waiting.mockResolvedValue([]);
    mocks.history.mockResolvedValue({ items: [], failedSources: [] });
    mocks.details = { budget_range: '$1,000', cell_phone: '555-255-0112', page_check: { listed: false, page_url: 'https://golf.example.edu/staff', checked_at: '2026-12-22T12:00:00Z', last_listed_at: '2026-11-20T12:00:00Z' } };
    const view = open({ phone: '555-255-0111' });
    expect((await view.findByRole('link', { name: '555-255-0112' })).getAttribute('href')).toBe('tel:555-255-0112');
    expect(view.getByRole('link', { name: '555-255-0111' })).toBeInTheDocument();
    expect(view.getByRole('link', { name: 'Open the page' }).getAttribute('href')).toBe('https://golf.example.edu/staff');
    expect(view.getByText('Not listed when checked on Dec 22, 2026. Last listed Nov 20, 2026')).toBeInTheDocument();
    mocks.details = { budget_range: '$1,000' };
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
