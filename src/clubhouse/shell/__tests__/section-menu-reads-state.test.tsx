import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The phone section menu's own reads (PLACEMENT.md step 4; production bug 14 Dec 2026: nothing ever filled `extra`, so
 * every menu said "Calendar couldn't load"). The provider reads once the phone shell is idle, holds the answer across
 * re-renders and navigations, asks again on an open only when its copy is stale, and reads again for another team.
 */
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({}) }));
vi.mock('../../data/section-menu', () => ({ getSectionMenuExtra: vi.fn(async () => null) }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn() }));

import type { ChShellData } from '../../data/shell';
import type { MenuExtra } from '../menu-data';
import { SECTION_MENU_STALE_MS, SectionMenuProvider, useSectionMenu } from '../section-menu-state';

const SHELL: ChShellData = { pendingJoinRequests: 0, timezone: 'America/New_York', askAvailable: true, overdueTasks: 0 };
const EXTRA: MenuExtra = {
  nextEvent: { id: 'e1', href: '/golf/dashboard/calendar?event=e1', kind: 'Practice', title: 'Short-game block', startsAt: '2099-10-14T19:30:00Z', endsAt: '2099-10-14T21:00:00Z', place: 'Practice green' },
  rosterSize: 8,
};

let phone = true;
beforeEach(() => {
  phone = true;
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) => ({ matches: phone && !query.includes('reduce'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Probe() {
  const m = useSectionMenu();
  return (
    <>
      <output data-testid="title">{m.model?.upNext.title}</output>
      <output data-testid="roster">{m.model?.tiles.find((t) => t.id === 'roster')?.figure}</output>
      <button type="button" onClick={() => m.setOpen(true)}>open</button>
      <button type="button" onClick={() => m.setOpen(false)}>shut</button>
    </>
  );
}

function view(load: () => Promise<MenuExtra | null>, props: { teamId?: string; pathname?: string; shell?: ChShellData } = {}) {
  const el = (p: typeof props) => (
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    <SectionMenuProvider role="coach" shell={p.shell ?? SHELL} pathname={p.pathname ?? '/golf/dashboard'} teamId={p.teamId ?? 't1'} loadExtra={load}>
      <Probe />
    </SectionMenuProvider>
  );
  const r = render(el(props));
  return { ...r, again: (p: typeof props) => r.rerender(el(p)) };
}

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));
/** jsdom has no requestIdleCallback: the provider falls back to a timer. */
const idle = () => act(() => new Promise<void>((r) => setTimeout(r, 1600)));

describe('SectionMenuProvider reads', () => {
  it('pre-warms on a phone: checking first, then the read', async () => {
    const load = vi.fn(async () => EXTRA);
    view(load);
    expect(screen.getByTestId('title').textContent).toBe('Checking the calendar');
    await idle();
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('title').textContent).toBe('Short-game block');
    expect(screen.getByTestId('roster').textContent).toBe('8');
  });

  it('re-renders and navigations do not read again; an open on a fresh copy does not either', async () => {
    const load = vi.fn(async () => EXTRA);
    const v = view(load);
    await idle();
    v.again({ pathname: '/golf/dashboard/roster' });
    v.again({ pathname: '/golf/dashboard/stats', shell: { ...SHELL } });
    fireEvent.click(screen.getByText('open'));
    await settle();
    fireEvent.click(screen.getByText('shut'));
    fireEvent.click(screen.getByText('open'));
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('an open on a stale copy reads again, and a failed field keeps its last value meanwhile', async () => {
    const load = vi.fn<() => Promise<MenuExtra | null>>(async () => EXTRA);
    view(load);
    await idle();
    const later = Date.now() + SECTION_MENU_STALE_MS + 1;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    load.mockResolvedValueOnce({ nextEvent: null });
    fireEvent.click(screen.getByText('open'));
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('title').textContent).toBe('No events this week');
    expect(screen.getByTestId('roster').textContent).toBe('8');
  });

  it('only a failed read says the calendar couldn’t load, and the next open asks again', async () => {
    const load = vi.fn<() => Promise<MenuExtra | null>>(async () => {
      throw new Error('offline');
    });
    view(load);
    await idle();
    expect(screen.getByTestId('title').textContent).toBe('Calendar couldn’t load');
    load.mockResolvedValueOnce(EXTRA);
    fireEvent.click(screen.getByText('open'));
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('title').textContent).toBe('Short-game block');
  });

  it('another team reads again, and never shows the last team’s answer', async () => {
    const load = vi.fn(async () => EXTRA);
    const v = view(load);
    await idle();
    let resolve!: (x: MenuExtra) => void;
    load.mockImplementationOnce(() => new Promise<MenuExtra>((r) => (resolve = r)));
    v.again({ teamId: 't2' });
    expect(screen.getByTestId('title').textContent).toBe('Checking the calendar');
    await idle();
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => resolve({ nextEvent: null }));
    expect(screen.getByTestId('title').textContent).toBe('No events this week');
  });

  it('off a phone nothing is read until the menu opens; a fixture is never read', async () => {
    phone = false;
    const load = vi.fn(async () => EXTRA);
    view(load);
    await idle();
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('open'));
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
    cleanup();
    const fixture = vi.fn(async () => EXTRA);
    view(fixture, { shell: { ...SHELL, fixture: true } });
    await idle();
    fireEvent.click(screen.getByText('open'));
    await settle();
    expect(fixture).not.toHaveBeenCalled();
    expect(screen.getByTestId('title').textContent).toBe('Calendar couldn’t load');
  });
});
