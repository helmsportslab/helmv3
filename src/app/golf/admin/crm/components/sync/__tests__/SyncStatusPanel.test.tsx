import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ importOlderMail: vi.fn(), health: vi.fn(), connect: vi.fn(async () => {}), push: vi.fn(async () => ({ synced: 2, failed: 0 })) }));
vi.mock('@/app/golf/actions/crm-sync-health', () => ({ getCrmSyncHealth: mocks.health }));
vi.mock('@/lib/crm/google-calendar-client', () => ({
  connectGoogleCalendar: mocks.connect,
  pushPendingEventsToGoogle: mocks.push,
}));
vi.mock('../import-older-mail', () => ({ importOlderMail: mocks.importOlderMail }));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SyncStatusPanel } from '../SyncStatusPanel';

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const healthy = {
  gmail: { lastOkAt: minutesAgo(20), failuresThisWeek: 0, blockedReason: null as string | null },
  engagement: { lastOkAt: minutesAgo(100), failuresThisWeek: 0, blockedReason: null },
  resendLastEventAt: minutesAgo(300),
  cannotSend: null as string | null,
  calendar: { connected: false, calendarName: null, pendingEvents: 0 },
  signedUp: [] as Array<{ id: string; name: string; school: string; status: string }>,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.health.mockResolvedValue(healthy);
});

describe('SyncStatusPanel', () => {
  it('says a feed is late when it stopped reporting', async () => {
    mocks.health.mockResolvedValue({ ...healthy, gmail: { lastOkAt: minutesAgo(60 * 5), failuresThisWeek: 4, blockedReason: null } });
    render(<SyncStatusPanel onOpenCoach={() => {}} />);
    expect(await screen.findByText('Late')).toBeTruthy();
    expect(screen.getAllByText('Working')).toHaveLength(2);
    expect(screen.getByText(/4 failed this week/)).toBeTruthy();
  });

  it('does not call Gmail working while Google refuses the mailbox', async () => {
    mocks.health.mockResolvedValue({ ...healthy, gmail: { ...healthy.gmail, blockedReason: 'not-armed' } });
    render(<SyncStatusPanel onOpenCoach={() => {}} />);
    expect(await screen.findByText('Late')).toBeTruthy();
    expect(screen.getByText(/won’t let the CRM read the mailbox.*Workspace admin.*gmail\.readonly/)).toBeTruthy();
    // An import would be refused the same way.
    expect(screen.queryByRole('button', { name: 'Import older mail' })).toBeNull();
  });

  it('sends you to the settings, not to Google, when the Gmail account is missing', async () => {
    mocks.health.mockResolvedValue({ ...healthy, gmail: { ...healthy.gmail, blockedReason: 'gmail-env-missing' } });
    render(<SyncStatusPanel onOpenCoach={() => {}} />);
    expect(await screen.findByText(/Add GMAIL_SA_CLIENT_EMAIL/)).toBeTruthy();
    expect(screen.queryByText(/admin\.google\.com/)).toBeNull();
  });

  it('says why nothing can be sent, even while deliveries still come in', async () => {
    mocks.health.mockResolvedValue({ ...healthy, cannotSend: 'The CRM can’t send email yet.' });
    render(<SyncStatusPanel onOpenCoach={() => {}} />);
    expect(await screen.findByText('Can’t send')).toBeTruthy();
    expect(screen.getByText(/The CRM can’t send email yet\. Deliveries/)).toBeTruthy();
  });

  it('shows how far the older-mail import has got', async () => {
    let finish = (_total: unknown) => {};
    mocks.importOlderMail.mockImplementation((onProgress: (p: unknown) => void) => {
      onProgress({ day: new Date(2026, 3, 5), sent: 0, replies: 0, other: 0 });
      return new Promise((resolve) => { finish = resolve; });
    });
    render(<SyncStatusPanel onOpenCoach={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Import older mail' }));
    expect(await screen.findByRole('button', { name: 'Reading Apr 5' })).toBeDisabled();
    finish({ day: null, sent: 1, replies: 0, other: 2 });
    expect(await screen.findByRole('button', { name: 'Import older mail' })).toBeEnabled();
  });

  it('starts the Google connection', async () => {
    render(<SyncStatusPanel onOpenCoach={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    await waitFor(() => expect(mocks.connect).toHaveBeenCalled());
  });

  it('sends events that are not on Google yet', async () => {
    mocks.health.mockResolvedValue({ ...healthy, calendar: { connected: true, calendarName: null, pendingEvents: 2 } });
    render(<SyncStatusPanel onOpenCoach={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Send 2 to Google' }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalled());
  });

  it('opens a coach who signed up but is not marked Customer', async () => {
    const onOpenCoach = vi.fn();
    mocks.health.mockResolvedValue({ ...healthy, signedUp: [{ id: 'c1', name: 'Pat', school: 'Example', status: 'engaged' }] });
    render(<SyncStatusPanel onOpenCoach={onOpenCoach} />);
    fireEvent.click(await screen.findByRole('button', { name: /Pat.*Example/ }));
    expect(onOpenCoach).toHaveBeenCalledWith('c1');
  });
});
