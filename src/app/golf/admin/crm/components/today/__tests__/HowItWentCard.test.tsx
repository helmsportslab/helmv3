import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rows: [] as unknown[], error: null as unknown, noShow: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: async () => ({ data: mocks.error ? null : mocks.rows, error: mocks.error }) }) }));
vi.mock('../../calendar/no-show', () => ({ saveNoShow: mocks.noShow }));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { HowItWentCard } from '../HowItWentCard';

const HOUR = 3_600_000;
const event = (id: string, over: Record<string, unknown> = {}) => ({ id, title: `Demo ${id}`, event_type: 'demo', status: 'scheduled', all_day: false, coach_id: `c-${id}`, coach_name: 'Pat Lee', coach_school: 'Lakeside', start_time: new Date(Date.now() - 2 * HOUR).toISOString(), end_time: new Date(Date.now() - HOUR).toISOString(), ...over });
const open = () => {
  const props = { onFinish: vi.fn(), onNoShow: vi.fn() };
  render(<HowItWentCard refreshKey={0} {...props} />);
  return props;
};

beforeEach(() => { vi.clearAllMocks(); mocks.error = null; mocks.rows = []; });

it('asks only about meetings that are over and have no answer', async () => {
  mocks.rows = [event('over'), event('running', { end_time: new Date(Date.now() + HOUR).toISOString() }), event('done', { status: 'completed' }), event('missed', { status: 'no_show' }), event('todo', { event_type: 'reminder' })];
  const { onFinish } = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Demo over happened' }));
  expect(onFinish).toHaveBeenCalledWith(mocks.rows[0]);
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
});

it('marks a no-show, and passes on when to find another time', async () => {
  mocks.rows = [event('a')];
  mocks.noShow.mockResolvedValue({ next: '2026-12-23T14:00:00Z' });
  const { onNoShow } = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Demo a: they didn’t come' }));
  await waitFor(() => expect(onNoShow).toHaveBeenCalledWith('c-a', '2026-12-23T14:00:00Z'));
  expect(screen.queryByText('Demo a')).toBeNull();
});

it('shows three, and the rest when asked', async () => {
  mocks.rows = ['a', 'b', 'c', 'd', 'e'].map((id) => event(id));
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Show all 5' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
  fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
});

it('keeps the meeting there when the no-show didn’t save', async () => {
  mocks.rows = [event('a')];
  mocks.noShow.mockRejectedValue(new Error('down'));
  const { onNoShow } = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Demo a: they didn’t come' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Demo a happened' })).toBeEnabled());
  expect(onNoShow).not.toHaveBeenCalled();
});
