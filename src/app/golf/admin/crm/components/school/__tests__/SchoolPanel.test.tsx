import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Coach } from '../../../crm-config';

const getCoachHistory = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/crm-timeline', () => ({ getCoachHistory }));
const archived = vi.hoisted(() => ({ result: { data: [] as unknown[] | null, error: null as { message: string } | null } }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const query: object = new Proxy({}, { get: (_t, step: string) => (step === 'then' ? (done: (r: unknown) => unknown) => Promise.resolve(archived.result).then(done) : () => query) });
    return query;
  },
}));

import { SchoolPanel } from '../SchoolPanel';

const coach = (id: string, over: Partial<Coach> = {}) =>
  ({ id, name: `Coach ${id}`, school: 'Example College', status: 'contacted', last_contacted_at: null, ...over }) as Coach;
const email = (coachId: string, title: string) => ({
  id: `log-${title}`, source: 'contact_log', type: 'email', occurred_at: '2026-06-11T10:00:00Z', title, body: null, actor_id: null,
  coach_id: coachId, metadata: { contact_log_id: title },
});

beforeEach(() => {
  archived.result = { data: [], error: null };
  getCoachHistory.mockReset().mockResolvedValue({ items: [email('a', 'Hello'), email('b', 'Pricing')], failedSources: [] });
});

describe('SchoolPanel', () => {
  it('asks for everyone at the school, however it was typed, and nobody else', async () => {
    render(<SchoolPanel school="Example College" coaches={[coach('a'), coach('b', { school: 'example college ' }), coach('c', { school: 'Other' })]} onClose={vi.fn()} onCoachClick={vi.fn()} />);
    expect(await screen.findByText('2 coaches')).toBeInTheDocument();
    expect([...getCoachHistory.mock.calls[0]![0]].sort()).toEqual(['a', 'b']);
  });

  it('says which coach each contact was with, and opens a coach', async () => {
    const onCoachClick = vi.fn();
    render(<SchoolPanel school="Example College" coaches={[coach('a'), coach('b')]} onClose={vi.fn()} onCoachClick={onCoachClick} />);
    await screen.findByText(/Pricing/);
    expect(screen.getAllByText(/Coach b/).length).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole('button', { name: /Coach a/ }));
    expect(onCoachClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });

  it('includes what was said to coaches archived since', async () => {
    archived.result.data = [coach('z', { school: 'Example College ', is_archived: true }), coach('y', { school: 'Example College North', is_archived: true })];
    render(<SchoolPanel school="Example College" coaches={[coach('a')]} onClose={vi.fn()} onCoachClick={vi.fn()} />);
    expect(await screen.findByText('Archived')).toBeInTheDocument();
    expect(screen.queryByText('Coach y')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '1 coach, 1 archived' })).toBeInTheDocument();
    // They show before their history is asked for.
    await waitFor(() => expect([...getCoachHistory.mock.lastCall![0]].sort()).toEqual(['a', 'z']));
  });

  it('does not say “Never” when the archived coaches could not be read', async () => {
    archived.result = { data: null, error: { message: 'down' } };
    getCoachHistory.mockResolvedValue({ items: [], failedSources: [] });
    render(<SchoolPanel school="Example College" coaches={[coach('a')]} onClose={vi.fn()} onCoachClick={vi.fn()} />);
    expect(await screen.findByText(/Couldn.t load archived coaches/)).toBeInTheDocument();
    expect(screen.getAllByText('Unknown')).toHaveLength(2);
    expect(screen.queryByText('Nobody here has been contacted.')).not.toBeInTheDocument();
  });

  it('says so when part of the history could not be read', async () => {
    getCoachHistory.mockResolvedValue({ items: [], failedSources: ['replies'] });
    render(<SchoolPanel school="Example College" coaches={[coach('a')]} onClose={vi.fn()} onCoachClick={vi.fn()} />);
    expect(await screen.findByText(/Couldn.t load replies/)).toBeInTheDocument();
    expect(screen.getAllByText('Unknown')).toHaveLength(2);
    expect(screen.queryByText('Never')).not.toBeInTheDocument();
    expect(screen.queryByText('Never contacted', { selector: 'h3, h4, p' })).not.toBeInTheDocument();
  });
});
