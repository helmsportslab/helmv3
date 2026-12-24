// A booking from an address the CRM doesn't have: the coach can be chosen afterwards, and moves on as if they had been known.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { NO_SETTINGS } from '@/lib/crm/settings';
import type { Coach } from '../../crm-config';
import type { CRMEvent } from '../calendar/calendar-items';

const mocks = vi.hoisted(() => ({ writes: [] as Array<Record<string, unknown>>, link: vi.fn(async (_id: string) => undefined) }));
vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ getGmailSendStatus: vi.fn() }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ getCrmSettings: vi.fn() }));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn() }));
vi.mock('@/app/golf/actions/crm-meeting-path', () => ({ linkMeeting: mocks.link }));
vi.mock('@/lib/crm/google-calendar-client', () => ({ pushEventToGoogle: vi.fn(async () => true) }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => {
      const query: Record<string, unknown> = { then: (resolve: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve) };
      for (const step of ['select', 'or', 'eq', 'limit', 'order', 'ilike', 'neq']) query[step] = () => query;
      query.update = (values: Record<string, unknown>) => { mocks.writes.push(values); return query; };
      return query;
    },
  }),
}));

import { EmailKitContext, type EmailKit } from '../email/email-kit';
import { ScheduleEventModal } from '../ScheduleEventModal';

const soon = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const event: CRMEvent = {
  id: 'e1', title: 'Helm Demo', description: null, event_type: 'demo', start_time: soon(48), end_time: soon(49), all_day: false, location: null, meeting_url: null,
  coach_id: null, coach_name: null, coach_school: null, status: 'scheduled', google_event_id: 'g1', source: 'google',
};

const idle = { data: undefined, error: null, loading: false, reload: () => {} };
const kit: EmailKit = { coaches: [{ id: 'c1', name: 'Pat Lee', school: 'Lakeside', email: 'pat@x.edu' } as Coach], templates: idle, details: idle, settings: NO_SETTINGS, gmail: idle, first: null, setFirst: () => {}, write: () => {}, fix: () => {} };
const open = (e: CRMEvent, onSuccess = vi.fn()) => render(<EmailKitContext.Provider value={kit}><ScheduleEventModal event={e} onClose={vi.fn()} onSuccess={onSuccess} /></EmailKitContext.Provider>);

beforeEach(() => { mocks.writes = []; mocks.link.mockClear(); });

it('takes the coach, and moves them on once the event is saved', async () => {
  const onSuccess = vi.fn();
  open(event, onSuccess);
  expect(screen.getByText(/Google emails whoever booked it/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/coach/i), { target: { value: 'Pat' } });
  fireEvent.click(await screen.findByText(/Pat Lee/));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  expect(mocks.writes[0]).toMatchObject({ coach_id: 'c1' });
  expect(mocks.link).toHaveBeenCalledWith('e1');
});

it('leaves the coach of a meeting that has one alone', () => {
  open({ ...event, coach_id: 'c1', coach_name: 'Pat Lee', coach_school: 'Lakeside' });
  expect(screen.getByText(/Google emails Pat Lee when/)).toBeInTheDocument();
  expect(screen.queryByLabelText(/coach/i)).toBeNull();
});
