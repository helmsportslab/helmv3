import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { expectLabelInName } from './label-in-name';
import { roundSummary } from './round-row';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seenFirstViews } from './first-views-seen';

/** Rounds (P011) library: every numbered state in docs/clubhouse/catalog/rounds.md, found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
const popMark = vi.hoisted(() => ({ back: false }));
vi.mock('../lib/pop-mark', async (orig) => ({ ...(await orig<typeof import('../lib/pop-mark')>()), chReturning: () => popMark.back }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/rounds' }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('@/app/golf/actions/round-partial', () => ({ deleteInProgressRound: vi.fn() }));
vi.mock('@/lib/utils/emergency-save', () => ({ clearEmergencySave: vi.fn(), markRoundDiscarded: vi.fn() }));
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(session.current) }));
const teamOf = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: () => (teamOf.current instanceof Error ? Promise.reject(teamOf.current) : Promise.resolve(teamOf.current)) }));

import { deleteInProgressRound } from '@/app/golf/actions/round-partial';
import { clearEmergencySave, markRoundDiscarded } from '@/lib/utils/emergency-save';
import { loadRoundsLibrary } from '../data/rounds';
import { seasonFrom, teeColorFor, teeLabel, toLibraryRound, type ChRoundsLibrary } from '../data/rounds-shape';
import { ClubhouseRoundsRoute } from '../routes/rounds';
import { groupRounds, RoundsLibrary } from '../screens/rounds/RoundsLibrary';
import { ParChart } from '../screens/rounds/parts';
import { carriedFor } from '../lib/carry';
import { carriedWords } from '../screens/rounds/CarriedRoundHero';
import { noteOpenedFromLibrary } from '../screens/rounds/return-state';
import { RoundsSkeleton } from '../screens/rounds/RoundsSkeleton';
import { LIVE_ROUNDS_WRITES, type ChRoundsWrites } from '../screens/rounds/writes';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';
import {
  PREVIEW_ROUNDS,
  PREVIEW_ROUNDS_EMPTY,
  PREVIEW_ROUNDS_FAILED,
  PREVIEW_ROUNDS_IDLE,
  PREVIEW_ROUNDS_MANY,
  PREVIEW_ROUNDS_NO_SEASON,
  PREVIEW_ROUNDS_UNFINISHED_FAILED,
  PREVIEW_UNFINISHED,
  previewRow,
} from '../preview/fixtures-rounds';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}
function show(data: ChRoundsLibrary, w: ChRoundsWrites = { discard: vi.fn(() => Promise.resolve({ success: true })) }) {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <RoundsLibrary data={data} playerId="p1" writes={w} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return w;
}

/** The round in progress is on the page, with its way back in. */
const openRound = () => document.querySelector('.ch-rd-unf__c')?.textContent ?? null;
/** Discard is in the round's More menu (approved design A, 31 Dec 2026), and asks first. */
async function askDiscard(user: ReturnType<typeof userEvent.setup>, course = 'Finley GC') {
  await user.click(screen.getByRole('button', { name: `More for the round at ${course}` }));
  await user.click(await screen.findByRole('menuitem', { name: 'Discard round' }));
}

beforeEach(() => {
  hapticSpy.mockClear();
  router.refresh.mockClear();
  logServer.mockClear();
});
afterEach(() => {
  tables.current = {};
});


// Tests here read the drawn hero figures: the session has already seen their screens.
seenFirstViews();
describe('112401 Rounds library, on screen', () => {
  it('110101 shows the round in progress: course, tees, type, holes, and the score through the holes played', () => {
    show(PREVIEW_ROUNDS);
    expect(screen.getByRole('heading', { level: 1, name: 'Rounds' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Finley GC' })).toBeTruthy();
    // The panel draws the score so far; the tees, the kind and the length are read out (approved design A, 31 Dec 2026).
    expect(document.querySelector('.ch-rd-unf__m')!.textContent).toBe('Through 3, one over');
    expect(document.querySelector('.ch-rd-unf .ch-sr-only')!.textContent).toBe('Blue tees, Practice, 18 holes, started today');
    // Eight 18-hole rounds since 1 August, four of them practice, and one nine: the season counts the other four, as Stats does.
    expect(document.querySelector('.ch-rf__sub')!.textContent).toBe('Since August 1');
    expect(document.querySelector('.ch-rf__note')!.textContent).toBe('4 of 9 rounds count toward this');
  });

  it('110105 draws a control only for a screen that is rebuilt: New round and Continue (round entry is), and every round opens its review', () => {
    show(PREVIEW_ROUNDS);
    expect(screen.getByRole('link', { name: /New round/ }).getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    expect(screen.getByRole('link', { name: /Continue on hole/ }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_UNFINISHED.id}`);
    const reviews = screen.getAllByRole('link').filter((l) => /^\/golf\/dashboard\/rounds\/a0000000-/.test(l.getAttribute('href') ?? ''));
    const rows = reviews.filter((l) => l.closest('.ch-rd-book'));
    expect(rows).toHaveLength(PREVIEW_ROUNDS.rounds.list.length);
    // And the four counted rounds above the list, with the season's low once more.
    expect(reviews.filter((l) => l.closest('.ch-rd-tix'))).toHaveLength(4);
    expect(reviews.filter((l) => l.closest('.ch-rd-low'))).toHaveLength(1);
    expect(reviews).toHaveLength(rows.length + 5);
  });

  it('110105 a round whose review can’t be opened is still there to read, as one named group', () => {
    const odd = { ...PREVIEW_ROUNDS_IDLE.rounds.list[0]!, id: 'not-a-round-id' };
    show({ ...PREVIEW_ROUNDS_IDLE, rounds: { list: [odd], error: false } });
    expect(screen.getByRole('group', { name: 'Sep 26, Finley GC, 72 (E)' })).toBeTruthy();
    // Its row is not a link; only the page's own controls (New round, Continue) are.
    expect(screen.queryByRole('link', { name: /Sep 26, Finley GC/ })).toBeNull();
  });

  it('CH-11304 one primary for one action: New round has it until a round is there to continue', () => {
    const primaries = () => [...document.querySelectorAll('.ch-rf .ch-btn--primary')].map((b) => b.textContent);
    show(PREVIEW_ROUNDS_IDLE);
    expect(screen.getAllByRole('link', { name: 'New round' })).toHaveLength(1);
    expect(primaries()).toEqual(['New round']);
    expect(screen.getByRole('link', { name: 'New round' }).getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    cleanup();
    show(PREVIEW_ROUNDS);
    expect(primaries()).toEqual(['Continue on hole 4']);
    cleanup();
    // The check for a round in progress failed: nothing to continue is drawn, so New round keeps it.
    show(PREVIEW_ROUNDS_UNFINISHED_FAILED);
    expect(screen.getByRole('link', { name: 'New round' }).getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    expect(primaries()).toEqual(['New round']);
  });

  it('CH-11703 New round, and Continue at the next hole with the press haptic', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS);
    expect(screen.getByRole('link', { name: 'New round' }).getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    const go = screen.getByRole('link', { name: /Continue on hole 4/ });
    expect(go.getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_UNFINISHED.id}`);
    await user.click(go);
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('CH-11802 the hole strip is hidden from screen readers; the card says it in words', () => {
    show(PREVIEW_ROUNDS);
    const strip = document.querySelector('.ch-rd-unf .ch-rd-strip')!;
    expect(strip.getAttribute('aria-hidden')).toBe('true');
    // One bar a hole: three played, the fourth next (approved design A).
    const cells = [...strip.children].map((c) => c.className);
    expect(cells).toHaveLength(18);
    expect(cells.slice(0, 5)).toEqual(['is-played', 'is-played', 'is-played', 'is-next', '']);
    expect(document.querySelector('.ch-rd-unf__m')!.textContent).toBe('Through 3, one over');
  });

  it('a round under par so far says so, and its next hole is the one after the last played', () => {
    const birdie = {
      ...PREVIEW_UNFINISHED,
      played: [
        { n: 1, score: 3, par: 4 },
        { n: 2, score: 5, par: 5 },
      ],
      toParThru: -1,
      nextHole: 3,
    };
    show({ ...PREVIEW_ROUNDS, unfinished: { list: [birdie], error: false } });
    expect([...document.querySelectorAll('.ch-rd-unf .ch-rd-strip > i')].slice(0, 4).map((c) => c.className)).toEqual(['is-played', 'is-played', 'is-next', '']);
    expect(document.querySelector('.ch-rd-unf__m')!.textContent).toBe('Through 2, one under');
  });

  it('110106 a round with every hole scored says so, and its link says Post round', () => {
    const done = PREVIEW_ROUNDS_MANY.unfinished.list[2]!;
    show({ ...PREVIEW_ROUNDS_MANY, unfinished: { list: [done], error: false } });
    expect(document.querySelector('.ch-rd-unf__m')!.textContent).toMatch(/^Every hole is scored/);
    expect(screen.getByRole('link', { name: /Post round/ }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_ROUNDS_MANY.unfinished.list[2]!.id}`);
    expect(document.querySelector('.ch-rd-strip .is-next')).toBeNull();
  });

  it('W21 a finished round whose course and day already hold a posted round says so, and is Continue, never Post', () => {
    const done = { ...PREVIEW_ROUNDS_MANY.unfinished.list[2]!, readyToSubmit: false, sameDayPosted: true };
    show({ ...PREVIEW_ROUNDS_MANY, unfinished: { list: [done], error: false } });
    expect(document.querySelector('.ch-rd-unf__m')!.textContent).toBe('Finished');
    expect(screen.getByText('You already posted a round here that day.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Post round' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Continue' }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${done.id}`);
    cleanup();
    show(PREVIEW_ROUNDS);
    expect(screen.queryByText(/already posted/)).toBeNull();
  });

  it('110106 more than one unfinished round: the newest in the panel, the rest in a closed list with Continue or Post', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_MANY);
    const more = screen.getByRole('region', { name: '2 more unfinished rounds' });
    // Closed, its rounds are out of reach; the line opens them.
    const line = within(more).getByRole('button', { name: '2 more unfinished rounds' });
    const inside = document.getElementById(line.getAttribute('aria-controls')!)!;
    expect([line.getAttribute('aria-expanded'), inside.hasAttribute('inert')]).toEqual(['false', true]);
    await user.click(line);
    expect([line.getAttribute('aria-expanded'), inside.hasAttribute('inert')]).toEqual(['true', false]);
    expect(within(more).getByText('Oct 2, not started')).toBeTruthy();
    expect(within(more).getByText('Sep 29, through 18')).toBeTruthy();
    expect(within(more).getByRole('link', { name: 'Post the round at Governors Club' }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_ROUNDS_MANY.unfinished.list[2]!.id}`);
    expect(within(more).getByRole('link', { name: 'Continue the round at Hope Valley CC' }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_ROUNDS_MANY.unfinished.list[1]!.id}`);
  });

  it('a second tap part way turns the other rounds round, and their words stay until they have closed', async () => {
    const user = userEvent.setup();
    const runs: { cancel: () => void; finish: () => void }[] = [];
    const had = Element.prototype.animate;
    Element.prototype.animate = vi.fn(() => {
      let finish = () => {};
      const finished = new Promise<void>((done) => (finish = done));
      const run = { cancel: vi.fn(), finish, finished };
      runs.push(run);
      return run as unknown as Animation;
    });
    try {
      show(PREVIEW_ROUNDS_MANY);
      const line = screen.getByRole('button', { name: '2 more unfinished rounds' });
      const inside = document.getElementById(line.getAttribute('aria-controls')!)!;
      expect(inside.classList.contains('is-shut')).toBe(true);
      await user.click(line);
      const opening = runs.splice(0);
      expect(opening.length).toBeGreaterThan(0);
      await user.click(line);
      for (const run of opening) expect(run.cancel).toHaveBeenCalled();
      expect([inside.hasAttribute('inert'), inside.classList.contains('is-shut')]).toEqual([true, false]);
      await act(async () => runs.forEach((run) => run.finish()));
      expect(inside.classList.contains('is-shut')).toBe(true);
    } finally {
      Element.prototype.animate = had;
    }
  });

  it('CH-11304 with no round in progress: no panel at all, the season has the width, and New round is the way in', async () => {
    show(PREVIEW_ROUNDS_IDLE);
    await expectCode('CH-11304', /^RoundsSince August 1/);
    expect(document.querySelector('.ch-rd-unf')).toBeNull();
    expect(screen.getByRole('link', { name: 'New round' })).toBeTruthy();
  });

  it('CH-11301 nothing posted and nothing in progress: the first-run page, with one New round', async () => {
    show(PREVIEW_ROUNDS_EMPTY);
    await expectCode('CH-11301', /No rounds yet.*Track your first round shot by shot/);
    const starts = screen.getAllByRole('link', { name: 'New round' });
    expect(starts).toHaveLength(1);
    expect(starts[0]!.getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('111402 CH-11201 the posted rounds fail to load: said so, Try again asks the server again, never "no rounds"', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_FAILED);
    await expectCode('CH-11201', /Your rounds didn’t load/);
    expect(screen.queryByText('No rounds yet')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    // The round in progress still shows: it loaded.
    expect(openRound()).toBe('Finley GC');
    await user.click(within(code('CH-11201') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('110413 CH-11201 a failed list with no round in progress is still the error, never the first-run page', async () => {
    show({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [], error: false } });
    await expectCode('CH-11201', /Your rounds didn’t load/);
    expect(code('CH-11301')).toBeNull();
  });

  it('CH-11202 the round-in-progress check fails: said in place of the card, with Try again', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_UNFINISHED_FAILED);
    await expectCode('CH-11202', /Couldn’t check for a round in progress/);
    // Never the page of a player with nothing open.
    expect(code('CH-11304')).toBeNull();
    await user.click(within(code('CH-11202') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-11203 a section that crashes while drawing is contained: the rest of the page stays', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    // A round whose holes can't be read throws inside the round's panel only.
    show({ ...PREVIEW_ROUNDS, unfinished: { list: [{ ...PREVIEW_UNFINISHED, played: null as never }], error: false } });
    await expectCode('CH-11203', /Your round in progress couldn’t be shown/);
    expect(screen.getByRole('img', { name: /^Every round this season against par/ })).toBeTruthy();
    expect(screen.getByRole('searchbox')).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Sep 26 Finley GC/ })).toBeTruthy();
    quiet.mockRestore();
  });

  it('CH-11203 a season whose rounds can’t be drawn costs the chart only: the figures, the open round and the list stay', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    // A count that can't cut the list throws as the bars are worked out.
    show({ ...PREVIEW_ROUNDS, season: { ...PREVIEW_ROUNDS.season, listed: BigInt(9) as never } });
    await expectCode('CH-11203', /Season scoring couldn’t be shown/);
    expect(document.querySelector('.ch-rf__n')).not.toBeNull();
    expect(openRound()).toBe('Finley GC');
    expect(screen.getByRole('link', { name: /^Sep 26 Finley GC/ })).toBeTruthy();
    quiet.mockRestore();
  });

  it('110107 CH-11302 rounds posted but no countable 18-hole round this season: the masthead says how the season fills; the round still lists', async () => {
    show(PREVIEW_ROUNDS_NO_SEASON);
    // The headline never breaks "18- / hole": a plain hyphen in a no-wrap span, since the font has no U+2011 (A23).
    await expectCode('CH-11302', /Your season starts with your first 18-hole round/);
    expect(code('CH-11302')!.querySelector('.ch-nowrap')?.textContent).toBe('18-hole');
    const row = screen.getByRole('link', { name: /^Sep 9 Finley GC 9-hole practice Not counted .* 38 two over$/ });
    expect(within(row).getByText('Not counted')).toBeTruthy();
    expect(document.querySelector('.ch-rf__sub')!.textContent).toBe('Since August 1');
    // The round is there, so the empty chart never says there are none.
    expect(screen.getByRole('img', { name: 'Every round against par: no counted rounds yet' })).toBeTruthy();
    // No figure is made up for it.
    expect(document.querySelector('.ch-rf__n')).toBeNull();
  });

  it('CH-11303 a search with no match says so; a match keeps only that course', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_IDLE);
    const search = screen.getByRole('searchbox', { name: 'Search rounds by course' });
    await user.type(search, 'Pinehurst');
    await expectCode('CH-11303', /No rounds at “Pinehurst”/);
    // A search that hides every round is a filtered empty, not a first run (2026-10-23, filtered empties).
    expect(document.querySelector('[data-ch-code="CH-11303"]')!.getAttribute('data-ch-state')).toBe('filtered');
    // The key that clears it goes with the message: the focus goes to the field, not the page.
    await user.click(document.querySelector('[data-ctl="CTL-P011-250"]')!);
    expect(search).toHaveProperty('value', '');
    expect(document.activeElement).toBe(search);
    await user.type(search, 'hope');
    expect(screen.getAllByRole('link').map(roundSummary).filter(Boolean)).toEqual(['Sep 18, Hope Valley CC, 71 (+1)', 'Sep 12, Hope Valley CC, 74 (+4)']);
  });

  it('110108 groups by month (newest first) or by course, each with its count, and a month with its low', async () => {
    const user = userEvent.setup();
    const names = () => [...document.querySelectorAll('.ch-rd-grp h2')].map((h) => h.textContent);
    show(PREVIEW_ROUNDS_IDLE);
    expect(names()).toEqual(['September 2026', 'August 2026']);
    // P011-D2: the average and the low are figures of counted 18-hole rounds: September's nine-hole 38 and practice 71 are neither.
    expect(within(screen.getByRole('region', { name: 'September 2026' })).getByText(/^6 rounds/).textContent).toBe('6 rounds, avg 74.0, low 72');
    // One counted round is no average.
    expect(within(screen.getByRole('region', { name: 'August 2026' })).getByText(/^3 rounds/).textContent).toBe('3 rounds');
    await user.click(screen.getByRole('radio', { name: 'By course' }));
    // The months slide away first.
    await waitFor(() => expect(names()).toEqual(['Finley GC', 'Hope Valley CC', 'Old Chatham GC', 'Carolina GC']));
    // A course's average reads every 18-hole round there, as its own page does: 72, 76, 75 and 77, never the 38.
    expect(within(screen.getByRole('region', { name: 'Finley GC' })).getByText(/^5 rounds/).textContent).toBe('5 rounds, avg 75.0');
  });

  it('110107 a round under par is marked on its plate and in words; a round that does not count says Not counted', () => {
    const nc = toLibraryRound({ ...previewRow(30, ['2026-09-01', 'Finley GC', 'Blue', 'practice', 40, 72, 20, [2, 14], 2, 20]) });
    show({ ...PREVIEW_ROUNDS_IDLE, rounds: { list: [...PREVIEW_ROUNDS_IDLE.rounds.list, nc!], error: false } });
    const plate = (name: RegExp) => screen.getByRole('link', { name }).querySelector('.ch-rf-plate')!;
    const under = plate(/^Aug 18 Carolina GC .* 69 three under$/);
    expect([under.className.includes('is-under'), under.querySelector('[aria-hidden]')!.textContent]).toEqual([true, '−3']);
    const even = plate(/^Sep 26 Finley GC .* 72 even par$/);
    expect([even.className.includes('is-level'), even.querySelector('[aria-hidden]')!.textContent]).toEqual([true, 'E']);
    expect(within(screen.getByRole('link', { name: /^Sep 1 Finley GC .* 40 32 under$/ })).getByText('Not counted')).toBeTruthy();
    expect(within(screen.getByRole('link', { name: /^Sep 26 Finley GC/ })).queryByText('Not counted')).toBeNull();
  });

  it('CH-11702 CH-11801 each round is one named link to its review, silent as navigation is (A14)', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_IDLE);
    const r = screen.getByRole('link', { name: /^Sep 26 Finley GC .* 72 even par$/ });
    expect(r.getAttribute('href')).toBe('/golf/dashboard/rounds/a0000000-0000-4000-8000-000000000001');
    // MAC-09, PMAC-07 (Voice Control): no aria-label on any round; each is named by its face, from the day it shows.
    for (const row of document.querySelectorAll('a.ch-rd-sc')) {
      expect(row.hasAttribute('aria-label')).toBe(false);
      expectLabelInName(row, row.querySelector('.ch-rd-sc__date')!.textContent!);
    }
    await user.click(r);
    expect(hapticSpy).not.toHaveBeenCalledWith('select');
    expect(screen.getByRole('main').getAttribute('aria-labelledby')).toBe('ch-rd-title');
    expect(screen.getByRole('region', { name: 'September 2026' })).toBeTruthy();
  });

  it('CH-11803 the chart is one labelled image of the season, oldest to newest, with the average', () => {
    show(PREVIEW_ROUNDS_IDLE);
    // Every round of the season (approved I-16): the ones out of the average are drawn as outlines and said to be.
    const chart = screen.getByRole('img', { name: /^Every round this season against par, oldest to newest: Aug 18 69, three under, season best; Aug 24 77, five over, not counted; .*Sep 26 72, even par\. Average \+1\.3$/ });
    const bars = [...chart.querySelectorAll('.ch-rd-par__s')];
    expect(bars).toHaveLength(PREVIEW_ROUNDS_IDLE.rounds.list.length);
    expect(bars.filter((b) => !b.classList.contains('is-out'))).toHaveLength(PREVIEW_ROUNDS_IDLE.season.rounds);
    expect(bars[0]!.getAttribute('title')).toBe('Aug 18 · 69 (−3) · Qualifier · Season best');
    expect(bars[1]!.getAttribute('title')).toBe('Aug 24 · 77 (+5) · Practice · Not counted');
  });

  it('RND-C20 says how many of the season’s rounds count, and marks a practice row as out of the average', () => {
    const { season } = PREVIEW_ROUNDS_IDLE;
    show(PREVIEW_ROUNDS_IDLE);
    expect(document.querySelector('.ch-rf__note')!.textContent).toBe(`${season.rounds} of ${season.listed} rounds count toward this`);
    // Four practice rounds and a nine: "Not counted", which replaced "Not in average" (approved design A, 31 Dec 2026).
    expect(screen.getAllByText('Not counted')).toHaveLength(5);
    cleanup();
    show({ ...PREVIEW_ROUNDS_IDLE, season: { ...season, listed: season.rounds } });
    expect(document.querySelector('.ch-rf__note')!.textContent).toBe(`${season.rounds} counted rounds`);
  });

  it('RND-C20 Best is the season’s, not the best of the rounds the chart draws', () => {
    const one = PREVIEW_ROUNDS_IDLE.rounds.list[0]!;
    const list = Array.from({ length: 25 }, (_, i) => ({ ...one, id: `y${i}`, score: i === 24 ? 66 : 74, toPar: i === 24 ? -6 : 2 }));
    show({ ...PREVIEW_ROUNDS_IDLE, rounds: { list, error: false }, season: seasonFrom(list, '2026-08-01') });
    expect(document.querySelectorAll('.ch-rd-par__s')).toHaveLength(20);
    expect(screen.getByRole('img', { name: /against par/ }).getAttribute('aria-label')).not.toContain(' 66,');
    // The plaque under the masthead has it (1 Jan 2027).
    expect(document.querySelector('.ch-rd-low__n b')!.textContent).toBe('66');
  });

  it('111902 a narrow chart draws the last ten rounds, on their own scale', () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ id: `x${i}`, date: `2026-09-${String(i + 1).padStart(2, '0')}`, score: 72 + i, toPar: i === 0 ? 14 : (i % 4) + 1, type: null, holes: 18, counted: true }));
    render(<ParChart bars={many} avg={1} />);
    const chart = screen.getByRole('img', { name: /^Every round this season/ });
    expect(chart.style.getPropertyValue('--ch-rd-over-w')).toBe('14');
    expect(chart.style.getPropertyValue('--ch-rd-over-n')).toBe('4');
    // The style sheet leaves out all but the last ten where the chart is narrow.
    const css = readFileSync(join(__dirname, '../styles/rounds.css'), 'utf8');
    expect(css).toMatch(/\.ch-rd-par__s:nth-last-child\(n \+ 11\)[^}]*\{[^}]*display: none/);
  });

  it('111811 the season figures: average, to par, fairways, greens, putts and the season’s low from countable 18-hole rounds', () => {
    show(PREVIEW_ROUNDS_IDLE);
    const figure = (label: string) => within(document.querySelector<HTMLElement>('.ch-rf__figs')!).getByText(label).previousElementSibling!.textContent;
    // 72, 76, 74 and 69: the qualifier and tournament rounds. The four practice rounds (71, 75, 73, 77) are listed and left out.
    expect(document.querySelector('.ch-rf__n .ch-sr-only')!.textContent).toBe('72.8');
    // The line is read without a rolling digit's drawn copy.
    const line = document.querySelector('.ch-rf__line')!.cloneNode(true) as HTMLElement;
    line.querySelectorAll('[aria-hidden]').forEach((x) => x.remove());
    expect(line.textContent).toBe('+1.3 a round');
    // 9, 7, 8 and 11 of 14. The season's low moved from these figures to its own plaque (1 Jan 2027).
    expect(figure('Fairways')).toBe('63%');
    expect(document.querySelector('.ch-rd-low__n b')!.textContent).toBe('69');
    // The approved pictures keep two decimals here: 30, 33, 31 and 27.
    expect(figure('Putts')).toBe('30.25');
    expect(figure('Greens')).toBe('65%');
  });
});

/**
 * Owner rules (2026-10-01), rule 1: no zero or empty copy beside a failed or unread read; a retry that lands shows what it read.
 */
describe('Rounds library · keyboard (B11)', () => {
  it('row 63: ↓ and ↑ walk the rounds that open, which are one Tab stop', () => {
    show(PREVIEW_ROUNDS);
    const rows = [...document.querySelectorAll<HTMLElement>('.ch-rd-book a.ch-rd-sc')];
    expect(rows.length).toBeGreaterThan(2);
    expect(rows.filter((r) => r.tabIndex === 0)).toHaveLength(1);
    rows[0]!.focus();
    fireEvent.keyDown(rows[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: 'End' });
    expect(document.activeElement).toBe(rows.at(-1));
    expect(rows.filter((r) => r.tabIndex === 0)).toEqual([rows.at(-1)]);
  });
});

describe('Rounds library · back from a round (I-24)', () => {
  afterEach(() => {
    sessionStorage.clear();
    popMark.back = false;
    vi.useRealTimers();
  });

  // Before the test with fake timers: jsdom's frames stop for good once its clock has been faked.
  it('the row takes the focus back from the heading the page frame gives it to, and leaves a player who has moved on alone', async () => {
    const nextFrame = () => act(async () => void (await new Promise((done) => setTimeout(done, 60))));
    popMark.back = true;
    const id = PREVIEW_ROUNDS_IDLE.rounds.list[2]!.id;
    const arrive = () => {
      noteOpenedFromLibrary(id);
      show(PREVIEW_ROUNDS_IDLE);
    };
    arrive();
    const heading = screen.getByRole('heading', { level: 1 });
    heading.tabIndex = -1;
    heading.focus();
    await nextFrame();
    expect(document.activeElement).toBe(document.querySelector(`[data-round-id="${id}"]`));
    cleanup();
    arrive();
    screen.getByRole('searchbox').focus();
    await nextFrame();
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  });

  it('marks the round that was open and gives it the focus, once', () => {
    vi.useFakeTimers();
    popMark.back = true;
    const id = PREVIEW_ROUNDS_IDLE.rounds.list[2]!.id;
    noteOpenedFromLibrary(id);
    show(PREVIEW_ROUNDS_IDLE);
    const row = document.querySelector<HTMLElement>(`[data-round-id="${id}"]`)!;
    expect(document.activeElement).toBe(row);
    // 'going' is the fade, once, from full strength (rounds.css).
    expect(row.getAttribute('data-back')).toBe('going');
    act(() => vi.advanceTimersByTime(1200));
    expect(row.hasAttribute('data-back')).toBe(false);
    cleanup();
    show(PREVIEW_ROUNDS_IDLE);
    expect(document.querySelector('[data-back]')).toBeNull();
  });

  it('opening a round carries what its row shows into the round’s loading page', () => {
    show(PREVIEW_ROUNDS_IDLE);
    const r = PREVIEW_ROUNDS_IDLE.rounds.list[2]!;
    const row = document.querySelector<HTMLElement>(`[data-round-id="${r.id}"]`)!;
    row.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(row, { metaKey: true });
    expect(carriedFor(row.getAttribute('href')!)).toBeNull();
    fireEvent.click(row);
    const carried = carriedFor(row.getAttribute('href')!)!;
    expect(carried).toMatchObject({ course: r.course, score: String(r.score) });
    expect(carriedWords(carried).player).toBeNull();
    expect(carriedWords(carried).day).toMatch(/^[A-Z][a-z]{2} \d+/);
  });

  it('marks nothing on a fresh visit, or when the round is not in the list any more', () => {
    noteOpenedFromLibrary(PREVIEW_ROUNDS_IDLE.rounds.list[2]!.id);
    show(PREVIEW_ROUNDS_IDLE);
    expect(document.querySelector('[data-back]')).toBeNull();
    cleanup();
    popMark.back = true;
    noteOpenedFromLibrary('a0000000-0000-4000-8000-0000000000ff');
    show(PREVIEW_ROUNDS_IDLE);
    expect(document.querySelector('[data-back]')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('Rounds library: never a false empty or a wrong figure', () => {
  const lib = (data: ChRoundsLibrary) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <RoundsLibrary data={data} playerId="p1" writes={{ discard: vi.fn(() => Promise.resolve({ success: true })) }} />
        </div>
      </ToastProvider>
    </LazyMotion>
  );

  it('CH-11201 a failed list with no round in progress: the page does not say "No rounds posted yet" or name a last round', async () => {
    show({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [], error: false } });
    await expectCode('CH-11201', /Your rounds didn’t load/);
    // The in-progress read landed empty; what the page says about posted rounds is only that they didn't load.
    expect(code('CH-11304')).not.toBeNull();
    expect(screen.queryByText('No rounds posted yet')).toBeNull();
    expect(screen.queryByText(/Last round/)).toBeNull();
    expect(screen.queryByText('No rounds yet')).toBeNull();
  });

  it('CH-11214 a card whose holes did not load says so, with Try again, and never "no holes scored yet"', async () => {
    const user = userEvent.setup();
    const unread = { ...PREVIEW_UNFINISHED, played: [], toParThru: null, readyToSubmit: false, holesError: true };
    show({ ...PREVIEW_ROUNDS, unfinished: { list: [unread], error: false } });
    await expectCode('CH-11214', /This round’s scores didn’t load/);
    expect(screen.queryByText('Set up, no holes scored yet')).toBeNull();
    // The bars claim nothing: no hole is marked played, and the next one isn't either.
    const strip = document.querySelector('.ch-rd-unf .ch-rd-strip')!;
    expect(strip.className).toContain('is-unread');
    expect(strip.querySelector('.is-next, .is-played')).toBeNull();
    expect(document.querySelector('.ch-rd-unf__m')).toBeNull();
    await user.click(within(code('CH-11214') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // The round still opens; its page finds the hole.
    expect(screen.getByRole('link', { name: 'Continue' }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_UNFINISHED.id}`);
  });

  it('CH-11214 the more-unfinished list says a round’s scores did not load, not "not started"', () => {
    const unread = (id: string, over: Partial<typeof PREVIEW_UNFINISHED> = {}) => ({ ...PREVIEW_UNFINISHED, id, played: [], toParThru: null, holesError: true, ...over });
    show({ ...PREVIEW_ROUNDS, unfinished: { list: [unread('a0000000-0000-4000-8000-000000000041'), unread('a0000000-0000-4000-8000-000000000042', { course: 'Hope Valley CC' })], error: false } });
    const more = screen.getByRole('region', { name: '1 more unfinished round' });
    expect(within(more).getByText(/scores didn’t load/)).toBeTruthy();
    expect(within(more).queryByText(/not started/)).toBeNull();
  });

  it('CH-11215 a finished round whose "already posted" check could not run is not offered Post round', async () => {
    const all = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, score: 4, par: 4 }));
    const finished = { ...PREVIEW_UNFINISHED, played: all, toParThru: 0, nextHole: null, readyToSubmit: false, submitUnchecked: true };
    show({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [finished], error: false } });
    await expectCode('CH-11215', /Couldn’t check whether this round was already posted/);
    expect(screen.queryByRole('link', { name: /Post/ })).toBeNull();
    // Try again is the one key (approved picture); Continue is in the round's menu.
    const user = userEvent.setup();
    await user.click(within(code('CH-11215') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'More for the round at Finley GC' }));
    expect((await screen.findByRole('menuitem', { name: 'Continue' })).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_UNFINISHED.id}`);
    expect(screen.queryByRole('menuitem', { name: /Post/ })).toBeNull();
  });

  it('CH-11215 a finished round in the more-unfinished list says its posted check failed, and is Continue, never Post', () => {
    const all = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, score: 4, par: 4 }));
    const finished = { ...PREVIEW_UNFINISHED, id: 'a0000000-0000-4000-8000-000000000043', course: 'Governors Club', played: all, toParThru: 0, nextHole: null, readyToSubmit: false, submitUnchecked: true };
    show({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [PREVIEW_UNFINISHED, finished], error: false } });
    const more = screen.getByRole('region', { name: '1 more unfinished round' });
    fireEvent.click(within(more).getByRole('button', { name: '1 more unfinished round' }));
    expect(within(more).getByText(/through 18, couldn’t check if posted/)).toBeTruthy();
    expect(within(more).queryByRole('link', { name: /Post/ })).toBeNull();
    expect(within(more).getByRole('link', { name: 'Continue the round at Governors Club' })).toBeTruthy();
  });

  it('a Try again that lands shows the in-progress card it read (the cards are not seeded once from the first render)', async () => {
    const { rerender } = render(lib({ ...PREVIEW_ROUNDS_IDLE, unfinished: { list: [], error: true } }));
    expect(code('CH-11202')).not.toBeNull();
    rerender(lib(PREVIEW_ROUNDS));
    expect(openRound()).toBe('Finley GC');
    // The notice fades as the round comes in, already out of reach (ui/Swap).
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-11202"]:not([inert] *)')).toBeNull());
    expect(code('CH-11304')).toBeNull();
    expect(screen.getByRole('link', { name: /Continue on hole 4/ })).toBeTruthy();
  });

  it('a Try again that lands on a failed list shows the rounds, not the first-run page', () => {
    const { rerender } = render(lib({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [], error: false } }));
    expect(code('CH-11201')).not.toBeNull();
    rerender(lib(PREVIEW_ROUNDS_IDLE));
    expect(code('CH-11201')).toBeNull();
    expect(code('CH-11301')).toBeNull();
    expect(screen.getByRole('searchbox')).toBeTruthy();
    expect(screen.getAllByRole('link').filter((l) => /^Sep 26, Finley GC/.test(roundSummary(l) ?? ''))).toHaveLength(1);
  });

  it('a discarded card stays out of a refreshed page that still lists it, and a new card still comes in', async () => {
    const user = userEvent.setup();
    const { rerender } = render(lib(PREVIEW_ROUNDS));
    await askDiscard(user);
    await user.click(await screen.findByRole('button', { name: 'Discard round' }));
    await waitFor(() => expect(openRound()).toBeNull());
    rerender(lib({ ...PREVIEW_ROUNDS, unfinished: { list: [PREVIEW_UNFINISHED, { ...PREVIEW_UNFINISHED, id: 'a0000000-0000-4000-8000-000000000099', course: 'Hope Valley CC' }], error: false } }));
    await waitFor(() => expect(openRound()).toBe('Hope Valley CC'));
    expect(screen.queryByRole('button', { name: 'More for the round at Finley GC' })).toBeNull();
  });

  it('CH-11315 posted rounds with no score at all are said, never hidden: not the first-run page, and the count is stated', async () => {
    show({ ...PREVIEW_ROUNDS_EMPTY, rounds: { list: [], error: false, unscored: 2 } });
    await expectCode('CH-11315', /2 posted rounds have no score recorded, so they aren’t listed here/);
    expect(code('CH-11301')).toBeNull();
    expect(screen.queryByText('No rounds yet')).toBeNull();
  });

  it('CH-11315 one unscored round beside the listed ones says "1 posted round"', async () => {
    show({ ...PREVIEW_ROUNDS_IDLE, rounds: { ...PREVIEW_ROUNDS_IDLE.rounds, unscored: 1 } });
    await expectCode('CH-11315', /^1 posted round has no score recorded, so it isn’t listed here\.$/);
    expect(screen.getByRole('searchbox')).toBeTruthy();
  });

  it('a failed list never says how many rounds are unscored (it knows of none)', () => {
    show({ ...PREVIEW_ROUNDS_FAILED, rounds: { list: [], error: true, unscored: 3 } });
    expect(code('CH-11315')).toBeNull();
  });
});

describe('Discarding an unfinished round', () => {
  it('110901 CH-11701 CH-11501 the question opens silently; Discard round deletes it and the panel goes', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_ROUNDS);
    await askDiscard(user);
    expect(hapticSpy).not.toHaveBeenCalled();
    await expectCode('CH-11501', /Discard this round\?.*Every shot from Finley GC on Oct 14 is deleted\. This can’t be undone\./);
    await user.click(screen.getByRole('button', { name: 'Discard round' }));
    expect(w.discard).toHaveBeenCalledWith(PREVIEW_UNFINISHED.id, 'p1');
    await waitFor(() => expect(openRound()).toBeNull());
    // The key that asked is gone with the round, so New round has the focus and not the page.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'New round' })));
    expect(await screen.findByText('Round discarded')).toBeTruthy();
    expect(hapticSpy).toHaveBeenCalledWith('warning');
  });

  it('the last round keeps its keys while its panel fades, so nothing under it jumps, and they lead nowhere', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS);
    const keys = () => Array.from(document.querySelectorAll('.ch-rd-unf[inert] .ch-rd-unf__f > *'), (k) => k.textContent);
    const before = Array.from(document.querySelectorAll('.ch-rd-unf .ch-rd-unf__f > *'), (k) => k.textContent);
    expect(before.length).toBeGreaterThan(0);
    await askDiscard(user);
    await user.click(screen.getByRole('button', { name: 'Discard round' }));
    await waitFor(() => expect(keys()).toEqual(before));
    expect(document.querySelector('.ch-rd-unf[inert] a[href]')).toBeNull();
    await waitFor(() => expect(document.querySelector('.ch-rd-unf')).toBeNull());
  });

  it('with another round open, the focus goes to that round’s More and not to the panel on its way out', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_MANY);
    await askDiscard(user);
    await user.click(screen.getByRole('button', { name: 'Discard round' }));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
    await waitFor(() => expect(document.activeElement?.getAttribute('data-ctl')).toBe('CTL-P011-091'));
    expect(document.activeElement!.closest('[inert]')).toBeNull();
  });

  it('Keep it closes the question and sends nothing', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_ROUNDS);
    await askDiscard(user);
    await user.click(await screen.findByRole('button', { name: 'Keep it' }));
    expect(w.discard).not.toHaveBeenCalled();
    expect(openRound()).toBe('Finley GC');
  });

  it('111401 111301 CH-11001 a failed discard says so and keeps the card; the same key, pressed again and working, removes it', async () => {
    const user = userEvent.setup();
    const discard = vi.fn().mockResolvedValueOnce({ success: false, error: 'refused' }).mockResolvedValueOnce({ success: true });
    show(PREVIEW_ROUNDS, { discard });
    await askDiscard(user);
    await user.click(await screen.findByRole('button', { name: 'Discard round' }));
    await expectCode('CH-11001', /Couldn’t discard the round at Finley GC/);
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(openRound()).toBe('Finley GC');
    // It is said above the sheet's own keys, which stay: Discard round is the retry (the package's rule for a failed save).
    expect((code('CH-11001') as HTMLElement).closest('[role="alertdialog"]')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Discard round' }));
    await waitFor(() => expect(openRound()).toBeNull());
    expect(discard).toHaveBeenCalledTimes(2);
  });

  it('110702 111301 a live discard whose request never lands keeps the device copy and the queued entry', async () => {
    vi.mocked(clearEmergencySave).mockClear();
    vi.mocked(markRoundDiscarded).mockClear();
    vi.mocked(deleteInProgressRound).mockRejectedValueOnce(new TypeError('Load failed'));
    await expect(LIVE_ROUNDS_WRITES.discard('u1', 'p1')).rejects.toThrow('Load failed');
    expect(clearEmergencySave).not.toHaveBeenCalled();
    expect(markRoundDiscarded).not.toHaveBeenCalled();
  });

  it('111301 the live discard is the legacy action, and clears the device copy only when it worked', async () => {
    vi.mocked(deleteInProgressRound).mockResolvedValueOnce({ success: false, error: 'nope' } as never);
    await LIVE_ROUNDS_WRITES.discard('u1', 'p1');
    expect(clearEmergencySave).not.toHaveBeenCalled();
    vi.mocked(deleteInProgressRound).mockResolvedValueOnce({ success: true } as never);
    await LIVE_ROUNDS_WRITES.discard('u1', 'p1');
    expect(deleteInProgressRound).toHaveBeenLastCalledWith('u1');
    expect(clearEmergencySave).toHaveBeenCalledWith('u1', 'p1');
  });
});

describe('Rounds loader', () => {
  type Filters = Array<[string, unknown[]]>;
  const status = (f: Filters) => f.find(([k, a]) => k === 'eq' && a[0] === 'status')?.[1][1];
  const completedRow = (over: Record<string, unknown> = {}) => ({
    ...previewRow(0, ['2026-09-26', 'Finley GC', "Men's Blue", 'qualifier', 72, 72, 30, [9, 14], 12, 35]),
    ...over,
  });
  const inProgress = {
    id: 'u1',
    course_name: 'Finley GC',
    tees_played: 'Blue',
    round_date: '2026-10-14',
    round_type: 'practice',
    holes_played: 18,
    current_hole: 4,
    updated_at: '2026-10-14T13:12:00Z',
  };

  it('111501 lists every completed round with its canonical total, and sets the season from countable 18-hole rounds since August 1', async () => {
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_rounds: (f) =>
        status(f) === 'completed'
          ? {
              data: [
                // A stale total_score: front + back (35 + 37) wins, as everywhere else.
                completedRow({ total_score: 70 }),
                completedRow({ id: 'nine', holes_played: 9, total_score: 38, front_nine: 38, back_nine: null, round_date: '2026-09-20' }),
                completedRow({ id: 'july', round_date: '2026-07-20', total_score: 70, front_nine: 35, back_nine: 35, score_to_par: -2 }),
              ],
            }
          : { data: [] },
    };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: 't1' });
    expect(d.rounds.error).toBe(false);
    expect(d.rounds.list.map((r) => [r.id, r.score])).toEqual([
      ['a0000000-0000-4000-8000-000000000001', 72],
      ['nine', 38],
      ['july', 70],
    ]);
    expect(d.rounds.list[0]).toMatchObject({ tee: "Men's Blue tees", teeColor: 'blue', type: 'qualifier', out: 35, inn: 37, fairways: { hit: 9, of: 14 }, greens: { hit: 12, of: 18 } });
    expect(d.season.rounds).toBe(1);
    expect(d.season.avg).toBe(72);
  });

  it('112301 CH-11201 a failed list read is an error, logged, never an empty library', async () => {
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { error: { message: 'boom' } } : { data: [] }) };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.rounds).toEqual({ list: [], error: true });
    expect(logServer).toHaveBeenCalledWith('rounds', 'list', expect.anything());
  });

  it('the round in progress: holes played from golf_holes, the next hole, and the score against par', async () => {
    tables.current = {
      golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }),
      golf_holes: {
        data: [
          { round_id: 'u1', hole_number: 2, par: 5, score: 6 },
          { round_id: 'u1', hole_number: 1, par: 4, score: 4 },
          { round_id: 'u1', hole_number: 3, par: 3, score: 3 },
          { round_id: 'u1', hole_number: 4, par: 4, score: null },
        ],
      },
    };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.unfinished.list[0]).toMatchObject({ played: [{ n: 1 }, { n: 2 }, { n: 3 }], nextHole: 4, toParThru: 1, readyToSubmit: false, tee: 'Blue tees' });
  });

  it('110106 every hole scored is ready to submit, unless a completed round already holds that course and day', async () => {
    const all = Array.from({ length: 18 }, (_, i) => ({ round_id: 'u1', hole_number: i + 1, par: 4, score: 4 }));
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }), golf_holes: { data: all } };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]).toMatchObject({ readyToSubmit: true, nextHole: null });
    tables.current = {
      golf_rounds: (f) => (status(f) === 'completed' ? { data: [completedRow({ round_date: '2026-10-14' })] } : { data: [inProgress] }),
      golf_holes: { data: all },
    };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]!.readyToSubmit).toBe(false);
  });

  it('W21 a finished round whose course and day already hold a posted round says so, and only then', async () => {
    const all = Array.from({ length: 18 }, (_, i) => ({ round_id: 'u1', hole_number: i + 1, par: 4, score: 4 }));
    const load = async (completed: object, holes: object[]) => {
      tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? completed : { data: [inProgress] }), golf_holes: { data: holes } } as typeof tables.current;
      return (await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]!;
    };
    const taken = { data: [completedRow({ round_date: '2026-10-14' })] };
    expect(await load(taken, all)).toMatchObject({ readyToSubmit: false, sameDayPosted: true });
    expect((await load({ data: [] }, all)).sameDayPosted).toBe(false);
    // Not finished, or the posted rounds didn't load: nothing is claimed.
    expect((await load(taken, all.slice(0, 3))).sameDayPosted).toBe(false);
    expect((await load({ error: { message: 'boom' } }, all)).sameDayPosted).toBe(false);
  });

  it('112301 110619 a failed hole read keeps the card, falls back to the saved current hole, and never claims ready to submit', async () => {
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }), golf_holes: { error: { message: 'boom' } } };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.unfinished.list[0]).toMatchObject({ played: [], nextHole: 4, readyToSubmit: false });
    expect(logServer).toHaveBeenCalledWith('rounds', 'unfinished-holes', expect.anything());
  });

  it('CH-11214 a failed hole read is carried to the card as a flag, so the card never reads "no holes scored"; a good read carries none', async () => {
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }), golf_holes: { error: { message: 'boom' } } };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]).toMatchObject({ holesError: true, submitUnchecked: false });
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }), golf_holes: { data: [] } };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]).toMatchObject({ holesError: false, played: [] });
  });

  it('CH-11215 a failed completed list cannot rule out a duplicate: a finished card is not ready to submit, and says its check failed', async () => {
    const all = Array.from({ length: 18 }, (_, i) => ({ round_id: 'u1', hole_number: i + 1, par: 4, score: 4 }));
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { error: { message: 'boom' } } : { data: [inProgress] }), golf_holes: { data: all } };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.rounds.error).toBe(true);
    expect(d.unfinished.list[0]).toMatchObject({ readyToSubmit: false, submitUnchecked: true, nextHole: null });
    // An unfinished card is not "submit unchecked" when it is not finished.
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { error: { message: 'boom' } } : { data: [inProgress] }), golf_holes: { data: all.slice(0, 3) } };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]).toMatchObject({ readyToSubmit: false, submitUnchecked: false });
  });

  it('CH-11315 a completed round with no score at all is counted as left out, not dropped silently; it sets no figure', async () => {
    tables.current = {
      golf_rounds: (f) =>
        status(f) === 'completed'
          ? { data: [completedRow(), completedRow({ id: 'blank', total_score: null, front_nine: null, back_nine: null, score_to_par: null }), completedRow({ id: 'blank2', total_score: null, front_nine: null, back_nine: null })] }
          : { data: [] },
    };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.rounds.list.map((r) => r.id)).toEqual(['a0000000-0000-4000-8000-000000000001']);
    expect(d.rounds.unscored).toBe(2);
    expect(d.season.rounds).toBe(1);
    // Nothing unscored: no key at all (the shape other tests compare whole).
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [completedRow()] } : { data: [] }) };
    expect('unscored' in (await loadRoundsLibrary({ playerId: 'p1', teamId: null })).rounds).toBe(false);
  });

  it('110619 CH-11202 a failed in-progress read is its own error', async () => {
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { error: { message: 'boom' } }) };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.unfinished).toEqual({ list: [], error: true });
    expect(d.rounds.error).toBe(false);
  });

  it('tee names: the colour a name spells out, and "tees" added only when missing', () => {
    expect([teeColorFor("Men's Blue"), teeColorFor('Championship'), teeColorFor('Seahawk (Black)'), teeColorFor(null)]).toEqual(['blue', null, 'black', null]);
    expect([teeLabel('Blue'), teeLabel('Qualifying Tees'), teeLabel('  '), teeLabel(null)]).toEqual(['Blue tees', 'Qualifying Tees', null, null]);
  });

  it('the season keeps the best round by strokes against par, and at most the ribbon length', () => {
    const list = PREVIEW_ROUNDS_IDLE.rounds.list;
    expect(seasonFrom(list, '2026-08-01').best).toMatchObject({ score: 69, toPar: -3, course: 'Carolina GC' });
    // Five 18-hole rounds since 1 September, two of them practice.
    expect(seasonFrom(list, '2026-09-01').rounds).toBe(3);
    expect(list.filter((r) => r.holes === 18 && r.date >= '2026-09-01')).toHaveLength(5);
  });

  it('110108 groupRounds: by month in date order, by course in order of each course’s newest round', () => {
    const list = PREVIEW_ROUNDS_IDLE.rounds.list;
    expect(groupRounds(list, 'course', '').map((g) => g.key)).toEqual(['Finley GC', 'Hope Valley CC', 'Old Chatham GC', 'Carolina GC']);
    expect(groupRounds(list, 'month', 'CHATHAM').map((g) => [g.key, g.rounds.length])).toEqual([['August 2026', 1]]);
  });

  it('a search by a course’s name finds every round its group holds, however each was typed', () => {
    const [one, two] = PREVIEW_ROUNDS_IDLE.rounds.list;
    const list = [
      { ...one!, course: 'Finley', courseRaw: 'Finley', courseId: 'c-1', courseLibrary: 'UNC Finley GC' },
      { ...two!, course: 'Finley', courseRaw: 'Finley', courseId: null, courseLibrary: null },
    ];
    expect(groupRounds(list, 'course', '').map((g) => [g.key, g.rounds.length])).toEqual([['UNC Finley GC', 2]]);
    expect(groupRounds(list, 'course', 'unc').map((g) => g.rounds.length)).toEqual([2]);
    expect(groupRounds(list, 'month', 'unc').flatMap((g) => g.rounds)).toHaveLength(2);
  });
});

describe('Rounds route', () => {
  it('110801 is for players: a coach session renders nothing here (the Fairway page keeps the coach)', async () => {
    session.current = { userId: 'u1', coach: { id: 'c1' }, player: null };
    expect(await ClubhouseRoundsRoute()).toBeNull();
  });

  it('110801 a player without a team still sees their own rounds', async () => {
    session.current = { userId: 'u2', coach: null, player: { id: 'p1' } };
    teamOf.current = null;
    tables.current = { golf_rounds: { data: [] } };
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>{(await ClubhouseRoundsRoute())!}</ToastProvider>
      </LazyMotion>,
    );
    expect(screen.getByText('No rounds yet')).toBeTruthy();
  });

  it('110801 a team read that fails costs only the team clock: the rounds still show, and the failure is logged', async () => {
    session.current = { userId: 'u2', coach: null, player: { id: 'p1' } };
    teamOf.current = new Error('Clubhouse: the player team membership read failed');
    tables.current = { golf_rounds: { data: [] } };
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>{(await ClubhouseRoundsRoute())!}</ToastProvider>
      </LazyMotion>,
    );
    expect(screen.getByText('No rounds yet')).toBeTruthy();
    expect(logServer).toHaveBeenCalledWith('rounds', 'team', expect.any(Error));
    teamOf.current = null;
  });

  it('CH-11401 the route skeleton holds the page shape and says it is loading', async () => {
    render(<RoundsSkeleton />);
    await expectCode('CH-11401');
    expect(screen.getByRole('main', { name: 'Loading your rounds' }).getAttribute('aria-busy')).toBe('true');
  });

  it('CH-11401 the skeleton keeps the page’s own words and boxes: the title, New round, the masthead, and the first month under its head', () => {
    render(<RoundsSkeleton />);
    const page = code('CH-11401')!;
    expect(screen.getByRole('heading', { level: 1, name: 'Rounds' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'New round' })).toBeTruthy();
    expect(page.querySelector('.ch-rf .ch-rd-par')).not.toBeNull();
    expect(page.querySelector('.ch-rd-grp > .ch-rd-grp__band + .ch-rd-book')).not.toBeNull();
    // Nothing in the list can be used before it is there.
    expect(page.querySelector('.ch-rd-list')!.hasAttribute('inert')).toBe(true);
  });

  it('CH-11401 the skeleton stands by course when the list last did', () => {
    window.sessionStorage.clear();
    show(PREVIEW_ROUNDS);
    fireEvent.click(screen.getByRole('radio', { name: 'By course' }));
    cleanup();
    render(<RoundsSkeleton />);
    expect(document.querySelector<HTMLElement>('.ch-rd-tools [aria-checked="true"]')!.textContent).toBe('By course');
    cleanup();
    show(PREVIEW_ROUNDS);
    cleanup();
    render(<RoundsSkeleton />);
    expect(document.querySelector<HTMLElement>('.ch-rd-tools [aria-checked="true"]')!.textContent).toBe('By month');
  });

  it('CH-11401 the skeleton leaves room for a round in progress only when it is told to', () => {
    const { rerender } = render(<RoundsSkeleton idle={false} />);
    expect(document.querySelector('.ch-rd-sk-unf')).not.toBeNull();
    rerender(<RoundsSkeleton idle />);
    expect(document.querySelector('.ch-rd-sk-unf')).toBeNull();
  });

  it('the fixture in progress is the board’s: Finley GC, Blue, holes 1 to 3', () => {
    expect(PREVIEW_UNFINISHED.played.map((h) => h.score)).toEqual([4, 6, 3]);
  });
});
