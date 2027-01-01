// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WhatsNewItem } from '@/app/golf/actions/whats-new';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/whats-new' }));
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const phoneState = vi.hoisted(() => ({ phone: false }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => phoneState.phone }));
vi.mock('../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), refreshing: false }) }));
vi.mock('../lib/session-state', async () => {
  const { useState } = await import('react');
  return { useChSessionState: <T,>(_k: string, initial: T) => useState<T>(initial) };
});

import { areasOf, openFocus, playersOf, startHere, toWhatsNew, type ChWhatsNew, type ChWhatsNewFocusRow } from '../data/whats-new-shape';
import { PREVIEW_WHATS_NEW, PREVIEW_WHATS_NEW_PARTIAL, PREVIEW_WHATS_NEW_TRUNCATED } from '../preview/fixtures-whats-new';
import { WhatsNew } from '../screens/whats-new/WhatsNew';

const scrolled = vi.fn();
beforeEach(() => {
  scrolled.mockReset();
  Element.prototype.scrollIntoView = scrolled;
});
afterEach(() => {
  cleanup();
  phoneState.phone = false;
});

const NOW = Date.UTC(2026, 9, 14, 20, 0);
const ZONE = 'America/New_York';
const item = (over: Partial<WhatsNewItem>): WhatsNewItem => ({ type: 'insight_detected', occurredAt: '2026-10-14T17:00:00Z', playerId: 'p1', playerName: 'Ada Park', title: 'Putting', insightId: 'i1', open: true, ...over });
const worth = (n: number, method: 'sg_baseline' | 'rough_estimate' = 'sg_baseline') => ({ strokes_impact: n, strokes_impact_method: method });
const week = (items: WhatsNewItem[], over: Partial<ChWhatsNew> = {}): ChWhatsNew => ({ ...toWhatsNew(items, { nowMs: NOW, zone: ZONE }), side: { roster: 9, focus: { open: [], madeFrom: [], declined: [] } }, ...over });
const tile = (name: string) => within(screen.getByRole('heading', { level: 2, name }).closest('section')!);
const feed = () => within(document.querySelector<HTMLElement>('.ch-wn-main')!);

describe('startHere', () => {
  const ids = (d: ChWhatsNew) => startHere(d).map((i) => i.insightId);
  it('leads with the open insight worth the most, one for each player', () => {
    expect(ids(week([item({ insightId: 'a', impact: worth(0.4) }), item({ insightId: 'b', impact: worth(-1.7) }), item({ insightId: 'c', playerId: 'p2', impact: worth(0.9) })]))).toEqual(['b', 'c']);
  });
  it('goes by priority, then the newest, where nothing has a real estimate; a rough one is no estimate', () => {
    const d = week([item({ insightId: 'new' }), item({ insightId: 'rough', playerId: 'p2', impact: worth(3, 'rough_estimate'), occurredAt: '2026-10-13T17:00:00Z' }), item({ insightId: 'high', playerId: 'p3', priority: 'high', occurredAt: '2026-10-10T17:00:00Z' })]);
    expect(ids(d)).toEqual(['high', 'new', 'rough']);
    expect(startHere(d).every((i) => i.worth === undefined)).toBe(true);
  });
  it('leaves out what has had its answer: resolved, acknowledged or a strength (never open), a focus area made or declined, or a player who left', () => {
    const items = [item({ insightId: 'a', type: 'insight_resolved' }), item({ insightId: 'n', playerId: 'p3', open: undefined }), item({ insightId: 'd', playerId: 'p4' }), item({ insightId: 'b', playerId: 'p2' }), item({ insightId: 'c', playerId: 'left' })];
    const d = { ...toWhatsNew(items, { nowMs: NOW, zone: ZONE, team: new Set(['p1', 'p2', 'p3', 'p4']) }), side: { roster: 2, focus: { open: [], madeFrom: ['b'], declined: ['d'] } } };
    expect(ids(d)).toEqual([]);
  });
});

describe('the week’s shape', () => {
  it('counts an insight once, at its newest event, and the list a part shows agrees', async () => {
    const d = week([item({ insightId: 'a', category: 'tee', type: 'insight_matured' }), item({ insightId: 'a', category: 'tee', occurredAt: '2026-10-12T17:00:00Z' }), item({ insightId: 'b', category: 'tee', open: undefined })]);
    expect(areasOf(d.days)).toMatchObject([{ area: 'tee', count: 1 }]);
    render(<WhatsNew data={d} />);
    await userEvent.click(tile('By part of the game').getByRole('button', { name: /^Off the tee/ }));
    expect(feed().getAllByRole('listitem')).toHaveLength(1);
  });
  it('counts no insight about a player who left the team', () => {
    const d = toWhatsNew([item({ category: 'tee', playerId: 'left' })], { nowMs: NOW, zone: ZONE, team: new Set(['p1']) });
    expect([areasOf(d.days), playersOf(d.days)]).toEqual([[], []]);
  });
  it('has a bar for every day, an empty one too, and an eighth when the window reaches into it', () => {
    const d = week([item({}), item({ insightId: 'b', occurredAt: '2026-10-09T15:00:00Z' })]);
    expect(d.week.map((b) => [b.short, b.count, b.today])).toEqual([['Thu', 0, false], ['Fri', 1, false], ['Sat', 0, false], ['Sun', 0, false], ['Mon', 0, false], ['Tue', 0, false], ['Wed', 1, true]]);
    expect(week([item({ occurredAt: '2026-10-07T22:00:00Z' })]).week.map((b) => b.count)).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
  });
  it('counts open insights by part of the game, never a resolved one, and players by their updates', () => {
    const d = week([item({ insightId: 'a', category: 'putting' }), item({ insightId: 'b', category: 'putting', type: 'insight_resolved' }), item({ insightId: 'c', category: 'tee', playerId: 'p2', playerName: 'Bo' }), item({ insightId: 'd', category: 'tee' }), item({ insightId: 'e', category: 'pressure' })]);
    expect(areasOf(d.days)).toEqual([{ area: 'tee', count: 2, players: ['Bo', 'Ada Park'] }, { area: 'putting', count: 1, players: ['Ada Park'] }]);
    expect(playersOf(d.days).map((p) => [p.name, p.count])).toEqual([['Ada Park', 4], ['Bo', 1]]);
  });
});

describe('openFocus', () => {
  const f = (over: Partial<ChWhatsNewFocusRow>): ChWhatsNewFocusRow => ({ id: 'a', player_id: 'p1', title: 'Lag putts', status: 'active', created_at: '2026-10-03T15:00:00Z', started_at: '2026-10-03T15:00:00Z', target_date: null, from_insight_id: null, ...over });
  const names = new Map([['p1', 'Ada Park']]);
  const shape = (...rows: ChWhatsNewFocusRow[]) => openFocus(rows, names, { nowMs: NOW, zone: ZONE });
  it('puts a check that is due first, then the longest running, then those with no answer yet', () => {
    const rows = shape(f({ id: 'waiting', status: 'proposed', started_at: null, created_at: '2026-09-01T15:00:00Z' }), f({ id: 'short', started_at: '2026-10-12T15:00:00Z' }), f({ id: 'long' }), f({ id: 'due', started_at: '2026-10-10T15:00:00Z', target_date: '2026-10-13' }));
    expect(rows.map((r) => r.id)).toEqual(['due', 'long', 'short', 'waiting']);
    expect(rows.map((r) => [r.since, r.check, r.due])).toEqual([['Day 5', 'Check was due Oct 13', true], ['Day 12', null, false], ['Day 3', null, false], ['No answer since Sep 1', null, false]]);
  });
  it('says how much of the time to its check has run, and today’s check is not late', () => {
    expect(shape(f({ target_date: '2026-10-25' }))[0]).toMatchObject({ check: 'Check by Oct 25', ran: 0.5 });
    expect(shape(f({ target_date: '2026-10-14' }))[0]).toMatchObject({ check: 'Check today', due: false, ran: 1 });
    expect(shape(f({}))[0]!.ran).toBeNull();
  });
  it('leaves out a player who isn’t on the team', () => {
    expect(shape(f({ player_id: 'left' }))).toEqual([]);
  });
});

describe('the cards', () => {
  it('Start here opens the read of the insight worth the most, with its figure', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW} reads={Promise.resolve({})} />);
    const card = screen.getByRole('link', { name: /^Start here/ });
    expect(card.textContent).toMatch(/To gain\s*1\.7\s*strokes a round/);
    expect(card.textContent).toContain('Priya Nair No focus area from this yet');
    expect(card.getAttribute('href')).toBe('/golf/dashboard/coachhelm?view=player&player=priya&at=reads');
  });
  it('with nothing left to start, the week takes the row and says why', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW_TRUNCATED} />);
    expect(screen.queryByText('Start here')).toBeNull();
    expect(screen.getByText('Every open insight this week has had a focus area from you.')).toBeTruthy();
  });
  it('marks the insight a focus area already came from, so the list agrees with the card', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW_TRUNCATED} />);
    expect(feed().getByRole('link', { name: /Approach shots from 150/ }).textContent).toContain('Has a focus area');
  });
  it('a day’s bar takes the coach to that day, out of a filter that hid it', async () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    await userEvent.click(screen.getByRole('radio', { name: /^Patterns/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Fri, Oct 9, 1 update/ }));
    expect(screen.getByRole('radio', { name: /^All/ }).getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement?.getAttribute('data-wn-day')).toBe('2026-10-09');
    expect(scrolled).toHaveBeenCalled();
  });
  it('a part of the game shows only its open insights, and lets go again', async () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    const putting = tile('By part of the game').getByRole('button', { name: /^Putting/ });
    await userEvent.click(putting);
    expect(putting.getAttribute('aria-pressed')).toBe('true');
    expect(feed().getAllByRole('listitem').map((r) => r.querySelector('.ch-lgr__title')!.textContent)).toEqual(['Pace on long lag putts']);
    await userEvent.click(feed().getByRole('button', { name: /Showing putting only/ }));
    expect(feed().getAllByRole('listitem')).toHaveLength(7);
    expect(document.activeElement?.getAttribute('role')).toBe('radio');
  });
  it('In progress opens the player’s focus areas, and Players their file', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW} />);
    expect(tile('In progress').getAllByRole('link')[0]!.getAttribute('href')).toBe('/golf/dashboard/stats?player=maya&tab=dev');
    expect(tile('In progress').getByText('Day 25. Check was due Oct 11')).toBeTruthy();
    expect(tile('Players').getByRole('link', { name: /Sam Whitfield/ }).getAttribute('href')).toBe('/golf/dashboard/coachhelm?view=player&player=sam');
    expect(tile('Players').getByText('4 players had nothing new.')).toBeTruthy();
  });
  it('a card shows its first four and holds two or more behind a button, never a single one', async () => {
    const people = (n: number) => week(Array.from({ length: n }, (_, i) => item({ insightId: `i${i}`, playerId: `p${i}`, playerName: `Player ${i}` })));
    const { unmount } = render(<WhatsNew data={people(5)} />);
    expect(tile('Players').getAllByRole('link')).toHaveLength(5);
    unmount();
    render(<WhatsNew data={people(6)} />);
    expect(tile('Players').getAllByRole('link')).toHaveLength(4);
    await userEvent.click(tile('Players').getByRole('button', { name: 'Show all 6' }));
    expect(tile('Players').getAllByRole('link')).toHaveLength(6);
  });
  it('CH-13234 focus areas that didn’t load say so, and nobody is called quiet while part of the week is missing', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW_PARTIAL} />);
    expect(screen.getByText('Focus areas didn’t load')).toBeTruthy();
    expect(screen.queryByText(/had nothing new/)).toBeNull();
    expect(screen.getByRole('link', { name: /^Start here/ }).textContent).not.toContain('No focus area from this yet');
  });
  it('CH-13330 a quiet week still shows what is running', () => {
    render(<WhatsNew data={week([], { side: PREVIEW_WHATS_NEW.side })} />);
    expect(screen.getByText('Nothing new this week')).toBeTruthy();
    expect(tile('In progress').getAllByRole('link')).toHaveLength(4);
  });
  it('CH-13334 no focus areas running is said, with how to start one', () => {
    render(<WhatsNew data={PREVIEW_WHATS_NEW_TRUNCATED} />);
    expect(screen.getByText('No focus areas running')).toBeTruthy();
  });
  it('the phone draws the newest six and holds the rest until asked', async () => {
    phoneState.phone = true;
    render(<WhatsNew data={week(Array.from({ length: 9 }, (_, i) => item({ insightId: `i${i}`, title: `Insight ${i}` })))} />);
    expect(feed().getAllByRole('listitem')).toHaveLength(6);
    await userEvent.click(feed().getByRole('button', { name: 'Show 3 more' }));
    expect(feed().getAllByRole('listitem')).toHaveLength(9);
    expect(document.activeElement?.textContent).toContain('Insight 6');
  });
});
