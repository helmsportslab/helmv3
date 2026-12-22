import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Coach } from '../../../crm-config';

const mocks = vi.hoisted(() => ({ log: vi.fn(), error: vi.fn() }));
vi.mock('../../coach/log-contact', () => ({ logContact: mocks.log, newDraft: (kind: string) => ({ kind, text: '', nextStep: '', followUp: '', pinned: false }) }));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: mocks.error } }));

import { CallCard } from '../CallCard';

const coach = { id: 'c1', name: 'Pat Lee', school: 'Lakeside', phone: '(555) 010-1234', status: 'contacted' } as Coach;
const open = () => {
  const props = { onOpenCoach: vi.fn(), onLogged: vi.fn(), onTalked: vi.fn(), onBook: vi.fn() };
  render(<CallCard rows={[{ coach, why: 'Toured the demo 3 days ago' }]} loading={false} {...props} />);
  const call = screen.getByRole('link', { name: 'Call Pat Lee on (555) 010-1234' });
  call.addEventListener('click', (e) => e.preventDefault());
  fireEvent.click(call);
  return { ...props, call, came: within(screen.getByRole('group', { name: 'What came of calling Pat Lee?' })) };
};

beforeEach(() => { vi.clearAllMocks(); mocks.log.mockResolvedValue({ last_contacted_at: 'now' }); });

it('dials the number, and logs no answer in one press with a day to try again', async () => {
  const { call, came, onLogged } = open();
  expect(call).toHaveAttribute('href', 'tel:+15550101234');
  expect(mocks.log).not.toHaveBeenCalled();
  fireEvent.click(came.getByRole('button', { name: 'No answer' }));
  await waitFor(() => expect(onLogged).toHaveBeenCalledWith('c1', { last_contacted_at: 'now' }));
  expect(mocks.log).toHaveBeenCalledTimes(1);
  expect(mocks.log.mock.calls[0]![1]).toMatchObject({ kind: 'call', text: 'No answer', followUp: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
});

it('opens the form for what was said, and saves nothing by itself', () => {
  const { came, onTalked } = open();
  fireEvent.click(came.getByRole('button', { name: 'We talked' }));
  expect(onTalked).toHaveBeenCalledWith(coach);
  expect(mocks.log).not.toHaveBeenCalled();
});

it('opens the calendar once a booked call is logged, and not when it wasn’t', async () => {
  const { came, onBook } = open();
  mocks.log.mockRejectedValueOnce(new Error('down'));
  fireEvent.click(came.getByRole('button', { name: 'Booked a time' }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalled());
  expect(onBook).not.toHaveBeenCalled();
  fireEvent.click(came.getByRole('button', { name: 'Booked a time' }));
  await waitFor(() => expect(onBook).toHaveBeenCalledWith(coach));
});

it('says so, and offers no numbers, when it doesn’t know who has a meeting', () => {
  const onRetry = vi.fn();
  render(<CallCard rows={[]} loading={false} failed onRetry={onRetry} onOpenCoach={vi.fn()} onLogged={vi.fn()} onTalked={vi.fn()} onBook={vi.fn()} />);
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(onRetry).toHaveBeenCalled();
});
