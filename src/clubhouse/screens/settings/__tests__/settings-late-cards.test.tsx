// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Settings, cards that read for themselves once the page is open (full check, 31 Dec 2026). They drew nothing until their
 * read landed, then pushed the cards under them down (231px on Golf profile, 156px on a player's Notifications). Each
 * holds its place, under its own title, and rows a person adds or takes away leave in place.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ getFeedback: () => undefined, addBreadcrumb: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));
vi.mock('@/app/golf/actions/round-live', () => ({ setLiveShare: vi.fn(), setLivePrefs: vi.fn(), setNextLiveShare: vi.fn() }));
const day = vi.hoisted(() => ({ value: null as unknown, status: 'loading' as string }));
vi.mock('../../../lib/use-class-day', () => ({ useMyClassDay: () => ({ day: day.value, status: day.status, now: null, refetch: vi.fn() }), refetchMyClassDay: vi.fn(), refetchTeamClassDay: vi.fn() }));
const blocked = vi.hoisted(() => ({ list: vi.fn(), unblock: vi.fn() }));
vi.mock('@/app/golf/actions/message-safety', () => ({ listBlockedGolfUsers: blocked.list, unblockGolfUser: blocked.unblock }));

import '../../../__tests__/dialog-polyfill';
import type { LiveSharePorts } from '../../../live/share-ports';
import { coachData, playerData } from '../../../preview/fixtures-settings';
import { ToastProvider } from '../../../ui/Toast';
import { BlockedPeopleCard } from '../BlockedPeople';
import { CourseLocationCard, CourseLocationPhone, CourseSourceContext, type ChCourseRead } from '../course-location';
import { useHoldDuringClass } from '../hold-during-class';
import { LiveRoundsCard, LiveRoundsGroup } from '../LiveRounds';
import { useDelivery, useInvite, useRouting } from '../hooks';
import type { ChDevice, ChSettingsWrites } from '../model';
import { NotificationsSection } from '../Notifications';
import { DirtyContext } from '../parts';
import { NotificationsPhone } from '../phone/NotificationsPhone';
import { HeldSheetsContext, type ChHeldSheet } from '../phone/sheets';
import { refetchMyClassDay } from '../../../lib/use-class-day';
import { RemindersPhone } from '../phone/TeamPhone';
import { SchoolCalendarCard, SchoolCalendarContext, SchoolCalendarPhone, type ChSchoolCalendarRead } from '../school-calendar';

const wrapper = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{children}</ToastProvider>
  </LazyMotion>
);
const device = { push: { supported: false, subscribed: false, loading: false, permission: 'default', subscribe: vi.fn(), unsubscribe: vi.fn() } } as unknown as ChDevice;
const realMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as never;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.matchMedia = realMatchMedia;
});
/** The title of whatever is on its way. */
const waiting = (root: HTMLElement) => [...root.querySelectorAll('[aria-busy="true"] h2')].map((h) => h.textContent);

describe('a card that reads for itself holds its place', () => {
  it.each([
    ['desktop', LiveRoundsCard],
    ['iPhone', LiveRoundsGroup],
  ])('Live rounds, %s', async (_, View) => {
    let land: (v: { practiceShare: 'team' }) => void = () => {};
    const ports = { loadPrefs: () => new Promise((r) => (land = r)), setPrefs: vi.fn() } as unknown as LiveSharePorts;
    const { container } = render(<View ports={ports} />, { wrapper });
    expect(waiting(container)).toEqual(['Live rounds']);
    land({ practiceShare: 'team' });
    await screen.findByText('Practice rounds');
    expect(waiting(container)).toEqual([]);
  });

  it.each([
    ['desktop', CourseLocationCard],
    ['iPhone', CourseLocationPhone],
  ])('Course location, %s', async (_, View) => {
    let land: (v: ChCourseRead) => void = () => {};
    const source = { read: () => new Promise<ChCourseRead>((r) => (land = r)), save: vi.fn() };
    const { container } = render(
      <CourseSourceContext.Provider value={() => source}>
        <View teamId="t1" />
      </CourseSourceContext.Provider>,
      { wrapper },
    );
    expect(waiting(container)).toEqual(['Course location']);
    land({ status: 'ok', value: null });
    await screen.findByText(/^No location yet$|^Not set$/, { selector: '.ch-num' });
    expect(waiting(container)).toEqual([]);
  });

  it('During class: waiting while the class day is read, nothing once it says there is none', () => {
    let seen: unknown;
    function Probe({ who }: { who: ReturnType<typeof playerData> }) {
      seen = useHoldDuringClass(who);
      return null;
    }
    const player = { ...playerData(true), playerId: 'p1', teamId: 't1' };
    const { rerender } = render(<Probe who={player} />, { wrapper });
    expect(seen).toBe('loading');
    day.status = 'ready';
    rerender(<Probe who={player} />);
    expect(seen).toBeNull();
    day.status = 'loading';
    rerender(<Probe who={coachData()} />);
    expect(seen).toBeNull();
  });

  it('During class: asking again later does not bring the waiting card back', () => {
    let seen: unknown;
    function Probe() {
      seen = useHoldDuringClass({ ...playerData(true), playerId: 'p1', teamId: 't1' });
      return null;
    }
    day.status = 'ready';
    const { rerender } = render(<Probe />, { wrapper });
    expect(seen).toBeNull();
    day.status = 'loading';
    rerender(<Probe />);
    expect(seen).toBeNull();
  });

  it.each([
    ['desktop', NotificationsSection],
    ['iPhone', NotificationsPhone],
  ])('During class, %s: a read that failed says so, and Try again asks once more', async (_, View) => {
    day.status = 'error';
    render(<View data={{ ...playerData(true), playerId: 'p1', teamId: 't1' }} writes={{ refresh: vi.fn() } as unknown as ChSettingsWrites} device={device} />, { wrapper });
    const notice = document.querySelector<HTMLElement>('[data-ch-code="CH-8216"]')!;
    expect(notice.textContent).toMatch(/Hold during class didn’t load/);
    await userEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(refetchMyClassDay).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['desktop', SchoolCalendarCard, '.ch-set-row'],
    ['iPhone', SchoolCalendarPhone, '.ch-setm-row'],
  ])('School calendar, %s: as many rows waiting as with one term', async (_, View, row) => {
    let land: (v: ChSchoolCalendarRead) => void = () => {};
    const { container } = render(
      <SchoolCalendarContext.Provider value={() => new Promise((r) => (land = r))}>
        <View teamId="t1" teamTimeZone="America/New_York" />
      </SchoolCalendarContext.Provider>,
      { wrapper },
    );
    const before = container.querySelectorAll(row).length;
    land({ status: 'ok', value: { terms: [{ id: 'a', label: 'Spring 2099', classesStart: '2099-01-11', classesEnd: '2099-04-30', examsEnd: '2099-05-07', timeZone: 'America/New_York', phase: 'classes' }], breaks: [] } });
    await screen.findByText('Spring 2099');
    await waitFor(() => expect(container.querySelectorAll(row).length).toBe(before));
  });
});

describe('a control follows what the page reads again', () => {
  const quietWrites = {} as ChSettingsWrites;
  it('email and push switches, and the weekly email', () => {
    const { result, rerender } = renderHook(({ p, d }) => useDelivery(p, d, quietWrites), { wrapper, initialProps: { p: { email: true } as Record<string, boolean>, d: { error: false as const, value: true } } });
    expect([result.current.p.email, result.current.dg]).toEqual([true, true]);
    rerender({ p: { email: false }, d: { error: false, value: false } });
    expect([result.current.p.email, result.current.dg]).toEqual([false, false]);
  });

  it('CoachHelm updates', () => {
    const { result, rerender } = renderHook(({ i }) => useRouting(i, quietWrites), { wrapper, initialProps: { i: { prefs: {} as never, quiet: false } } });
    rerender({ i: { prefs: {} as never, quiet: true } });
    expect(result.current.quiet).toBe(true);
  });

  it('the team code another coach replaced', () => {
    const { result, rerender } = renderHook(({ c }) => useInvite(c, quietWrites), { wrapper, initialProps: { c: 'OLD12345' } });
    rerender({ c: 'NEW12345' });
    expect(result.current.code).toBe('NEW12345');
  });

  it('a read that lands during a save is passed over: it may be from before it', async () => {
    let land: (r: { success: true }) => void = () => {};
    const writes = { setDelivery: () => new Promise((r) => (land = r)) } as unknown as ChSettingsWrites;
    const { result, rerender } = renderHook(({ p }) => useDelivery(p, null, writes), { wrapper, initialProps: { p: { email: true } as Record<string, boolean> } });
    act(() => result.current.flip('email', 'email')(false));
    rerender({ p: { email: true } });
    await act(async () => land({ success: true }));
    expect(result.current.p.email).toBe(false);
  });
});

describe('Course location typed in the page is guarded', () => {
  const source = { read: async (): Promise<ChCourseRead> => ({ status: 'ok', value: { lat: 35.2, lng: -79.5, label: 'Home course' } }), save: vi.fn() };
  const makeDirty = async () => fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'North course' } });
  it.each([
    ['desktop', CourseLocationCard],
    ['iPhone', CourseLocationPhone],
  ])('%s: the page hears of it', async (_, View) => {
    const report = vi.fn();
    render(
      <DirtyContext.Provider value={report}>
        <CourseSourceContext.Provider value={() => source}>
          <View teamId="t1" />
        </CourseSourceContext.Provider>
      </DirtyContext.Provider>,
      { wrapper },
    );
    await makeDirty();
    expect(report).toHaveBeenLastCalledWith('course', true);
  });

  it('iPhone: Back asks first, and Discard goes back', async () => {
    let sheet: ChHeldSheet | null = null;
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    render(
      <HeldSheetsContext.Provider value={(s) => ((sheet = s), () => {})}>
        <CourseSourceContext.Provider value={() => source}>
          <CourseLocationPhone teamId="t1" />
        </CourseSourceContext.Provider>
      </HeldSheetsContext.Provider>,
      { wrapper },
    );
    await screen.findByLabelText('Name');
    expect(sheet!.held()).toBe(false);
    await makeDirty();
    expect(sheet!.held()).toBe(true);
    act(() => sheet!.requestClose());
    await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    expect(sheet!.held()).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });
});

describe('rows leave in place', () => {
  it('Blocked people: an unblocked person fades out, then the list says nobody is blocked', async () => {
    blocked.list.mockResolvedValue({ success: true, available: true, people: [{ userId: 'a', name: 'Alex Example', blockedAt: '2026-12-01' }, { userId: 'b', name: 'Bo Example', blockedAt: '2026-12-01' }] });
    blocked.unblock.mockResolvedValue({ success: true });
    render(<BlockedPeopleCard />, { wrapper });
    const row = (await screen.findByText('Alex Example')).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Unblock' }));
    await waitFor(() => expect(row.hasAttribute('data-leaving')).toBe(true));
    await waitFor(() => expect(screen.queryByText('Alex Example')).toBeNull());
    expect(screen.getByText('Bo Example')).toBeTruthy();
  });

  it('Blocked people: the last person fades out too', async () => {
    blocked.list.mockResolvedValue({ success: true, available: true, people: [{ userId: 'a', name: 'Alex Example', blockedAt: '2026-12-01' }] });
    blocked.unblock.mockResolvedValue({ success: true });
    render(<BlockedPeopleCard />, { wrapper });
    const row = (await screen.findByText('Alex Example')).closest('li')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Unblock' }));
    await waitFor(() => expect(row.hasAttribute('data-leaving')).toBe(true));
    expect(screen.getByText(/You haven’t blocked anyone/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Alex Example')).toBeNull());
  });

  it('iPhone reminders: the two times fade out as Send reminders goes off', async () => {
    const writes = { saveReminders: vi.fn(async () => ({ success: true })) } as unknown as ChSettingsWrites;
    render(<RemindersPhone reminders={{ enabled: true, earlyHours: 48, lateMinutes: 60 }} writes={writes} />, { wrapper });
    const time = screen.getByRole('button', { name: /First reminder/ });
    await userEvent.click(screen.getByRole('switch', { name: 'Send reminders' }));
    await waitFor(() => expect(time.hasAttribute('data-leaving')).toBe(true));
    await waitFor(() => expect(screen.queryByText('First reminder')).toBeNull());
  });
});

it('iPhone: a field under its label keeps its full height (the row squeezed it to 34px)', () => {
  const css = readFileSync('src/clubhouse/styles/settings.css', 'utf8');
  const rule = /\n {2}\.ch-setm-field__i \{([^}]*)\}/.exec(css)![1]!;
  expect(rule).toMatch(/flex: none;/);
  expect(rule).toMatch(/height: max\(44px,/);
});
