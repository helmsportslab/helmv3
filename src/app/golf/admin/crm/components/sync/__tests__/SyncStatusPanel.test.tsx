import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ health: vi.fn(), connect: vi.fn(async () => {}), push: vi.fn(async () => ({ synced: 2, failed: 0 })) }));
vi.mock('@/app/golf/actions/crm-sync-health', () => ({ getCrmSyncHealth: mocks.health }));
vi.mock('@/lib/crm/google-calendar-client', () => ({
  connectGoogleCalendar: mocks.connect,
  pushPendingEventsToGoogle: mocks.push,
}));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SyncStatusPanel } from '../SyncStatusPanel';

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const healthy = {
  gmail: { lastOkAt: minutesAgo(20), failuresThisWeek: 0 },
  engagement: { lastOkAt: minutesAgo(100), failuresThisWeek: 0 },
  resendLastEventAt: minutesAgo(300),
  calendar: { connected: false, calendarName: null, pendingEvents: 0 },
  signedUp: [] as Array<{ id: string; name: string; school: string; status: string }>,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.health.mockResolvedValue(healthy);
});

describe('SyncStatusPanel', () => {
  it('says a feed is late when it stopped reporting', async () => {
    mocks.health.mockResolvedValue({ ...healthy, gmail: { lastOkAt: minutesAgo(60 * 5), failuresThisWeek: 4 } });
    render(<SyncStatusPanel onOpenCoach={() => {}} />);
    expect(await screen.findByText('Late')).toBeTruthy();
    expect(screen.getAllByText('Working')).toHaveLength(2);
    expect(screen.getByText(/4 failed this week/)).toBeTruthy();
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

  it('opens a coach who signed up but is not marked Won', async () => {
    const onOpenCoach = vi.fn();
    mocks.health.mockResolvedValue({ ...healthy, signedUp: [{ id: 'c1', name: 'Pat', school: 'Example', status: 'engaged' }] });
    render(<SyncStatusPanel onOpenCoach={onOpenCoach} />);
    fireEvent.click(await screen.findByRole('button', { name: /Pat · Example/ }));
    expect(onOpenCoach).toHaveBeenCalledWith('c1');
  });
});
