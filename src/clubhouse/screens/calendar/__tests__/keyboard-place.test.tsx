import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A key that goes away when it is pressed hands the keyboard on: left on the page itself, the next Tab starts over at the top. */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/calendar', useSearchParams: () => new URLSearchParams() }));
const feeds = vi.hoisted(() => ({ getCalendarFeeds: vi.fn(), createCalendarFeed: vi.fn(), regenerateCalendarFeed: vi.fn(), deleteCalendarFeed: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-feeds', () => feeds);
const files = vi.hoisted(() => ({ getEventDocuments: vi.fn(), attachDocumentToEvent: vi.fn(), detachDocumentFromEvent: vi.fn() }));
vi.mock('@/app/golf/actions/event-documents', () => files);

import '../../../__tests__/dialog-polyfill';
import { ChangeMarksProvider } from '../../../lib/use-change-marks';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_CALENDAR } from '../../../preview/fixtures-calendar';
import { CancelRoundDialog } from '../cancel-round';
import { ChangeNote } from '../change-note';
import { SubscribeSheet } from '../editor';
import { RoundEditor } from '../editor-round';
import { EventFiles } from '../extras';
import type { ChInsp, InspCtx } from '../inspector';
import { PhoneSheets } from '../phone-sheets';
import type { ChCalChange } from '../change-view';

const TEAM = { id: 'f1', name: 'Team', type: 'team' as const, url: 'https://helm.test/api/calendar/feeds/old-team' };
const inApp = (node: React.ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
beforeEach(() => {
  for (const f of Object.values(feeds)) f.mockReset();
  feeds.getCalendarFeeds.mockResolvedValue({ success: true, data: [TEAM] });
});
afterEach(() => {
  cleanup();
  document.cookie.split('; ').forEach((c) => (document.cookie = `${c.split('=')[0]}=; max-age=0; path=/`));
});

describe('Subscribe, a link’s question', () => {
  const row = async () => (await screen.findByText('Team schedule', { selector: 'b' })).closest('.ch-feed') as HTMLElement;

  it.each(['New link', 'Remove'])('Keep link goes back to %s, which asked', async (key) => {
    const user = userEvent.setup();
    inApp(<SubscribeSheet open onClose={vi.fn()} {...{ role: 'coach' as const }} />);
    const r = await row();
    await user.click(within(r).getByRole('button', { name: key }));
    await user.click(within(r).getByRole('button', { name: 'Keep link' }));
    expect(document.activeElement).toBe(within(r).getByRole('button', { name: key }));
  });

  it('a removed link leaves the keyboard on Create link', async () => {
    feeds.deleteCalendarFeed.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    inApp(<SubscribeSheet open onClose={vi.fn()} {...{ role: 'coach' as const }} />);
    const r = await row();
    await user.click(within(r).getByRole('button', { name: 'Remove' }));
    await user.click(within(within(r).getByRole('group')).getByRole('button', { name: /Remove/ }));
    const make = await within(r).findByRole('button', { name: /Create/ });
    await waitFor(() => expect(document.activeElement).toBe(make));
  });
});

describe('A change on an event', () => {
  const change = { id: 'c1', kind: 'moved', badge: 'Moved', title: 'Practice moved', panelLine1: 'Practice moved', panelRows: [], at: '2026-10-14T12:00:00Z', byMe: false, partial: false, was: {}, rowMark: true, count: 1, reason: null, fromSlot: { date: '2026-10-14', start: 9, label: '9 AM' }, byLabel: null } as unknown as ChCalChange;

  it('Got it goes on to Show it again, and back', async () => {
    const user = userEvent.setup();
    inApp(
      <ChangeMarksProvider marks={[]}>
        <ChangeNote e={{ change, cancelled: false, cancelNote: null, people: [], title: 'Practice' }} />
      </ChangeMarksProvider>,
    );
    await user.click(screen.getByRole('button', { name: /Got it/ }));
    const again = screen.getByRole('button', { name: 'Show the change again' });
    expect(document.activeElement).toBe(again);
    await user.click(again);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Got it/ }));
  });
});

describe('Files on an event', () => {
  it('a removed file leaves the keyboard on Attach', async () => {
    files.getEventDocuments.mockResolvedValue({ success: true, data: [{ note: null, document: { id: 'd1', title: 'Local rules', file_size: 10 } }] });
    files.detachDocumentFromEvent.mockResolvedValue({ success: true });
    const user = userEvent.setup();
    inApp(
      <div className="ch-in">
        <EventFiles eventId="e1" teamId="t1" canEdit />
      </div>,
    );
    await user.click(await screen.findByRole('button', { name: 'Remove Local rules' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Attach' }));
  });
});

describe('Edit round', () => {
  const base = PREVIEW_CALENDAR.events.find((e) => e.type === 'tournament' && !e.allDay)!;
  const event = { ...base, id: 'r1', start: 8, end: 13, allDay: false, span: null, cancelled: false, round: { tournamentId: 't1', name: 'Pinehurst Invitational', roundNo: 1, roundsCount: 2, version: 1, status: 'upcoming', startType: 'tee_times', lockedAt: null, lineup: 'draft', tournamentCancelled: false, courseLabel: null } } as unknown as typeof base;

  it('Clear time goes on to Add time, and back', async () => {
    const user = userEvent.setup();
    inApp(<RoundEditor event={event} people={[]} timezone="America/New_York" onClose={vi.fn()} onSaved={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Clear time' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add time' }));
    await user.click(screen.getByRole('button', { name: 'Add time' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Clear time' }));
  });

  it('Cancel round asks before it drops what was changed, and goes straight on when nothing was', async () => {
    const user = userEvent.setup();
    const onCancelRound = vi.fn();
    inApp(<RoundEditor event={event} people={[]} timezone="America/New_York" onClose={vi.fn()} onSaved={vi.fn()} onCancelRound={onCancelRound} />);
    await user.click(screen.getByRole('button', { name: 'Clear time' }));
    await user.click(screen.getByRole('button', { name: 'Cancel round' }));
    expect(onCancelRound).not.toHaveBeenCalled();
    await user.click(within(await screen.findByRole('dialog', { name: 'Discard your changes?' })).getByRole('button', { name: 'Discard' }));
    expect(onCancelRound).toHaveBeenCalledTimes(1);
    cleanup();
    inApp(<RoundEditor event={event} people={[]} timezone="America/New_York" onClose={vi.fn()} onSaved={vi.fn()} onCancelRound={onCancelRound} />);
    await user.click(screen.getByRole('button', { name: 'Cancel round' }));
    expect(onCancelRound).toHaveBeenCalledTimes(2);
  });

  it('shows no end time on a round that has none, rather than one it never saves', () => {
    inApp(<RoundEditor event={{ ...event, end: null }} people={[]} timezone="America/New_York" onClose={vi.fn()} onSaved={vi.fn()} />);
    expect((screen.getByRole('combobox', { name: 'Ends' }) as HTMLInputElement).value).toBe('');
  });

  it('Cancel the whole tournament instead goes on to the reason', async () => {
    const user = userEvent.setup();
    inApp(<CancelRoundDialog event={event} onClose={vi.fn()} onConfirm={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Cancel the whole tournament instead' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Reason (optional)'));
  });
});

describe('The iPhone sheet', () => {
  it('starts the next view on its title', () => {
    const ctx = { role: 'coach', events: [], overlaps: [], people: new Map(), range: { from: '2026-10-01', to: '2026-11-01' }, now: { date: '2026-10-14', hour: 9 }, timezone: 'America/New_York', go: vi.fn() } as unknown as InspCtx;
    const sheet = (insp: ChInsp, title: string) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <PhoneSheets ctx={ctx} insp={insp} title={title} needs={false} onNeeds={vi.fn()} onInsp={vi.fn()} />
        </ToastProvider>
      </LazyMotion>
    );
    const r = render(sheet({ kind: 'overlaps', event: 'e1' }, 'Practice'));
    (document.activeElement as HTMLElement | null)?.blur();
    r.rerender(sheet({ kind: 'overlaps' }, 'Schedule overlaps'));
    expect(document.activeElement).toBe(screen.getAllByRole('heading', { name: 'Schedule overlaps' })[0]);
  });
});
