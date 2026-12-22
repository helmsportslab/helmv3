// Finishing a meeting: it goes in the coach's history once, and gives them a new next step instead of an overdue one.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { googleInviteLink } from '@/lib/crm/google-invite';
import { NO_SETTINGS } from '@/lib/crm/settings';
import type { Coach } from '../../crm-config';

const writes = vi.hoisted(() => [] as Array<{ table: string; values: Record<string, unknown> }>);
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: (table: string) => {
      const query: Record<string, unknown> = { then: (resolve: (r: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve) };
      query.eq = () => query;
      query.update = (values: Record<string, unknown>) => { writes.push({ table, values }); return query; };
      query.insert = query.update;
      return query;
    },
  }),
}));
vi.mock('@/lib/crm/google-calendar-client', () => ({ pushEventToGoogle: vi.fn(async () => true) }));
vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ getGmailSendStatus: vi.fn() }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ getCrmSettings: vi.fn() }));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn() }));

import type { CRMEvent } from '../CalendarView';
import { EmailKitContext, type EmailKit } from '../email/email-kit';
import { EventDetailModal } from '../EventDetailModal';

const day = 86_400_000;
const event = (over: Partial<CRMEvent> = {}): CRMEvent => ({
  id: 'ev1', title: 'Demo with Pat Lee', description: 'Ask about budget', event_type: 'demo', all_day: false, location: null, meeting_url: 'https://meet.test/abc',
  start_time: new Date(Date.now() + day).toISOString(), end_time: new Date(Date.now() + day + 1_800_000).toISOString(),
  coach_id: 'c1', coach_name: 'Pat Lee', coach_school: 'Lakeside', status: 'scheduled', google_event_id: null, ...over,
});
const over = event({ start_time: new Date(Date.now() - 2 * 3_600_000).toISOString(), end_time: new Date(Date.now() - 3_600_000).toISOString() });
const idle = { data: undefined, error: null, loading: false, reload: () => {} };
const kit: EmailKit = { coaches: [{ id: 'c1', name: 'Pat Lee', school: 'Lakeside', email: 'pat@x.edu' } as Coach], templates: idle, details: idle, settings: NO_SETTINGS, gmail: idle, first: null, setFirst: () => {}, write: () => {}, fix: () => {} };
const open = (e: CRMEvent, finish = false) => render(<EmailKitContext.Provider value={kit}><EventDetailModal event={e} finish={finish} onClose={() => {}} onEdit={() => {}} onRefresh={() => {}} /></EmailKitContext.Provider>);

beforeEach(() => { writes.length = 0; });

describe('an event with a coach', () => {
  it('writes the demo down once and sets when to follow up', async () => {
    open(event());
    fireEvent.click(screen.getByRole('radio', { name: 'Done' }));
    fireEvent.change(screen.getByLabelText('Follow up with Pat Lee'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(writes.filter((w) => w.table === 'crm_coaches')).toHaveLength(2));
    expect(writes.filter((w) => w.table === 'crm_contact_log').map((w) => w.values.contact_type)).toEqual(['demo']);
    const next = Date.parse(writes.find((w) => w.table === 'crm_coaches')!.values.next_follow_up_at as string) - Date.now();
    expect(next).toBeGreaterThan(5.9 * day);
    expect(next).toBeLessThan(8 * day);
  });

  it('opens at how it went when Today asks', () => {
    open(over, true);
    expect(screen.getByLabelText('Follow up with Pat Lee')).toBeInTheDocument();
    expect(writes).toEqual([]);
  });

  it('makes finding another time the next step after a no-show, and logs no contact', async () => {
    open(over);
    fireEvent.click(screen.getByRole('radio', { name: 'No-show' }));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[0]).toEqual({ table: 'crm_events', values: { status: 'no_show' } });
    expect(writes[1]!.table).toBe('crm_coaches');
    expect(Date.parse(writes[1]!.values.next_follow_up_at as string)).toBeGreaterThan(Date.now());
  });

  it('closes the form after a no-show, so Finish can’t mark it as held', async () => {
    open(over, true);
    fireEvent.click(screen.getByRole('radio', { name: 'No-show' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Finish' })).toBeNull());
  });

  it('is written down on the day it was held', async () => {
    open(over, true);
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await waitFor(() => expect(writes.some((w) => w.table === 'crm_contact_log')).toBe(true));
    expect(writes.find((w) => w.table === 'crm_contact_log')!.values.contact_date).toBe(over.start_time);
  });

  it('says that Google tells a coach who booked, and only them', () => {
    const booked = open(event({ source: 'google', google_event_id: 'g1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText(/Google emails Pat Lee/)).toBeInTheDocument();
    booked.unmount();
    open(event({ google_event_id: 'g1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.queryByText(/Google emails/)).toBeNull();
  });

  it('can’t be missed before it starts', () => {
    open(event());
    expect(screen.queryByRole('radio', { name: 'No-show' })).toBeNull();
  });

  it('offers to invite them until it is on Google Calendar', () => {
    const { unmount } = open(event());
    expect(screen.getByRole('link', { name: 'Invite Pat Lee' })).toBeInTheDocument();
    unmount();
    open(event({ google_event_id: 'g1' }));
    expect(screen.queryByRole('link', { name: 'Invite Pat Lee' })).toBeNull();
  });
});

it('asks before it cancels, and before it deletes', async () => {
  open(event());
  fireEvent.click(screen.getByRole('radio', { name: 'Cancelled' }));
  expect(screen.getByRole('dialog', { name: 'Cancel this event?' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
  expect(writes).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(screen.getByRole('dialog', { name: 'Delete this event?' })).toBeInTheDocument();
  expect(writes).toEqual([]);
});

it('keeps our notes out of the invitation', () => {
  const link = new URL(googleInviteLink(event({ start_time: '2026-12-22T15:00:00.000Z', end_time: '2026-12-22T15:30:00.000Z' }), { email: 'pat@x.edu' }));
  expect(Object.fromEntries(link.searchParams)).toEqual({ action: 'TEMPLATE', text: 'Demo with Pat Lee', dates: '20261222T150000Z/20261222T153000Z', add: 'pat@x.edu', details: 'https://meet.test/abc' });
});
