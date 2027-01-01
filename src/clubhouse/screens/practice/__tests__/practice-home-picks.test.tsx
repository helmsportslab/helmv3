import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ChPlayerPracticeHome, ChPracticeHome, ChPracticeUpNext } from '../../../data/practice-home-shape';
import { PP_PLAN_PART } from '../../../preview/fixtures-practice-plan';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard/practice', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => true, CH_PHONE_QUERY: '(max-width: 820px)' }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: vi.fn(), copyPlanBody: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: vi.fn() }));

import { PlayerPracticeHome } from '../PlayerPracticeHome';
import { PlanRows, PracticeHome } from '../PracticeHome';
import { upNextKeys } from '../up-next';

const MIN = 60_000;
const up = (over: Partial<ChPracticeUpNext>): ChPracticeUpNext => ({ title: 'Thursday practice', when: 'Thu', rows: [{ time: '2:00', title: 'Warm-up', place: 'Range', min: 30 }], planHref: null, editHref: null, eventId: null, ...over });
const home = (u: ChPracticeUpNext): ChPracticeHome => ({ teamName: 'Demo', week: [], weekLine: null, upNext: u, drafts: [], published: [], past: [], open: [], copies: [], roster: [], firstRun: false, zone: 'UTC' });
const keys = () => [...document.querySelectorAll('.ch-prc-next__a > *')].map((b) => `${b.textContent}${b.className.includes('primary') ? ' (filled)' : ''}`);

describe('PRAC-7: the lead key is the step the plan is waiting for', () => {
  it('maps the state the way the plan page does', () => {
    expect(upNextKeys(up({ eventId: 'e1' }))).toEqual({ lead: 'build', open: false, edit: false });
    expect(upNextKeys(up({ state: 'Draft', editHref: '/p/1/edit' }))).toEqual({ lead: 'review', open: false, edit: true });
    expect(upNextKeys(up({ state: 'Edits not published', planHref: '/p/1', editHref: '/p/1/edit' }))).toEqual({ lead: 'publishEdits', open: true, edit: false });
    expect(upNextKeys(up({ state: 'Published', planHref: '/p/1', editHref: '/p/1/edit' }))).toEqual({ lead: 'open', open: false, edit: true });
    expect(upNextKeys(up({ state: 'Published', planHref: '/p/1', editHref: '/p/1/edit' }), 'live')).toEqual({ lead: 'run', open: false, edit: true });
  });
  it('a draft leads with Review and publish, to the builder’s Review: Home never publishes', () => {
    render(<PracticeHome data={home(up({ state: 'Draft', editHref: '/golf/dashboard/practice/p1/edit' }))} />);
    expect(keys()).toEqual(['Review and publish (filled)', 'Keep building']);
    expect(screen.getByRole('link', { name: 'Review and publish' }).getAttribute('href')).toBe('/golf/dashboard/practice/p1/edit?step=review');
  });
  it('a draft with nothing in it leads with Add blocks, one the builder has a problem with leads with Finish the plan (PRAC-C33)', () => {
    const draft = { state: 'Draft' as const, editHref: '/p/1/edit' };
    expect(upNextKeys(up({ ...draft, blocks: 0, errors: 1 })).lead).toBe('blocks');
    expect(upNextKeys(up({ ...draft, blocks: 3, errors: 2 })).lead).toBe('finish');
    expect(upNextKeys(up({ ...draft, blocks: 3, errors: 0 })).lead).toBe('review');
    const { unmount } = render(<PracticeHome data={home(up({ ...draft, blocks: 0, errors: 1, rows: [] }))} />);
    expect(keys()).toEqual(['Add blocks (filled)']);
    expect(screen.getByRole('link', { name: 'Add blocks' }).getAttribute('href')).toBe('/p/1/edit');
    unmount();
    render(<PracticeHome data={home(up({ ...draft, blocks: 3, errors: 2 }))} />);
    expect(keys()).toEqual(['Finish the plan (filled)']);
  });
  it('time left open after the last block is said once, with the way to fill it (PRAC-C34)', () => {
    const { unmount } = render(<PracticeHome data={home(up({ state: 'Draft', editHref: '/p/1/edit', blocks: 3, errors: 0, openMin: 80 }))} />);
    expect(screen.getByRole('link', { name: /1 h 20 still open\. Add a block/ }).getAttribute('href')).toBe('/p/1/edit');
    unmount();
    render(<PracticeHome data={home(up({ state: 'Draft', editHref: '/p/1/edit', blocks: 3, errors: 0 }))} />);
    expect(screen.queryByText(/still open/)).toBeNull();
  });
  it('unpublished edits lead with Publish edits, and Open plan steps down', () => {
    render(<PracticeHome data={home(up({ state: 'Edits not published', planHref: '/golf/dashboard/practice/p1', editHref: '/golf/dashboard/practice/p1/edit' }))} />);
    expect(keys()).toEqual(['Publish edits (filled)', 'Open plan']);
  });
  it('unpublished edits: the state in the warning tone, what players have, and the edits’ length', () => {
    render(<PracticeHome data={home(up({ state: 'Edits not published', planHref: '/p/1', editHref: '/p/1/edit', minutes: 60, draftMinutes: 90 }))} />);
    const chip = screen.getByText('Edits not published');
    expect(chip.className).toContain('ch-badge--warning');
    expect(screen.getByText('Players have 1 h.')).toBeTruthy();
    expect(screen.getByText('Your edits: 1 h 30.')).toBeTruthy();
    expect(screen.queryByText('Updated')).toBeNull();
  });
  it('when the live version did not read, the card says that and not "no blocks"', () => {
    render(<PracticeHome data={home(up({ state: 'Edits not published', planHref: '/p/1', editHref: '/p/1/edit', rows: [], liveUnread: true, draftMinutes: 90 }))} />);
    expect(screen.getByText('The plan players have didn’t load. Open the plan to see it.')).toBeTruthy();
    expect(screen.queryByText('This plan has no blocks yet.')).toBeNull();
  });
  it('a published plan with nothing pending keeps Open plan, and no plan gives Build plan', () => {
    const { unmount } = render(<PracticeHome data={home(up({ state: 'Published', planHref: '/p/1', editHref: '/p/1/edit' }))} />);
    expect(keys()).toEqual(['Open plan (filled)', 'Edit']);
    unmount();
    render(<PracticeHome data={home(up({ eventId: 'e1', rows: [] }))} />);
    expect(keys()).toEqual(['Build plan (filled)']);
  });
});

describe('PRAC-1: on the day, Up next is On now', () => {
  const body = PP_PLAN_PART.draft.body;
  const published = (start: number) => up({ state: 'Published', planHref: '/golf/dashboard/practice/p1', editHref: '/golf/dashboard/practice/p1/edit', run: { body, start: new Date(start).toISOString(), zone: 'UTC', serverNow: Date.now() } });
  it('during practice: the block, the minutes left, each group’s stop, and one key, Open Run, to Run on the plan page', () => {
    render(<PracticeHome data={home(published(Date.now() - 35 * MIN))} />);
    const card = document.querySelector('[data-ch="practice-on-now"]')!;
    expect(card.getAttribute('data-phase')).toBe('live');
    expect(card.querySelector('.ch-prc-run__big')?.textContent).toBe('Putting rotation');
    expect(screen.getByText(/^Rotate in \d+ min$/)).toBeTruthy();
    expect(card.querySelectorAll('.ch-prc-onnow__groups li').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Open Run' }).getAttribute('href')).toBe('/golf/dashboard/practice/p1#run');
    expect(card.querySelectorAll('.ch-prc-next__a > *')).toHaveLength(1);
  });
  it('before the start it counts down', () => {
    render(<PracticeHome data={home(published(Date.now() + 25 * MIN))} />);
    expect(document.querySelector('[data-ch="on-now-before"] .ch-prc-run__big')?.textContent).toMatch(/^Starts in 2[45] min$/);
  });
  it('after the plan ends it is Up next again, and without the live version it never was anything else', () => {
    const { unmount } = render(<PracticeHome data={home(published(Date.now() - 200 * MIN))} />);
    expect(document.querySelector('[data-ch="practice-on-now"]')).toBeNull();
    expect(keys()).toEqual(['Open plan (filled)', 'Edit']);
    unmount();
    render(<PracticeHome data={home(up({ state: 'Published', planHref: '/p/1', editHref: '/p/1/edit' }))} />);
    expect(document.querySelector('[data-ch="practice-on-now"]')).toBeNull();
  });
});

describe('PRAC-6: a player’s card is about this minute', () => {
  const at = Date.parse('2026-12-03T19:00:00Z');
  const stop = (i: number, place: string, drill?: string) => ({ time: `2:${i}0`, place, line: '', startsAt: at + i * 20 * MIN, endsAt: at + (i + 1) * 20 * MIN, ...(drill ? { drill: { name: drill, goal: null } } : {}) });
  const data = (): ChPlayerPracticeHome => ({
    next: { planHref: '/p', planId: 'p1', zone: 'UTC', title: 'Thursday', when: '2:00 to 3:20', context: 'Thursday', stops: [stop(0, 'Range', 'Lag ladder'), stop(1, 'Green'), stop(2, 'Bunker')] },
    week: [],
    upcoming: [],
    past: [],
  });
  it('leads with the stop on now: until when, the minutes left, the drill large, and the next stop under it', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(at + 11 * MIN);
    render(<PlayerPracticeHome data={data()} />);
    const now = document.querySelector('[data-ch="player-now"]')!;
    expect(now.querySelector('.ch-prc-plynow__k')?.textContent).toBe('Nowuntil 7:20 · 9 min');
    expect(now.querySelector('.ch-prc-plynow__big')?.textContent).toBe('Lag ladder');
    expect(now.querySelector('.ch-prc-plynow__l')?.textContent).toBe('Range');
    expect(document.querySelector('[aria-label="Your stops"] .stop .pl')?.textContent).toBe('Green');
    vi.useRealTimers();
  });
  it('ticks the moment the page is back in view, not a minute later', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(at + 11 * MIN);
    render(<PlayerPracticeHome data={data()} />);
    act(() => {
      vi.setSystemTime(at + 25 * MIN);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(document.querySelector('[data-ch="player-now"] .ch-prc-plynow__big')?.textContent).toBe('Green');
    vi.useRealTimers();
  });
  it('outside practice the card is the schedule it always was, and the own work sits on it', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(at - 60 * MIN);
    render(<PlayerPracticeHome data={data()} ownWork={<section data-ch="own-work-check">Your own work</section>} />);
    expect(document.querySelector('[data-ch="player-now"]')).toBeNull();
    expect(document.querySelectorAll('[aria-label="Your stops"] .stop')).toHaveLength(3);
    expect(document.querySelector('[data-ch="own-work-check"]')).toBeTruthy();
    vi.useRealTimers();
  });
});

describe('PRAC-8: a coach row says who has seen it and who did their part', () => {
  const row = { id: 'p1', day: 'Sat', title: 'Qualifier prep', time: '8:00 AM', line: '', state: 'Published' as const, href: '/p/1', follow: { seen: { n: 6, of: 9 }, ownWork: { done: 2, of: 9 } } };
  it('one quiet line under the row, what still needs someone in champagne', () => {
    render(<PlanRows rows={[row]} label="Published" />);
    const line = document.querySelector('[data-ch="row-follow"]')!;
    expect(line.textContent).toBe('Seen by 6 of 9 · Own work 2 of 9 done');
    expect([...line.querySelectorAll('.is-attention')].map((e) => e.textContent)).toEqual(['Seen by 6 of 9', 'Own work 2 of 9 done']);
  });
  it('a player’s rows never carry it (R20)', () => {
    render(<PlanRows rows={[row]} label="Coming up" player />);
    expect(document.querySelector('[data-ch="row-follow"]')).toBeNull();
  });
});

/** The page keeps a time together with no-break spaces (`wholeFacts`). */
const plain = (el: HTMLElement) => el.textContent!.replace(/\s+/g, ' ');

describe('PRAC-C3: a player sees a practice that has no plan yet', () => {
  const waiting = { id: 'e1', title: 'Practice', day: 'Tuesday', date: 'Tue, Nov 17', time: '8:00 to 10:00 PM', place: 'Lakeside' };
  it('leads with its time and place, and says how they will hear', () => {
    render(<PlayerPracticeHome data={{ next: null, waiting, week: [], upcoming: [], past: [] }} />);
    const card = plain(screen.getByRole('region', { name: 'Next practice' }));
    expect(card).toContain('Practice');
    expect(card).toContain('8:00 to 10:00 PM');
    expect(card).toContain('Lakeside');
    expect(card).toContain('No plan yet. You’ll get an alert when your coach posts it.');
    expect(screen.queryByText('No practices coming up')).toBeNull();
    expect(screen.queryByRole('link', { name: /Open plan/ })).toBeNull();
  });
  it('a later plan under it says its own day, so it isn’t read as tonight’s', () => {
    render(<PlayerPracticeHome data={{ next: { planHref: '/p/2', planId: 'p2', title: 'Wedges', when: '2:00 to 4:00 PM', context: 'Thursday', group: null, stops: [] }, waiting, week: [], upcoming: [], past: [] }} />);
    const card = plain(screen.getByRole('region', { name: 'Next plan' }));
    expect(card).toContain('Thursday');
    expect(card).toContain('2:00 to 4:00 PM');
  });
  it('a row with no plan is not a link; a row with one is', () => {
    const row = { id: 'e2', day: 'Thu, Nov 19', title: 'Thursday practice', time: '2:00 to 4:00 PM', place: 'Lakeside', line: 'No plan yet', state: 'No plan' as const, href: null };
    render(<PlayerPracticeHome data={{ next: null, waiting, week: [], upcoming: [row, { ...row, id: 'p3', title: 'Lag day', line: '2:00 Warm-up', state: 'Published', href: '/p/3' }], past: [] }} />);
    expect(screen.getByText('No plan yet').closest('a')).toBeNull();
    expect(screen.getByText('Lag day').closest('a')?.getAttribute('href')).toBe('/p/3');
  });
});

describe('called-off practices (PRAC-C10)', () => {
  it('lists their plans under their own heading, said as cancelled', () => {
    const off = { id: 'p7', day: 'Thu, Nov 19', title: 'Lag and wedges', time: '3:00 to 5:00 PM', line: '', state: 'Cancelled' as const, href: '/golf/dashboard/practice/plan/p7' };
    render(<PracticeHome data={{ ...home(up({})), calledOff: [off] }} />);
    expect(screen.getByRole('heading', { name: 'Cancelled' })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Cancelled' })).getByRole('link', { name: /Lag and wedges/ }).getAttribute('href')).toBe(off.href);
  });
});
