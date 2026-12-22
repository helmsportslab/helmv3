/**
 * Results, Email and Delivery (the old tracking screen). Kept from its tests:
 *  1. Blocking a bounced coach writes the list every sender checks, not only the coach's own status.
 *  2. A failed read says so, and never shows as "no emails".
 * And what the old screen got wrong: rates count only the emails that can report back.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Coach } from '../../../crm-config';
import type { OutreachEmail } from '../outreach-math';

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  addSuppression: vi.fn(async () => ({})),
  updateCoach: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
  logError: vi.fn(),
  failed: vi.fn(),
  counts: vi.fn(),
}));
vi.mock('@/lib/supabase/fetch-all-rows', () => ({ fetchAllRowsResult: mocks.read }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ from: () => ({ update: mocks.updateCoach }) }) }));
vi.mock('@/lib/error-logging', () => ({ logError: mocks.logError }));
vi.mock('@/app/golf/actions/crm-foundations', () => ({ addSuppression: mocks.addSuppression }));
vi.mock('@/app/golf/actions/crm-insights', () => ({
  getCrmFunnel: async () => null,
  getTemplatePerformance: async () => [],
  getTimeToOpenDistribution: async () => [],
  getClickDestinations: async () => [],
}));
vi.mock('@/app/golf/actions/resend-activity', () => ({ getFailedEmails: mocks.failed }));
vi.mock('../../resend/actions', () => ({ getFailedEmailCounts: mocks.counts }));

import { FailedCard } from '../DeliveryResults';
import { EmailResults } from '../EmailResults';

const email = (id: string, events: string[], over: Partial<OutreachEmail> = {}): OutreachEmail => ({
  id,
  contact_date: '2026-12-20T15:00:00Z',
  subject: 'Intro',
  resend_message_id: `rs-${id}`,
  crm_coaches: { id: `coach-${id}`, name: `Coach ${id}`, school: 'State U', email: `${id}@example.edu` },
  crm_email_events: events.map((event_type) => ({ event_type, occurred_at: '2026-12-20T16:00:00Z' })),
  ...over,
});

beforeEach(() => { vi.clearAllMocks(); });

describe('EmailResults', () => {
  it('counts Gmail in what was sent, and leaves it out of the open rate', async () => {
    mocks.read.mockResolvedValue({ data: [email('a', ['email.delivered', 'email.opened']), email('b', ['email.delivered']), email('c', [], { resend_message_id: null })], error: null });
    render(<EmailResults dates="30d" onOpenCoach={vi.fn()} />);
    expect(await screen.findByText('1 from Gmail, 2 from the CRM')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 from the CRM')).toBeInTheDocument();
  });

  it('says the read failed instead of showing no emails', async () => {
    mocks.read.mockResolvedValue({ data: null, error: { message: 'permission denied for table crm_contact_log' } });
    render(<EmailResults dates="30d" onOpenCoach={vi.fn()} />);
    expect(await screen.findByText('Couldn’t load the outreach emails')).toBeInTheDocument();
    expect(screen.queryByText(/No emails went to coaches/)).not.toBeInTheDocument();
    expect(mocks.logError).toHaveBeenCalledTimes(1);
  });
});

describe('FailedCard', () => {
  const coach = { id: 'coach-1', name: 'Alex Coach', school: 'State U', email: 'Alex@example.edu', email_status: 'unknown' } as Coach;
  const bounce = { resend_message_id: 'rs-1', to_addresses: ['alex@example.edu'], complained_at: null, bounced_at: '2026-12-20T16:00:00Z' };

  it('blocks a bounced coach on the list every sender checks, and on the coach', async () => {
    mocks.failed.mockResolvedValue([bounce]);
    mocks.counts.mockResolvedValue({ bounced: 1, complained: 0 });
    const onBlocked = vi.fn();
    render(<FailedCard coaches={[coach]} onOpen={vi.fn()} onBlocked={onBlocked} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Stop emailing Alex Coach' }));
    await waitFor(() => expect(onBlocked).toHaveBeenCalledWith('coach-1'));
    expect(mocks.addSuppression).toHaveBeenCalledWith({ email: 'Alex@example.edu', reason: 'hard_bounce' });
    expect(mocks.updateCoach).toHaveBeenCalledWith({ email_status: 'bounced' });
  });

  it('does not claim zero bounces when the totals did not load', async () => {
    mocks.failed.mockResolvedValue([bounce]);
    mocks.counts.mockResolvedValue(null);
    render(<FailedCard coaches={[]} onOpen={vi.fn()} onBlocked={vi.fn()} />);
    expect(await screen.findByText('The all-time totals didn’t load')).toBeInTheDocument();
  });
});
