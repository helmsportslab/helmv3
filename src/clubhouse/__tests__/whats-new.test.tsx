// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WhatsNewItem } from '@/app/golf/actions/whats-new';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/whats-new' }));
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const phoneState = vi.hoisted(() => ({ phone: false }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => phoneState.phone }));
const refreshState = vi.hoisted(() => ({ refreshing: false }));
vi.mock('../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), refreshing: refreshState.refreshing }) }));
vi.mock('../lib/session-state', async () => {
  const { useState } = await import('react');
  return { useChSessionState: <T,>(_k: string, initial: T) => useState<T>(initial) };
});

import { passage, toWhatsNew, WHATS_NEW_FAILED } from '../data/whats-new-shape';
import { PREVIEW_WHATS_NEW, PREVIEW_WHATS_NEW_EMPTY, PREVIEW_WHATS_NEW_NO_TEAM, PREVIEW_WHATS_NEW_PARTIAL, PREVIEW_WHATS_NEW_TRUNCATED } from '../preview/fixtures-whats-new';
import { WhatsNew, whatsNewLink } from '../screens/whats-new/WhatsNew';
import { WhatsNewSkeleton } from '../screens/whats-new/WhatsNewSkeleton';

afterEach(() => {
  cleanup();
  refreshState.refreshing = false;
  phoneState.phone = false;
});

/** The list and its filter; the cards over and beside it have their own tests (whats-new-widgets.test.tsx). */
const feed = () => within(document.querySelector<HTMLElement>('.ch-wn-main')!);

const NOW = Date.UTC(2026, 9, 14, 20, 0);
const item = (over: Partial<WhatsNewItem>): WhatsNewItem => ({ type: 'insight_detected', occurredAt: '2026-10-14T17:00:00Z', playerId: 'p1', playerName: 'Ada Park', title: 'Putting', insightId: 'i1', ...over });

describe('toWhatsNew', () => {
  it('groups by the team’s calendar day, not UTC: 01:30 UTC on the 15th is still the 14th in New York', () => {
    const feed = toWhatsNew([item({ occurredAt: '2026-10-15T01:30:00Z', insightId: 'a' }), item({ occurredAt: '2026-10-14T13:00:00Z', insightId: 'b' })], { nowMs: NOW, zone: 'America/New_York' });
    expect(feed.days.map((d) => [d.label, d.items.length])).toEqual([['Today', 2]]);
    expect(feed.days[0]!.items.map((i) => i.time)).toEqual(['9:30 PM', '9:00 AM']);
  });

  it('labels Today, Yesterday and then the weekday and date, newest first', () => {
    const feed = toWhatsNew([item({ occurredAt: '2026-10-09T15:00:00Z', insightId: 'c' }), item({ occurredAt: '2026-10-14T15:00:00Z', insightId: 'a' }), item({ occurredAt: '2026-10-13T15:00:00Z', insightId: 'b' })], { nowMs: NOW, zone: 'America/New_York' });
    expect(feed.days.map((d) => d.label)).toEqual(['Today', 'Yesterday', 'Fri, Oct 9']);
  });

  it('counts by kind, sets only resolved insights and completed focus areas as good, and drops a repeat of the same event', () => {
    const feed = toWhatsNew(
      [item({ type: 'insight_resolved', insightId: 'a' }), item({ type: 'pattern_validated', patternId: 'p', insightId: undefined }), item({ type: 'focus_area_completed', focusAreaId: 'f', insightId: undefined }), item({ type: 'focus_area_created', focusAreaId: 'g', insightId: undefined }), item({ type: 'insight_resolved', insightId: 'a' })],
      { nowMs: NOW },
    );
    expect(feed.counts).toEqual({ all: 4, insights: 1, patterns: 1, focus: 2 });
    expect(feed.days.flatMap((d) => d.items).filter((i) => i.good).map((i) => i.what).sort()).toEqual(['Focus area completed', 'Insight resolved']);
  });

  it('a focus area recorded as no change or worse is finished, never good news', () => {
    const done = (focusAreaId: string, outcome?: string) => item({ type: 'focus_area_completed', focusAreaId, insightId: undefined, outcome });
    const feed = toWhatsNew([done('a'), done('b', 'improved'), done('c', 'no_change'), done('d', 'worsened')], { nowMs: NOW });
    expect(feed.days.flatMap((d) => d.items).map((i) => [i.key.split(':')[1], i.good])).toEqual([['a', true], ['b', true], ['c', false], ['d', false]]);
  });

  it('skips an event with no usable time and falls back to the default zone for a bad one', () => {
    const feed = toWhatsNew([item({ occurredAt: 'not a date' }), item({ insightId: 'ok' })], { nowMs: NOW, zone: 'Mars/Olympus' });
    expect(feed.total).toBe(1);
    expect(feed.days[0]!.items[0]!.time).toBe('1:00 PM');
  });

  it('trims a long passage at a word and says nothing for blank text', () => {
    expect(passage('   ')).toBeNull();
    expect(passage(undefined)).toBeNull();
    const long = passage('word '.repeat(100))!;
    expect(long.length).toBeLessThanOrEqual(221);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('WhatsNew', () => {
  it('draws the week by day, with each row naming the player and what happened', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    expect(screen.getByRole('heading', { level: 1, name: 'What’s new' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeTruthy();
    const today = screen.getByRole('list', { name: /^Today, 3 updates/ });
    expect(within(today).getByText('Short putts inside six feet')).toBeTruthy();
    expect(within(today).getByText('Insight resolved')).toBeTruthy();
  });

  it('leads a desktop row with its time; on the phone the time opens the line under the title, so the text has the row', () => {
    const { unmount } = render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    const desk = within(screen.getByRole('list', { name: /^Today, 3 updates/ })).getAllByRole('listitem')[0]!;
    expect(desk.querySelector('.ch-lgr__lead')!.textContent!.trim()).toBe('1:42 PM');
    expect(desk.querySelector('.ch-wn-who')!.textContent).toBe('Jonah Okafor\u00a0· Insight resolved');
    unmount();
    phoneState.phone = true;
    render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    const phone = within(screen.getByRole('list', { name: /^Today, 3 updates/ })).getAllByRole('listitem')[0]!;
    expect(phone.querySelector('.ch-lgr__lead')!.textContent!.trim()).toBe('');
    expect(phone.querySelector('.ch-wn-who')!.textContent).toBe('1:42 PM\u00a0· Jonah Okafor\u00a0· Insight resolved');
  });

  it('opens an insight on its open read, a focus area on the player’s Development tab and the rest on their stats', () => {
    expect(whatsNewLink({ playerId: 'p1', kind: 'insights', insightId: 'in-7' }, { 'in-7': 'in-7' })).toBe('/golf/dashboard/coachhelm?view=read&player=p1&insight=in-7');
    expect(whatsNewLink({ playerId: 'p1', kind: 'patterns' })).toBe('/golf/dashboard/stats?player=p1');
    expect(whatsNewLink({ playerId: 'p1', kind: 'focus' })).toBe('/golf/dashboard/stats?player=p1&tab=dev');
    expect(whatsNewLink({ playerId: 'p1', kind: 'insights' })).toBe('/golf/dashboard/stats?player=p1');
  });

  // Known problem I-1: a row found this morning opened "This read is no longer open".
  it('CH-13861 an insight joined into another card opens that card, and one with no open read opens the player’s reads', () => {
    expect(whatsNewLink({ playerId: 'p1', kind: 'insights', insightId: 'par-4' }, { 'par-4': 'par-3' })).toBe('/golf/dashboard/coachhelm?view=read&player=p1&insight=par-3');
    expect(whatsNewLink({ playerId: 'p1', kind: 'insights', insightId: 'gone' }, {})).toBe('/golf/dashboard/coachhelm?view=player&player=p1&at=reads');
  });

  it('CH-13861 a row’s link is safe before the open reads are known, and exact once they are', async () => {
    const data = toWhatsNew([item({ insightId: 'a' })], { nowMs: NOW });
    let land: (r: Record<string, string>) => void = () => {};
    const reads = new Promise<Record<string, string>>((r) => (land = r));
    render(<WhatsNew data={data} reads={reads} />);
    expect(feed().getByRole('link', { name: /Putting/ }).getAttribute('href')).toBe('/golf/dashboard/coachhelm?view=player&player=p1&at=reads');
    await act(async () => land({ a: 'b' }));
    expect(feed().getByRole('link', { name: /Putting/ }).getAttribute('href')).toBe('/golf/dashboard/coachhelm?view=read&player=p1&insight=b');
  });

  it('CH-13230 a refresh that fails keeps each row’s exact read, along with the week', async () => {
    const data = toWhatsNew([item({ insightId: 'a' })], { nowMs: NOW });
    const { rerender } = render(<WhatsNew data={data} reads={Promise.resolve({ a: 'b' })} />);
    await act(async () => {});
    await act(async () => rerender(<WhatsNew data={WHATS_NEW_FAILED} reads={Promise.resolve({})} />));
    expect(screen.getByText('This week may be out of date')).toBeTruthy();
    expect(feed().getByRole('link', { name: /Putting/ }).getAttribute('href')).toBe('/golf/dashboard/coachhelm?view=read&player=p1&insight=b');
  });

  it('CH-13285 picking the kind that didn’t load says so where its rows would be', async () => {
    const user = userEvent.setup();
    render(<WhatsNew data={PREVIEW_WHATS_NEW_PARTIAL} />);
    await user.click(screen.getByRole('radio', { name: 'Patterns didn’t load' }));
    expect(screen.getByText('Patterns didn’t load')).toBeTruthy();
    expect(feed().queryByRole('list')).toBeNull();
  });

  it('on the phone a repeated player and kind still stand apart from the time for VoiceOver', () => {
    phoneState.phone = true;
    render(<WhatsNew data={toWhatsNew([item({ insightId: 'a', title: 'First' }), item({ insightId: 'b', title: 'Second' })], { nowMs: NOW })} />);
    expect(feed().getAllByRole('link')[1]!.textContent).toContain('1:00 PM\u00a0· Ada Park');
  });

  it('a slide along the filter reaches the switch on two rows (large text) as on one: it picks by row (ui/Segmented)', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    const seen = vi.fn();
    const group = screen.getByRole('radiogroup');
    group.addEventListener('pointermove', seen);
    const radios = screen.getAllByRole('radio');
    fireEvent.pointerMove(radios[0]!);
    expect(seen).toHaveBeenCalledTimes(1);
    Object.defineProperty(radios[radios.length - 1]!, 'offsetTop', { value: 40 });
    fireEvent.pointerMove(radios[0]!);
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it('a row about a player who left the team stays, and links nowhere', () => {
    const items = [item({ insightId: 'a' }), item({ type: 'focus_area_created', playerId: 'left', playerName: 'Lee Gone', title: 'Wedges', insightId: undefined, focusAreaId: 'f' })];
    render(<WhatsNew data={toWhatsNew(items, { nowMs: NOW, team: new Set(['p1']) })} />);
    expect(feed().getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText('Wedges')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'All 2' })).toBeTruthy();
  });

  it('every row is named with its player and kind, also where the eye is spared the repeat; one update is one update', () => {
    render(<WhatsNew data={toWhatsNew([item({ insightId: 'a', title: 'First' }), item({ insightId: 'b', title: 'Second' })], { nowMs: NOW })} />);
    for (const link of feed().getAllByRole('link')) expect(link.textContent).toContain('Ada Park\u00a0· New insight');
    cleanup();
    render(<WhatsNew data={toWhatsNew([item({ insightId: 'a' })], { nowMs: NOW })} />);
    expect(screen.getByRole('list', { name: 'Today, 1 update' })).toBeTruthy();
  });

  it('CH-13285 names that didn’t load are said as names, not as a missing kind', () => {
    render(<WhatsNew data={toWhatsNew([item({ insightId: 'a', playerName: 'A player' })], { nowMs: NOW, failed: ['names'] })} />);
    expect(screen.getByText('Player names couldn’t be read just now, so these updates say “A player”. Try again.')).toBeTruthy();
  });

  // Owner-approved, 18 Nov 2026: a kind that loaded with nothing this week is not offered ("Patterns 0" filtered to an
  // empty list); the filter offers the kinds that have something.
  it('CH-13331 narrows to one kind, and offers no kind with nothing in it', async () => {
    const user = userEvent.setup();
    render(<WhatsNew data={toWhatsNew([item({ insightId: 'a' })], { nowMs: NOW })} />);
    expect(screen.queryByRole('radio', { name: /Patterns/ })).toBeNull();
    expect(screen.queryByRole('radio', { name: /Focus areas/ })).toBeNull();
    await user.click(screen.getByRole('radio', { name: /Insights 1/ }));
    expect(feed().getByText('Putting')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: /All 1/ }));
    expect(feed().getByText('Putting')).toBeTruthy();
  });

  it('CH-13330 says the week is quiet instead of drawing an empty list', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW_EMPTY} />);
    expect(screen.getByText('Nothing new this week')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('CH-13231 never passes a failed read off as a quiet week', () => {
    render(<WhatsNew data={WHATS_NEW_FAILED} />);
    expect(screen.getByText('What’s new didn’t load')).toBeTruthy();
    expect(screen.queryByText('Nothing new this week')).toBeNull();
  });

  it('CH-13285 draws what loaded and names the kind that didn’t, never a 0 count or an empty week (GAP-S-02)', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW_PARTIAL} />);
    expect(screen.getByText('Some updates didn’t load')).toBeTruthy();
    expect(screen.getByText(/^Patterns couldn’t be read just now/)).toBeTruthy();
    // The eye gets a dash, VoiceOver the words.
    expect(screen.getByRole('radio', { name: 'Patterns didn’t load' }).textContent).toContain('—');
    expect(feed().getByText('Short putts inside six feet')).toBeTruthy();
    expect(screen.queryByText('Nothing new this week')).toBeNull();
  });

  it('CH-13285 with nothing loaded in the kinds that answered still never says the week was quiet', () => {
    render(<WhatsNew data={toWhatsNew([], { nowMs: NOW, failed: ['insights', 'patterns'] })} />);
    expect(screen.getByText(/^Insights and patterns couldn’t be read just now/)).toBeTruthy();
    expect(screen.queryByText('Nothing new this week')).toBeNull();
  });

  it('CH-13385 a coach with no team gets the shared NoTeam state, not an empty week (GAP-S-36)', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW_NO_TEAM} />);
    expect(document.querySelector('[data-ch-code="CH-13385"]')).toBeTruthy();
    expect(screen.getByText('You aren’t on a team yet')).toBeTruthy();
    expect(screen.queryByText('Nothing new this week')).toBeNull();
  });

  it('CH-13332 says older updates may be missing when a category hit its ceiling', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW_TRUNCATED} />);
    expect(screen.getByText(/Older updates from earlier in the week may be missing/)).toBeTruthy();
  });

  it('CH-13230 keeps the week the coach was reading when a refresh fails, and says it may be out of date', () => {
    const { rerender } = render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    rerender(<WhatsNew data={WHATS_NEW_FAILED} />);
    expect(screen.getByText('This week may be out of date')).toBeTruthy();
    expect(feed().getByText('Short putts inside six feet')).toBeTruthy();
  });

  it('CH-13431 says “Updating…” beside the heading while the page reads again, and marks the page busy', () => {
    refreshState.refreshing = true;
    const { container } = render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    expect(screen.getByRole('status').textContent).toBe('Updating…');
    expect(container.querySelector('main')!.getAttribute('aria-busy')).toBe('true');
  });

  it('CH-13232 a feed that crashes while drawing is contained: the heading stays and the notice has Try again', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(<WhatsNew data={{ ...PREVIEW_WHATS_NEW, days: [{ key: '2026-10-14', label: 'Today', items: null as never }] }} />);
    expect(container.querySelector('[data-ch-code="CH-13232"]')).toBeTruthy();
    expect(screen.getByText(/couldn’t be shown/)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'What’s new' })).toBeTruthy();
    quiet.mockRestore();
  });

  it('the filter’s counts are the rows each kind shows', async () => {
    const user = userEvent.setup();
    render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    for (const radio of screen.getAllByRole('radio')) {
      await user.click(radio);
      expect(feed().getAllByRole('listitem')).toHaveLength(Number(radio.textContent!.match(/\d+/)![0]));
    }
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });

  it('CH-13385 CH-13231 says no count of updates when there is none to say', () => {
    const { container, unmount } = render(<WhatsNew data={WHATS_NEW_FAILED} />);
    expect(container.textContent).toContain('Past 7 days');
    expect(container.textContent).not.toMatch(/0 updates/);
    unmount();
  });

  it('CH-13330 CH-13385 promises only what can arrive: nothing in Clubhouse validates a pattern', () => {
    for (const data of [PREVIEW_WHATS_NEW_EMPTY, PREVIEW_WHATS_NEW_NO_TEAM]) {
      const { container, unmount } = render(<WhatsNew data={data} />);
      expect(container.textContent).toMatch(/insights and focus areas/i);
      expect(container.textContent).not.toMatch(/pattern/i);
      unmount();
    }
  });

  it('the list settles in on a picked filter (ui/Swap), and never on a refresh', async () => {
    const shown = () => container.querySelector('.ch-swap:not(.ch-wn-notes) .ch-swap__body:not([aria-hidden])')?.parentElement;
    const { container, rerender } = render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    const first = shown();
    expect(first).toBeTruthy();
    rerender(<WhatsNew data={PREVIEW_WHATS_NEW_PARTIAL} />);
    expect(shown()).toBe(first);
    await userEvent.click(screen.getByRole('radio', { name: /^Insights/ }));
    expect(shown()).not.toBe(first);
  });

  it('CH-13285 a notice that leaves after Try again settles out, so the list below glides up instead of jumping (ui/Swap)', () => {
    const { container, rerender } = render(<WhatsNew data={PREVIEW_WHATS_NEW_PARTIAL} />);
    const frame = container.querySelector('.ch-wn-notes');
    expect(within(frame as HTMLElement).getByText('Some updates didn’t load')).toBeTruthy();
    rerender(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    expect(container.querySelector('.ch-wn-notes')).toBe(frame);
    expect(frame!.querySelector('.ch-swap__body:not([aria-hidden])')!.childElementCount).toBe(0);
  });

  it('CH-13430 loads as a skeleton in the page’s shape, busy and named', () => {
    const { container } = render(<WhatsNewSkeleton />);
    const main = container.querySelector('main')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.getAttribute('aria-label')).toBe('Loading what’s new');
    expect(main.getAttribute('data-ch-code')).toBe('CH-13430');
  });
});
