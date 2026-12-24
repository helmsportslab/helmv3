// "Send to 10" offers only people the server would send to, so nobody it refuses holds up the ones behind them.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { NO_SETTINGS } from '@/lib/crm/settings';
import type { Coach } from '../../../crm-config';

const mocks = vi.hoisted(() => ({ who: vi.fn() }));
vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ sendCoachViaGmail: vi.fn(), getGmailSendStatus: vi.fn(), whoToFollowUp: mocks.who }));
vi.mock('@/app/golf/actions/crm-signals', () => ({ setNextFollowUp: vi.fn() }));
vi.mock('@/app/golf/actions/crm-foundations', () => ({ completeCrmTask: vi.fn() }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ getCrmSettings: vi.fn() }));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn() }));

import { EmailKitContext, type EmailKit } from '../../email/email-kit';
import { FollowUpCard } from '../FollowUpCard';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const coach = (id: string) => ({ id, name: `Coach ${id}`, email: `${id}@x.edu`, school: `School ${id}`, status: 'contacted', last_contacted_at: ago(10), next_follow_up_at: ago(1) }) as Coach;
const idle = { data: undefined, error: null, loading: false, reload: () => {} };
const gmail = { ...idle, data: { configured: true, sentToday: 0, dailyCap: 50 } } as EmailKit['gmail'];
const kit: EmailKit = { coaches: [], templates: idle, details: idle, settings: { ...NO_SETTINGS, signOff: 'Nick Example', postalAddress: '12 Main Street, Springfield, NC 27000' }, gmail, first: null, setFirst: () => {}, write: () => {}, fix: () => {} };
const people = Array.from({ length: 14 }, (_, i) => coach(`c${i}`));
const open = () => act(async () => {
  render(
    <EmailKitContext.Provider value={kit}>
      <FollowUpCard tasks={[]} tasksError={null} onTaskDone={() => {}} followUps={people} noNextStep={[]} coachById={new Map()} loading={false} onOpenCoach={() => {}} onFollowUpSet={() => {}} onRetryTasks={() => {}} signs={{}} />
    </EmailKitContext.Provider>,
  );
});

beforeEach(() => { mocks.who.mockReset(); });

it('passes over people who had two follow-ups, and shows the subject it goes under', async () => {
  mocks.who.mockResolvedValue(Object.fromEntries(people.map((c, i) => [c.id, i < 3 ? { skip: 'They’ve had two follow-ups' } : { gmailId: 'g', subject: 'Re: Golf stats' }])));
  await open();
  expect(screen.getByText('11 coaches haven’t answered your last email.')).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send to 10 who haven’t answered' })); });
  expect(screen.getByRole('checkbox', { name: 'Coach c3 School c3' })).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: 'Coach c0 School c0' })).toBeNull();
  expect(screen.getAllByText('Re: Golf stats').length).toBeGreaterThan(0);
  // The "Re:" is honest here, so it must not stop the batch the way it stops a first email.
  expect(screen.getByRole('button', { name: 'Send 10 emails' })).toBeEnabled();
});

it('offers no batch when that could not be checked, and says so', async () => {
  mocks.who.mockRejectedValue(new Error('timeout'));
  await open();
  expect(screen.queryByRole('button', { name: /^Send to/ })).toBeNull();
  expect(screen.getByText('Follow-ups in tens aren’t ready')).toBeInTheDocument();
});
