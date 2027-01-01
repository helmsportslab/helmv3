import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));
const device = vi.hoisted(() => ({ phone: false }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => device.phone, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
// The phone's bar is drawn in the shell's own slot, which this page alone doesn't have: keep what the page hands it.
const phoneBar = vi.hoisted(() => ({ back: null as { label: string; onBack: () => void } | null, action: null as ReactNode }));
vi.mock('../../../../shell/phone-chrome', async (orig) => ({
  ...(await orig<typeof import('../../../../shell/phone-chrome')>()),
  PhoneTop: (p: { back?: typeof phoneBar.back; action?: ReactNode }) => ((phoneBar.back = p.back ?? null), (phoneBar.action = p.action ?? null), null),
}));
vi.mock('../../../../shell/nav', async (orig) => ({ ...(await orig<typeof import('../../../../shell/nav')>()), rebuiltHref: (href: string) => href }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn(async () => ({ status: 'recorded' })) }));
vi.mock('@/app/golf/actions/insights-coachhelm', () => ({ refreshTeamAnalysisAsCoach: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-course-plan', () => ({ getCoursePlan: vi.fn(), getMyCoursePlan: vi.fn(), listCoursePlanCourses: vi.fn(), listMyCoursePlanCourses: vi.fn() }));

import { CH_TOAST_ACTION_MS, ToastProvider } from '../../../../ui/Toast';
import { previewReadHead, previewReadView } from '../../../../preview/fixtures-coachhelm-read';
import { COACH_MONDAY_BRIEF_HREF, type ChViewLoad, type ChViewVoice, type ReadFrom } from '../../../../data/coachhelm-views-shape';
import type { ChReadView } from '../../../../data/coachhelm-read-view-shape';
import { correctionsOf } from '../../../../data/coachhelm-engine-shape';
import type { ChCoachHelmWrites } from '../../writes';
import type { ChReadWrites } from '../actions';
import { ReadPage, ReadSkeleton, readBarTitle } from '../ReadPage';
import '../../../../__tests__/dialog-polyfill';
import { asCommandDesk } from '../../../../__tests__/command-desk';
import { resetOneKey, setOneKey } from '../../../../shell/command/one-key';

/**
 * Every Undo window is ten seconds (NP-06), whatever hold a caller asks for: run it on a fake clock that also moves with
 * real time, so clicks and Motion's frames carry on, and jump the clock past the window.
 */
async function pastUndo(run: () => Promise<void>) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true });
  try {
    await run();
  } finally {
    await vi.runOnlyPendingTimersAsync();
    vi.useRealTimers();
  }
}
const closeUndo = () => act(() => vi.advanceTimersByTime(CH_TOAST_ACTION_MS));

/**
 * The read page as each viewer gets it (7 Nov design), from the real shapers: the head's four lines, the actions directly under it
 * with one primary, the three tabs on the phone, the stepper and J and K on desktop, every state visibly its own, and a player's page
 * with no coach control and no coach-only figure in the DOM.
 */

const coachVoice = (q: string): ChViewVoice => ({ role: 'coach', ...previewReadHead(q) });
const PLAYER: ChViewVoice = { role: 'player' };
const writesSpy = (over: Partial<ChCoachHelmWrites> = {}): ChCoachHelmWrites => ({ assign: vi.fn(async () => ({ success: true })), dismiss: vi.fn(async () => ({ success: true })), undo: vi.fn(async () => ({ success: true })), ...over });

const readWritesSpy = (): ChReadWrites => ({ removeFocus: vi.fn(async () => ({ success: true })), recheck: vi.fn(async () => ({ success: true, insightsCreated: 1 })) });
const lastRead = { writes: readWritesSpy() };

function show(q: string, role: 'coach' | 'player', opts: { state?: string; load?: ChViewLoad<ChReadView>; writes?: ChCoachHelmWrites; over?: (v: ChReadView) => ChReadView; holdMs?: number; from?: ReadFrom } = {}) {
  const Wrap = ({ children }: { children: ReactNode }) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>{children}</ToastProvider>
    </LazyMotion>
  );
  const built = previewReadView(q, role, opts.state === 'gone', opts.state);
  const load = opts.load ?? ({ status: 'ready', data: opts.over ? opts.over(built) : built } as const);
  const writes = opts.writes ?? writesSpy();
  const hrefOf = (id: string) => `/read/${id}`;
  lastRead.writes = readWritesSpy();
  render(<ReadPage load={load} voice={role === 'coach' ? coachVoice(q) : PLAYER} writes={writes} playerWrites={{ accept: vi.fn(async () => ({ success: true })), decline: vi.fn(async () => ({ success: true })) }} readWrites={lastRead.writes} holdMs={opts.holdMs ?? 60} hrefOf={hrefOf} from={opts.from} />, { wrapper: Wrap });
  return writes;
}
const main = () => screen.getByRole('main');
const sec = (name: string) => main().querySelector(`[data-ch-read-sec="${name}"]`);

beforeAll(() => {
  Element.prototype.animate = vi.fn(() => ({ cancel: () => {}, finished: Promise.resolve() })) as unknown as Element['animate'];
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  device.phone = false;
});

describe('the read’s structure', () => {
  it('the head is one card with What, Why, Next and When, and the actions come straight after it', () => {
    show('penalties', 'coach');
    const article = main().querySelector('article.ch-hd-dos')!;
    const head = article.querySelector('header.ch-hd-dos__h')!;
    expect([...head.querySelectorAll('dl.ch-hd-read dt')].map((n) => n.textContent)).toEqual(['What', 'Why', 'Next', 'When']);
    expect(head.querySelector('.ch-hl-pri')?.textContent).toBe('Priority');
    // The next thing under the head is the actions' frame (they swap in it), holding the one row.
    const rows = head.nextElementSibling!.querySelectorAll<HTMLElement>('[data-ch-read-actions]');
    expect([...rows].map((n) => n.getAttribute('data-ch-read-actions'))).toEqual(['open']);
    const acts = rows[0]!;
    // One primary on the page, and it is Assign as focus; Dismiss and Message sit beside it, not in a menu.
    const primaries = main().querySelectorAll('.ch-btn--primary');
    expect(primaries.length).toBe(1);
    expect(primaries[0]?.textContent).toContain('Assign as focus');
    const row = within(acts);
    expect(row.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    const message = row.getByRole('link', { name: 'Message Eli' });
    expect(message.getAttribute('href')).toContain('messages?player=pl-eli');
    // One group of the real keys: Dismiss and Message are the same quiet Button, side by side after the primary.
    expect([...acts.children].map((n) => n.className.replace(/\s+/g, ' ').trim())).toEqual(['ch-btn ch-btn--primary', 'ch-btn ch-btn--ghost', 'ch-btn ch-btn--ghost']);
  });

  it('desktop draws every section open, in the design’s order, and no tabs', () => {
    show('penalties', 'coach');
    expect([...main().querySelectorAll('[data-ch-read-sec]')].map((n) => n.getAttribute('data-ch-read-sec'))).toEqual(['moved', 'measured', 'score', 'cause', 'where', 'rounds', 'sure', 'plan', 'right']);
    expect(screen.queryByRole('radiogroup', { name: 'Parts of this read' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Eli Brandt' })).toBeTruthy();
    expect(main().textContent).toContain('Junior · Last round Sep 28');
  });

  it('a section with no data draws nothing: the putting read has no trend and no ladder, the penalties read no drill', () => {
    show('putts', 'coach');
    expect(sec('moved')).toBeNull();
    expect(sec('week')?.textContent).toContain('Downhill ladder');
    // The gap is between two of the player's own rates: both stand on the head's scale, and there is no one else to close to.
    expect([...main().querySelectorAll('header.ch-hd-dos__h .ch-gap__m')].map((m) => m.textContent)).toEqual(['58%Downhill', '81%Level']);
    expect(sec('measured')?.textContent).not.toContain('Still to close');
    cleanup();
    show('penalties', 'coach');
    expect(sec('week')).toBeNull();
  });

  it('one page says one round count: 21 rounds on the measure, 21 on the rounds card, and the counts of the cause agree', () => {
    show('penalties', 'coach');
    const text = main().textContent ?? '';
    expect(text).not.toMatch(/\b28 rounds\b|\b4 rounds\b/);
    expect(sec('rounds')?.textContent).toContain('Newest 8 of 21');
    expect(sec('measured')?.textContent).toContain('21 rounds');
    expect(sec('cause')?.textContent).toContain('17 of 23');
    expect(sec('cause')?.textContent).toContain('14 of 23 penalties went this way.');
    expect(text).not.toContain('18.0 strokes');
  });

  it('how sure is a disclosure: closed at first, and what CoachHelm checked is inside it for a coach', async () => {
    show('penalties', 'coach');
    const key = screen.getByRole('button', { name: /How sure is this · Solid read/ });
    expect(key.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(key);
    expect(key.getAttribute('aria-expanded')).toBe('true');
    expect(sec('sure')?.textContent).toContain('Checked: Club off the tee · Where the miss finished · Par and length of the hole');
  });
});

describe('the phone', () => {
  it('the bar names the player for a coach and the category for a player; with no read to name it says Read, never CoachHelm twice', () => {
    expect(readBarTitle('Eli Brandt', 'Course management')).toBe('Eli Brandt');
    expect(readBarTitle(null, 'Putting')).toBe('Putting');
    expect(readBarTitle(null, null)).toBe('Read');
  });

  it('has three tabs under the actions, and a tab shows only its own sections', async () => {
    device.phone = true;
    show('penalties', 'coach');
    const tabs = screen.getByRole('radiogroup', { name: 'Parts of this read' });
    expect(within(tabs).getAllByRole('radio').map((b) => b.textContent)).toEqual(['Measured', 'Cause', 'Rounds']);
    expect(sec('measured')).toBeTruthy();
    expect(sec('cause')).toBeNull();
    await userEvent.click(within(tabs).getByRole('radio', { name: 'Cause' }));
    await waitFor(() => expect(sec('cause')).toBeTruthy());
    expect(sec('where')?.textContent).toContain('Oak Hollow, hole 7');
    // The tail and the player's other reads stay under every tab.
    expect(sec('plan')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'More on Eli' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Fairways with driver: 48%/ }).getAttribute('href')).toBe('/read/in-tee');
  });

  it('a player’s middle tab is What it shows', () => {
    device.phone = true;
    show('putts', 'player');
    expect(within(screen.getByRole('radiogroup', { name: 'Parts of this read' })).getAllByRole('radio').map((b) => b.textContent)).toEqual(['Measured', 'What it shows', 'Rounds']);
    expect(screen.getByRole('heading', { name: 'Your other reads' })).toBeTruthy();
  });
});

describe('desktop: the player’s reads beside the read', () => {
  it('the rail lists them by area with this one current, and the stepper says where it is', () => {
    show('penalties', 'coach');
    const rail = screen.getByRole('navigation', { name: 'Eli’s reads' });
    expect(within(rail).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/read/in-tee', '/read/in-pen', '/read/in-dbl']);
    expect(within(rail).getByRole('link', { current: true }).textContent).toContain('Penalty strokes');
    expect(main().querySelector('.ch-hr-step')?.textContent).toContain('2 of 3');
  });

  it('J opens the next read and K the one before, and neither fires while typing', () => {
    // Page letters listen where the command layer runs (#2874).
    const restore = asCommandDesk();
    try {
      show('penalties', 'coach');
      fireEvent.keyDown(window, { key: 'j' });
      expect(router.replace).toHaveBeenLastCalledWith('/read/in-dbl');
      fireEvent.keyDown(window, { key: 'k' });
      expect(router.replace).toHaveBeenLastCalledWith('/read/in-tee');
      router.replace.mockClear();
      const field = document.createElement('input');
      document.body.appendChild(field);
      fireEvent.keyDown(field, { key: 'j' });
      fireEvent.keyDown(window, { key: 'j', metaKey: true });
      expect(router.replace).not.toHaveBeenCalled();
      field.remove();
    } finally {
      restore();
    }
  });

  it('#2874 J and K do nothing with one-key shortcuts off, and nothing where the command layer is off', () => {
    const restore = asCommandDesk();
    try {
      setOneKey(false);
      show('penalties', 'coach');
      fireEvent.keyDown(window, { key: 'j' });
      fireEvent.keyDown(window, { key: 'k' });
      expect(router.replace).not.toHaveBeenCalled();
    } finally {
      restore();
      setOneKey(true);
      resetOneKey();
    }
    cleanup();
    show('penalties', 'coach');
    fireEvent.keyDown(window, { key: 'j' });
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('the steps stop at the ends', async () => {
    show('putts', 'coach');
    expect(main().querySelector('.ch-hr-step')?.textContent).toContain('1 of 3');
    expect((screen.getByRole('button', { name: 'Previous read' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Next read' }));
    expect(router.replace).toHaveBeenCalledWith('/read/in-brk');
  });
});

describe('a coach acts on the read', () => {
  it('Assign turns the row, the pill, the list and the plan at once, and saves nothing while Undo is offered', async () => {
    const writes = show('penalties', 'coach', { holdMs: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Assign as focus' }));
    expect(main().getAttribute('data-ch-read-state')).toBe('assigned');
    expect(writes.assign).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Assign as focus' })).toBeNull();
    expect(main().querySelector('header.ch-hd-dos__h .ch-hl-pri')?.textContent).toBe('Assigned');
    expect(sec('plan')?.textContent).toContain('Proposed to Eli just now');
    expect(main().querySelector('[data-ch-read-actions="assigned"]')?.textContent).toContain('Eli is told when Undo closes.');
    expect(within(screen.getByRole('navigation', { name: 'Eli’s reads' })).getByRole('link', { current: true }).textContent).toContain('Assigned');
    // Undo is the write never sent: the key comes back and nothing was saved.
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(main().getAttribute('data-ch-read-state')).toBe('open');
    expect(screen.getByRole('button', { name: 'Assign as focus' })).toBeTruthy();
    expect(writes.assign).not.toHaveBeenCalled();
  });

  it('when Undo closes, one write goes for this player and the read stays assigned', () =>
    pastUndo(async () => {
      const writes = show('penalties', 'coach');
      await userEvent.click(screen.getByRole('button', { name: 'Assign as focus' }));
      expect(writes.assign).not.toHaveBeenCalled();
      closeUndo();
      await waitFor(() => expect(writes.assign).toHaveBeenCalledTimes(1));
      expect(vi.mocked(writes.assign).mock.calls[0]?.[0]).toMatchObject({ playerId: 'pl-eli', insightId: 'in-pen' });
      await waitFor(() => expect(main().querySelector('[data-ch-read-actions="assigned"]')?.textContent).toContain('Eli sees it as a proposal'));
      expect(main().getAttribute('data-ch-read-state')).toBe('assigned');
    }));

  it('a refused Assign puts the key back and says so (CH-13001)', () =>
    pastUndo(async () => {
      show('penalties', 'coach', { writes: writesSpy({ assign: vi.fn(async () => ({ success: false, error: 'nope' })) }) });
      await userEvent.click(screen.getByRole('button', { name: 'Assign as focus' }));
      closeUndo();
      await waitFor(() => expect(document.querySelector('[data-ch-code="CH-13001"]')).toBeTruthy());
      await waitFor(() => expect(screen.getByRole('button', { name: 'Assign as focus' })).toBeTruthy());
      expect(main().getAttribute('data-ch-read-state')).toBe('open');
    }));

  it('leaving the page while Undo is offered sends the held write at once', async () => {
    const writes = show('penalties', 'coach', { holdMs: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Assign as focus' }));
    expect(writes.assign).not.toHaveBeenCalled();
    fireEvent(window, new Event('pagehide'));
    await waitFor(() => expect(writes.assign).toHaveBeenCalledTimes(1));
  });

  it('Remove focus is offered on a focus made from this read, waits behind Undo, then deletes that focus area and reads the page again', () =>
    pastUndo(async () => {
      show('penalties', 'coach', { state: 'assigned' });
      await userEvent.click(screen.getByRole('button', { name: 'Remove focus' }));
      expect(main().getAttribute('data-ch-read-state')).toBe('removed');
      expect(sec('plan')?.textContent).toContain('Not part of a focus or goal yet.');
      expect(lastRead.writes.removeFocus).not.toHaveBeenCalled();
      closeUndo();
      await waitFor(() => expect(lastRead.writes.removeFocus).toHaveBeenCalledWith('fa-read'));
      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    }));

  it('Undo on Remove focus deletes nothing', async () => {
    show('penalties', 'coach', { state: 'assigned', holdMs: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Remove focus' }));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(main().getAttribute('data-ch-read-state')).toBe('assigned');
    expect(lastRead.writes.removeFocus).not.toHaveBeenCalled();
  });

  it('Dismiss writes once, leaves the read readable with one line and Undo, and Undo restores the row', async () => {
    const writes = show('penalties', 'coach');
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(writes.dismiss).toHaveBeenCalledWith('in-pen');
    await waitFor(() => expect(main().getAttribute('data-ch-read-state')).toBe('dismissed'));
    const row = main().querySelector('[data-ch-read-actions="dismissed"]') as HTMLElement;
    expect(row.textContent).toContain('Dismissed.');
    expect(sec('measured')).toBeTruthy();
    await userEvent.click(within(row).getByRole('button', { name: 'Undo' }));
    expect(writes.undo).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Assign as focus' })).toBeTruthy());
  });
});

describe('a player on their own read', () => {
  it('has no coach control, reads against the Tour only, and Ask about this is the one primary', () => {
    show('penalties', 'player');
    expect(main().getAttribute('data-ch-read-viewer')).toBe('player');
    expect(screen.queryByRole('button', { name: /assign as focus|propose again|dismiss|undo/i })).toBeNull();
    expect(screen.queryByText(/^Message Eli/)).toBeNull();
    const primaries = main().querySelectorAll('.ch-btn--primary');
    expect(primaries.length).toBe(1);
    expect(primaries[0]?.textContent).toContain('Ask about this');
    expect(sec('measured')?.textContent).toMatch(/Still to close[\d.]+ to the Tour/);
    expect([...main().querySelectorAll('header.ch-hd-dos__h .ch-gap__m span')].map((m) => m.textContent)).toEqual(['You', 'Tour']);
    expect(screen.getByRole('heading', { level: 1, name: 'Your reads' })).toBeTruthy();
    // No priority pill for a player: only whether it is theirs.
    expect(main().querySelector('header.ch-hd-dos__h .ch-hl-pri')).toBeNull();
  });

  it('no team pool, teammate, checked line, rung or likely cause is in the DOM, on any of the three reads', async () => {
    for (const q of ['penalties', 'putts', 'approach']) {
      show(q, 'player');
      await userEvent.click(screen.getByRole('button', { name: /How sure is this/ }));
      const html = document.body.innerHTML;
      for (const word of ['Team pool', 'the team', 'teammate', 'Checked:', 'Rung', 'Likely', 'Long par 4s', 'times as often', 'Why CoachHelm thinks so', 'Eli', 'Jonah', 'Priya']) expect(html.includes(word), `${q}: ${word}`).toBe(false);
      expect(main().querySelector('[data-ch-read-coach]')).toBeNull();
      expect(screen.getByRole('heading', { name: 'What CoachHelm sees' })).toBeTruthy();
      cleanup();
    }
  });

  it('the coach’s page of the same reads holds what the player check looks for', async () => {
    show('approach', 'coach');
    await userEvent.click(screen.getByRole('button', { name: /How sure is this/ }));
    const html = document.body.innerHTML;
    for (const word of ['Team pool', 'the team', 'teammates', 'Checked:', 'Likely, from totals', 'Long par 4s', 'times as often', 'Why CoachHelm thinks so']) expect(html.includes(word), word).toBe(true);
  });

  it('a proposal from this read is answered in place, and the pill says it is waiting on them', () => {
    show('putts', 'player', { state: 'proposed' });
    expect(main().getAttribute('data-ch-read-state')).toBe('proposed');
    expect(main().querySelector('header.ch-hd-dos__h .ch-hl-pri')?.textContent).toBe('Proposed for you');
    expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeTruthy();
    expect(sec('plan')?.textContent).toContain('Suggested focus');
  });

  it('their active focus says so, and Ask steps back to secondary', () => {
    show('putts', 'player', { state: 'focus' });
    expect(main().getAttribute('data-ch-read-state')).toBe('focus');
    expect(main().querySelector('header.ch-hd-dos__h .ch-hl-pri')?.textContent).toBe('Your focus');
    expect(main().querySelectorAll('.ch-btn--primary').length).toBe(0);
    expect(sec('plan')?.textContent).toContain('Your focus');
  });
});

describe('every state looks its own', () => {
  it('stale counts the newer rounds under the claim, and Re-check now takes Assign’s place (CH-13903, CH-13906)', async () => {
    show('penalties', 'coach', { state: 'stale' });
    expect(main().getAttribute('data-ch-read-state')).toBe('stale');
    const note = main().querySelector('header.ch-hd-dos__h [data-ch-code="CH-13903"]');
    expect(note?.textContent).toContain('2 newer rounds aren’t counted yet');
    expect(screen.queryByRole('button', { name: 'Assign as focus' })).toBeNull();
    expect(main().querySelector('[data-ch-code="CH-13906"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
    // The coach's own re-check of this one player, then the page reads its data again.
    const primaries = main().querySelectorAll('.ch-btn--primary');
    expect(primaries.length).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: 'Re-check now' }));
    expect(lastRead.writes.recheck).toHaveBeenCalledWith('pl-eli');
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it('a stale read with the rounds unread still names the day, and a player is offered no re-check', () => {
    show('penalties', 'coach', { state: 'stale', over: (v) => ({ ...v, read: v.read && { ...v.read, headline: { ...v.read.headline, newer: null } } }) });
    expect(main().querySelector('[data-ch-code="CH-13903"]')?.textContent).toContain('A round played Oct 3 isn’t counted yet');
    cleanup();
    show('putts', 'player', { state: 'stale' });
    expect(screen.queryByRole('button', { name: 'Re-check now' })).toBeNull();
    expect(main().querySelector('[data-ch-code="CH-13903"]')).toBeTruthy();
  });

  it('assigned on load: the row is Message, the plan shows the focus', () => {
    show('penalties', 'coach', { state: 'assigned' });
    expect(main().getAttribute('data-ch-read-state')).toBe('assigned');
    expect(main().querySelector('[data-ch-read-actions="assigned"]')?.textContent).toContain('Message Eli');
    expect(sec('plan')?.textContent).toContain('Focus made from this read');
  });

  it('a failed load is the centred danger page with Try again, and nothing of the read (CH-13866)', async () => {
    show('penalties', 'coach', { load: { status: 'failed' } });
    const page = main().querySelector('section.ch-empty-page--danger');
    expect(page?.getAttribute('role')).toBe('alert');
    expect(page?.getAttribute('data-ch-code')).toBe('CH-13866');
    expect(main().querySelector('article.ch-hd-dos')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('a read no longer on the list is its own page, with the way back to the player’s reads (CH-13861)', () => {
    show('penalties', 'coach', { state: 'gone' });
    expect(main().getAttribute('data-ch-read-state')).toBe('gone');
    expect(main().querySelector('section.ch-empty-page--danger')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open Eli’s reads' }).getAttribute('href')).toContain('player=pl-eli');
    expect(main().querySelector('article.ch-hd-dos')).toBeNull();
  });

  it('a desk page keeps its title and its way back with no read to draw: failed, gone and off', () => {
    for (const opts of [{ load: { status: 'failed' } }, { state: 'gone' }, { load: { status: 'off', reason: null } }] as const) {
      show('penalties', 'coach', opts);
      expect(screen.getByRole('heading', { level: 1, name: 'Eli Brandt' })).toBeTruthy();
      expect(document.querySelector('[data-ctl="CTL-P013-223"]')?.getAttribute('href')).toContain('player=pl-eli');
      cleanup();
      show('penalties', 'player', opts);
      expect(screen.getByRole('heading', { level: 1, name: 'Your reads' })).toBeTruthy();
      cleanup();
    }
  });

  it('off is the CoachHelm off page with the reason (CH-13313)', () => {
    show('penalties', 'coach', { load: { status: 'off', reason: 'Exam week' } });
    expect(document.querySelector('[data-ch-code="CH-13313"]')?.textContent).toContain('Exam week');
  });

  it('a part that failed says so inside its own card, with Try again; the read above stays (CH-13281)', async () => {
    show('penalties', 'coach', { over: (v) => ({ ...v, failed: { ...v.failed, rounds: true } }) });
    const card = sec('rounds') as HTMLElement;
    expect(card.querySelector('[data-ch-code="CH-13281"]')).toBeTruthy();
    expect(card.querySelector('ol.ch-hd-rounds')).toBeNull();
    expect(main().querySelector('header.ch-hd-dos__h dl.ch-hd-read')).toBeTruthy();
    await userEvent.click(within(card).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('the holes behind a counted cause that did not load say so in their own card, under the one notice with Try again; the count above stays', async () => {
    show('penalties', 'coach', { over: (v) => ({ ...v, failed: { ...v.failed, rounds: true }, read: v.read && { ...v.read, cause: v.read.cause?.state === 'counted' ? { ...v.read.cause, holes: [] } : v.read.cause } }) });
    const card = sec('where') as HTMLElement;
    expect(card.textContent).toContain('Where it happened didn’t load');
    expect(card.querySelector('ol.ch-hr-holes')).toBeNull();
    expect((sec('cause') as HTMLElement).textContent).toContain('went this way');
    // The rounds card fails with it: two cards, one notice that names both, one way to try again.
    expect(document.querySelector('[data-ch-code="CH-1209"]')?.textContent).toMatch(/rounds.*where it happened/i);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('two reads that failed are one page notice that names the parts and holds the one Try again; each card keeps its title', () => {
    show('penalties', 'coach', { over: (v) => ({ ...v, failed: { ...v.failed, rounds: true, plans: true } }) });
    expect(document.querySelector('[data-ch-code="CH-1209"]')?.textContent).toMatch(/rounds.*plan/i);
    expect(sec('rounds')?.textContent).toContain('The rounds didn’t load');
    expect(sec('plan')?.textContent).toContain('The plan didn’t load');
    router.refresh.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('with the rounds loaded, a counted cause with no holes on file draws no Where card at all', () => {
    show('penalties', 'coach', { over: (v) => ({ ...v, read: v.read && { ...v.read, cause: v.read.cause?.state === 'counted' ? { ...v.read.cause, holes: [] } : v.read.cause } }) });
    expect(sec('where')).toBeNull();
  });

  it('a lower-is-better trend says its axis is flipped, in words beside the chart; a phone plan row puts its state word under the title', () => {
    show('penalties', 'coach');
    const card = sec('moved') as HTMLElement;
    expect(card.querySelector('[data-ch-read-dir]')?.textContent).toBe('Lower is better, so the line rises as it improves');
    // The chart reads each round on its own, and its name carries the figure and the direction.
    expect(card.querySelector('.ch-hd-strip__chart svg')?.getAttribute('aria-label')).toMatch(/over the last 8 rounds\. Lower is better, so the line rises as it improves/);
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm-read.css'), 'utf8');
    expect(css).toMatch(/\.ch-hr-page\.is-phone \.ch-hd-plan__w \{ grid-column: 2; grid-row: 2; justify-self: start; \}/);
  });

  it('the Next line keeps each separator dot with the words before it, so a wrapped line never opens with a dot', () => {
    show('putts', 'coach');
    const next = [...main().querySelectorAll('header.ch-hd-dos__h dl.ch-hd-read > div')].find((r) => r.querySelector('dt')?.textContent === 'Next');
    expect(next?.querySelector('dd')?.textContent).toBe('Downhill ladder\u00a0· 12 min\u00a0· intermediate.');
  });

  it('the split under a counted cause is two labelled figures, each with its count', () => {
    show('penalties', 'coach');
    const dl = (sec('cause') as HTMLElement).querySelector('dl.ch-hd-dx__d') as HTMLElement;
    expect([...dl.querySelectorAll('dt')].map((x) => x.textContent)).toEqual(['Off the tee, per round', 'Everywhere else, per round']);
    expect([...dl.querySelectorAll('dd')].map((x) => x.textContent)).toEqual(['0.8 · 17 counted', '0.3 · 6 counted']);
    cleanup();
    show('putts', 'coach');
    expect((sec('cause') as HTMLElement | null)?.querySelector('dl.ch-hd-dx__d') ?? null).toBeNull();
  });

  it('loading is the page’s own shape: the green head with its scale and four label rows, two actions and the cards that open the page', () => {
    for (const phone of [true, false]) {
      device.phone = phone;
      const Wrap = ({ children }: { children: ReactNode }) => <LazyMotion features={domAnimation}>{children}</LazyMotion>;
      const { container } = render(<ReadSkeleton />, { wrapper: Wrap });
      const el = container.querySelector('main') as HTMLElement;
      // The route skeleton's mark (RouteFrame, base.css) and the crossfade it asks for.
      expect(el.getAttribute('aria-busy')).toBe('true');
      expect(el.getAttribute('aria-label')).toMatch(/^Loading/);
      expect(el.getAttribute('data-ch-arrive')).toBe('crossfade');
      expect(el.querySelectorAll('article.ch-hd-dos header.ch-hd-dos__h dl.ch-hd-read > div').length).toBe(4);
      expect(el.querySelectorAll('article.ch-hd-dos .ch-hl-cact .ch-skel').length).toBe(2);
      expect(el.querySelectorAll('header.ch-hd-dos__h .ch-gap__l').length).toBe(1);
      // A desk opens on How it has moved, then What was measured; a phone on the Measured tab.
      expect([...el.querySelectorAll('.ch-hr-sec')].map((n) => n.getAttribute('data-ch-read-sec'))).toEqual(phone ? ['measured'] : ['moved', 'measured']);
      expect(el.querySelectorAll('.ch-hr-sec .ch-tile').length).toBe(phone ? 1 : 2);
      expect(!!el.querySelector('.ch-hd-rail')).toBe(!phone);
      cleanup();
    }
  });
});

describe('how it has moved', () => {
  it('is the read’s metric round by round on the one line chart, with a window switch that swaps the caption', async () => {
    show('penalties', 'coach');
    const card = sec('moved') as HTMLElement;
    expect(card.querySelector('.ch-line')).toBeTruthy();
    expect(card.textContent).toContain('Penalties per round, oldest to newest');
    expect(card.textContent).toContain('1.6 penalties a round over the last 8 rounds');
    expect(card.textContent).toContain('Tour 0.3');
    const win = within(card).getByRole('radiogroup', { name: 'Rounds shown' });
    expect(within(win).getAllByRole('radio').map((b) => b.textContent)).toEqual(['Last 8', 'Season']);
    await userEvent.click(within(win).getByRole('radio', { name: 'Season' }));
    await waitFor(() => expect(card.textContent).toContain('across the season, 10 rounds'));
    // Drawn in place: the chart asks for no draw-in.
    expect(card.querySelector('[data-draw]')).toBeNull();
  });

  it('a before and an after alone are a quiet row under the measure, never a card', () => {
    show('approach', 'coach');
    expect(sec('moved')).toBeNull();
    expect(sec('measured')?.querySelector('[data-ch-read-since]')?.textContent).toContain('From 34% to 43%, up 9 pts');
  });

  it('the rounds list says what the metric was in each round, and a counted hole its score', () => {
    show('penalties', 'coach');
    expect(sec('rounds')?.textContent).toContain('3 penalties');
    expect(sec('where')?.textContent).toContain('+2');
  });
});

describe('a player’s way to their coach', () => {
  it('Message names the coach and opens the thread with them', () => {
    show('penalties', 'player');
    expect(screen.getByRole('link', { name: 'Message Coach Reyes' }).getAttribute('href')).toBe('/golf/dashboard/messages?user=user-coach-reyes');
  });

  it('with no coach on the page it is Message your coach, to Messages', () => {
    show('penalties', 'player', { over: (v) => ({ ...v, coach: undefined }) });
    expect(screen.getByRole('link', { name: 'Message your coach' }).getAttribute('href')).toBe('/golf/dashboard/messages');
  });
});

describe('the lane stylesheet', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm-read.css'), 'utf8');
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');

  it('is layout on tokens: no hex, no raw rgb(), no !important', () => {
    expect(rules.match(/#[0-9a-fA-F]{3,8}\b/g)).toBeNull();
    expect(rules.match(/\brgba?\(/g)).toBeNull();
    expect(rules).not.toContain('!important');
  });

  it('a correction chip’s hit area is measured from the chip: the shared rule sets its position after the reset, and the lane adds no copy', () => {
    // Seen in WebKit, 10 Nov: `document.elementFromPoint` at the Cause tab returned a chip, whose ::after filled the page. jsdom has no
    // layout, so the order of the two declarations in the shared rule (coachhelm.css, fixed in 6622146c30) is held here.
    const shared = readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = /\n\.ch-hl-cx \.ch-hl-cx__c \{([^}]*)\}/.exec(shared)?.[1] ?? '';
    expect(rule.indexOf('all: unset')).toBeGreaterThanOrEqual(0);
    expect(rule.indexOf('position: relative')).toBeGreaterThan(rule.indexOf('all: unset'));
    expect(rules).not.toContain('ch-hl-cx__c');
  });

  it('names only ch- classes, and is a fraction of the 1,324 lines it replaced', () => {
    const classes = [...rules.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1] as string).filter((c) => !/^\d/.test(c));
    expect(classes.filter((c) => !c.startsWith('ch-') && !c.startsWith('is-'))).toEqual([]);
    expect(css.split('\n').length).toBeLessThan(200);
  });

  it('moves only transform and opacity, and nothing grows: no width, height or scale animation, no ring', () => {
    const transitions = [...rules.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1] as string);
    expect(transitions.every((t) => /^transform\b/.test(t))).toBe(true);
    const frames = [...rules.matchAll(/@keyframes[^{]+\{([\s\S]*?\})\s*\}/g)].map((m) => m[1] as string).join(' ');
    expect(frames).not.toMatch(/width|height|scale|stroke|inset|margin|padding/);
    expect(rules).not.toMatch(/scaleX|stroke-dash|900ms/);
  });
});

// S8 (audit 2026-12-02): a read whose trend cache or hole scores did not load says so, above Where it happened (CH-13949).
describe('S8 the read’s extras that did not load', () => {
  it('names the trend and the hole scores when both failed, and says nothing when neither did', () => {
    show('penalties', 'coach', { over: (v) => ({ ...v, failed: { ...v.failed, extras: ['cache', 'holes'] } }) });
    const note = main().querySelector('[data-ch-code="CH-13949"]');
    expect(note?.textContent).toContain('The round-by-round trend didn’t load, so the chart is left out.');
    expect(note?.textContent).toContain('Each hole’s score didn’t load, so the holes are listed without it.');
    // The shared failed-part notice: announced, with its way to recover in it (it said "Try again." with nothing to press).
    expect(note?.getAttribute('role')).toBe('alert');
    router.refresh.mockClear();
    fireEvent.click(within(note as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    cleanup();
    show('penalties', 'coach');
    expect(main().querySelector('[data-ch-code="CH-13949"]')).toBeNull();
  });

  it('names only the part that failed', () => {
    show('putts', 'player', { over: (v) => ({ ...v, failed: { ...v.failed, extras: ['holes'] } }) });
    const note = main().querySelector('[data-ch-code="CH-13949"]');
    expect(note?.textContent).toContain('Each hole’s score didn’t load');
    expect(note?.textContent).not.toContain('trend');
  });

  it('on a phone a trend that did not load is said on the tab the chart is missing from', () => {
    device.phone = true;
    show('penalties', 'coach', { over: (v) => ({ ...v, failed: { ...v.failed, extras: ['cache'] } }) });
    expect(main().querySelector('[data-ch-read-panel="measured"] [data-ch-code="CH-13949"]')?.textContent).toContain('trend didn’t load');
  });
});

describe('CH-C23 a read opened from the Monday brief goes back to it', () => {
  it('on a desk the link reads Monday brief and opens it; without the brief it is CoachHelm', () => {
    show('penalties', 'coach', { from: 'monday-brief' });
    expect(screen.getByRole('link', { name: 'Monday brief' }).getAttribute('href')).toBe(COACH_MONDAY_BRIEF_HREF);
    cleanup();
    show('penalties', 'coach');
    expect(screen.queryByRole('link', { name: 'Monday brief' })).toBeNull();
    expect(document.querySelector('[data-ctl="CTL-P013-223"]')?.textContent).toBe('CoachHelm');
  });

  it('on a phone the Back button does the same', () => {
    device.phone = true;
    show('penalties', 'coach', { from: 'monday-brief' });
    expect(phoneBar.back?.label).toBe('Monday brief');
    phoneBar.back?.onBack();
    expect(router.replace).toHaveBeenCalledWith(COACH_MONDAY_BRIEF_HREF);
  });

  it('a read that is gone still opens that player’s reads, and a player is never sent to the brief', () => {
    show('penalties', 'coach', { state: 'gone', from: 'monday-brief' });
    expect(screen.getByRole('link', { name: 'Open Eli’s reads' }).getAttribute('href')).toContain('player=pl-eli');
    cleanup();
    show('penalties', 'player', { from: 'monday-brief' });
    expect(screen.queryByRole('link', { name: 'Monday brief' })).toBeNull();
  });
});

describe('the page over a visit: reads read again, and one read after another', () => {
  const WrapPage = ({ children }: { children: ReactNode }) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>{children}</ToastProvider>
    </LazyMotion>
  );
  const view = (q: string, state?: string, over: (v: ChReadView) => ChReadView = (v) => v) => over(previewReadView(q, 'coach', state === 'gone', state));
  const withAnswers = (v: ChReadView): ChReadView => (v.read ? { ...v, read: { ...v.read, insight: { ...v.read.insight, engine: { ...v.read.insight.engine, corrections: correctionsOf(v.read.insight.id, { role: 'coach', latest: null, laterRounds: null }) } } as typeof v.read.insight } } : v);
  const writes = writesSpy();
  const rw = readWritesSpy();
  const page = (data: ChReadView, asked?: string) => <ReadPage load={{ status: 'ready', data }} asked={asked} voice={coachVoice('penalties')} writes={writes} readWrites={rw} holdMs={60} hrefOf={(id) => `/read/${id}`} />;

  it('a read dismissed here stays with its Undo when the page is read again without it; opened by another address it is gone', async () => {
    const { rerender } = render(page(view('penalties'), 'in-pen'), { wrapper: WrapPage });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(main().getAttribute('data-ch-read-state')).toBe('dismissed'));
    rerender(page(view('penalties', 'gone'), 'in-pen'));
    expect(main().getAttribute('data-ch-read-state')).toBe('dismissed');
    expect(document.querySelector('[data-ch-code="CH-13861"]')).toBeNull();
    await userEvent.click(within(main().querySelector('[data-ch-read-actions="dismissed"]') as HTMLElement).getByRole('button', { name: 'Undo' }));
    expect(writes.undo).toHaveBeenCalledTimes(1);
    rerender(page(view('penalties', 'gone'), 'another-read'));
    expect(document.querySelector('[data-ch-code="CH-13861"]')).not.toBeNull();
  });

  it('a read that was gone before the coach came is gone, whatever was dismissed', () => {
    render(page(view('penalties', 'gone'), 'in-pen'), { wrapper: WrapPage });
    expect(document.querySelector('[data-ch-code="CH-13861"]')).not.toBeNull();
  });

  it('a focus removed for good offers Assign again once the page has read it', () =>
    pastUndo(async () => {
      const { rerender } = render(page(view('penalties', 'assigned')), { wrapper: WrapPage });
      await userEvent.click(screen.getByRole('button', { name: 'Remove focus' }));
      closeUndo();
      await waitFor(() => expect(rw.removeFocus).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(main().textContent).not.toContain('until Undo closes'));
      rerender(page(view('penalties')));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Assign as focus' })).toBeTruthy());
      expect(main().getAttribute('data-ch-read-state')).toBe('open');
    }));

  it('a focus assigned and then removed in one visit leaves the read open, never Assigned to a focus that is gone', () =>
    pastUndo(async () => {
      const { rerender } = render(page(view('penalties')), { wrapper: WrapPage });
      await userEvent.click(screen.getByRole('button', { name: 'Assign as focus' }));
      closeUndo();
      await waitFor(() => expect(writes.assign).toHaveBeenCalledTimes(1));
      rerender(page(view('penalties', 'assigned')));
      await userEvent.click(await screen.findByRole('button', { name: 'Remove focus' }));
      closeUndo();
      await waitFor(() => expect(rw.removeFocus).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(main().textContent).not.toContain('until Undo closes'));
      rerender(page(view('penalties')));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Assign as focus' })).toBeTruthy());
      expect(main().getAttribute('data-ch-read-state')).toBe('open');
    }));

  it('stepping to another read while a removal waits sends it, and the read is open again on the way back', async () => {
    // The phone's row leaves with its read at once; the desktop's leaves when the swap has faded, which jsdom never plays out.
    device.phone = true;
    const other = (v: ChReadView): ChReadView => ({ ...v, read: v.read && { ...v.read, insight: { ...v.read.insight, id: 'in-two' } } });
    const { rerender } = render(page(view('penalties', 'assigned')), { wrapper: WrapPage });
    await userEvent.click(screen.getByRole('button', { name: 'Remove focus' }));
    rerender(page(view('penalties', undefined, other)));
    await waitFor(() => expect(rw.removeFocus).toHaveBeenCalledTimes(1));
    rerender(page(view('penalties')));
    await waitFor(() => expect(main().getAttribute('data-ch-read-state')).toBe('open'));
    expect(main().textContent).not.toContain('until Undo closes');
  });

  it('a read dismissed, undone and gone later is gone, not the copy kept for the Undo', async () => {
    const { rerender } = render(page(view('penalties'), 'in-pen'), { wrapper: WrapPage });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(main().getAttribute('data-ch-read-state')).toBe('dismissed'));
    await userEvent.click(within(main().querySelector('[data-ch-read-actions="dismissed"]') as HTMLElement).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(main().getAttribute('data-ch-read-state')).toBe('open'));
    rerender(page(view('penalties'), 'in-pen'));
    rerender(page(view('penalties', 'gone'), 'in-pen'));
    expect(document.querySelector('[data-ch-code="CH-13861"]')).not.toBeNull();
  });

  it('an answer and an open How sure belong to their own read, and the answer is there on the way back', async () => {
    device.phone = true;
    const pen = view('penalties', undefined, withAnswers);
    const other: ChReadView = { ...pen, read: pen.read && withAnswers({ ...pen, read: { ...pen.read, insight: { ...pen.read.insight, id: 'in-two' } } }).read };
    const { rerender } = render(page(pen), { wrapper: WrapPage });
    await userEvent.click(within(screen.getByRole('group', { name: 'Is this read right?' })).getByRole('button', { name: /Good read/ }));
    await screen.findByText(/Your answer: Good read/);
    const sure = () => screen.getByRole('button', { name: /How sure is this/ });
    await userEvent.click(sure());
    expect(sure().getAttribute('aria-expanded')).toBe('true');
    rerender(page(other));
    expect(sure().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/Your answer: Good read/)).toBeNull();
    expect(screen.getByRole('group', { name: 'Is this read right?' })).toBeTruthy();
    rerender(page(pen));
    expect(screen.getByText(/Your answer: Good read/)).toBeTruthy();
  });

  it('a clipboard the browser refuses is said (CH-3006), never silence', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    device.phone = true;
    render(page(view('penalties')), { wrapper: WrapPage });
    // The bar's More is drawn in the shell's slot: here beside the page.
    render(phoneBar.action, { wrapper: WrapPage });
    await user.click(screen.getByRole('button', { name: /More/ }));
    await user.click(await screen.findByRole('menuitem', { name: /Copy/ }));
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-3006"]')).not.toBeNull());
  });
});

describe('one row of actions gives way to the next', () => {
  it('the row left behind fades out of reach: one row for a reader and the keyboard', async () => {
    show('penalties', 'coach', { holdMs: 5000 });
    await userEvent.click(screen.getByRole('button', { name: 'Assign as focus' }));
    const live = () => [...main().querySelectorAll('[data-ch-read-actions]')].filter((n) => !n.closest('[aria-hidden="true"]')).map((n) => n.getAttribute('data-ch-read-actions'));
    expect(live()).toEqual(['assigned']);
    expect(screen.queryByRole('button', { name: 'Assign as focus' })).toBeNull();
  });
});
