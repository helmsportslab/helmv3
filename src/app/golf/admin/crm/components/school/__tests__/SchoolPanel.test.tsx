import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Coach } from '../../../crm-config';

const getCoachHistory = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/crm-timeline', () => ({ getCoachHistory }));

import { SchoolPanel } from '../SchoolPanel';

const coach = (id: string, over: Partial<Coach> = {}) =>
  ({ id, name: `Coach ${id}`, school: 'Example College', status: 'contacted', last_contacted_at: null, ...over }) as Coach;
const email = (coachId: string, title: string) => ({
  id: `log-${title}`, source: 'contact_log', type: 'email', occurred_at: '2026-06-11T10:00:00Z', title, body: null, actor_id: null,
  coach_id: coachId, metadata: { contact_log_id: title },
});

beforeEach(() => getCoachHistory.mockReset().mockResolvedValue({ items: [email('a', 'Hello'), email('b', 'Pricing')], failedSources: [] }));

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

  it('says so when part of the history could not be read', async () => {
    getCoachHistory.mockResolvedValue({ items: [], failedSources: ['replies'] });
    render(<SchoolPanel school="Example College" coaches={[coach('a')]} onClose={vi.fn()} onCoachClick={vi.fn()} />);
    expect(await screen.findByText(/Couldn.t load replies/)).toBeInTheDocument();
    expect(screen.queryByText('Never contacted', { selector: 'h3, h4, p' })).not.toBeInTheDocument();
  });
});
