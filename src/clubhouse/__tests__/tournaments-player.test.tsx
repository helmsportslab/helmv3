import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../preview/fixtures-tournaments';
import { PlayerEvent } from '../screens/tournaments/PlayerEvent';
import { LIVE_REFRESH_MS } from '../screens/tournaments/live-refresh';
import { formatToPar, inDays, teamToday } from '../screens/tournaments/format';
import type { ChTourLoad, ChTourPlayerData } from '../screens/tournaments/types';

const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/golf/dashboard/tournaments', useRouter: () => ({ refresh: nav.refresh, push: nav.push, replace: vi.fn() }) }));
const reflect = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/tournaments-player', () => ({ saveTournamentReflection: reflect }));
const hole = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/tournaments-holes', () => ({ saveTournamentHole: hole }));
import './dialog-polyfill';
const toast = vi.hoisted(() => vi.fn());
vi.mock('../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../ui/Toast')>()), useToast: () => toast, useDelayedToast: () => () => () => {} }));

beforeEach(() => {
  for (const m of [nav.refresh, nav.push, reflect, toast, hole]) m.mockReset();
});
afterEach(cleanup);

/**
 * The player’s Tournaments (P016, 5.11). Catalog: CH-16201 and CH-16401 (page states), CH-16290 (the events didn’t load),
 * CH-16291 (the coach’s notes didn’t load), CH-16292 (the reflection didn’t load), CH-16390 (no tournaments yet), CH-16391
 * (no rounds set yet), CH-16296 (the trip didn’t load), CH-16297 (the card didn’t load), CH-16092 (the reflection fails to save). CH-16393 (the team’s result
 * promised here) is retired: the page has no Team results section. The fixture is Jonah: the list, and Oakmont (played, a
 * shared note, a saved reflection).
 */
const fx = tourFixture('ready').player;
const oakmont = fx.events.e33!;
const draw = (d: ChTourPlayerData, opts: { phone?: boolean; load?: ChTourLoad } = {}) => render(<PlayerEvent data={d} load={opts.load ?? 'ready'} phone={opts.phone ?? false} />).container;
const unwritten = (d: ChTourPlayerData): ChTourPlayerData => ({ ...d, event: { ...d.event!, reflection: { state: 'unwritten', body: '', updatedAt: null } } });

describe('PlayerEvent, the list', () => {
  // The list's own links; My scoring's chart opens the played events too.
  const links = (c: HTMLElement) => [...c.querySelectorAll<HTMLAnchorElement>('a[href^="/golf/dashboard/tournaments/"]')].filter((a) => !a.closest('#ch-tour-pl-score, .ch-tour-par'));
  const coming = fx.list.list.filter((x) => x.status !== 'complete');
  const played = fx.list.list.filter((x) => x.status === 'complete');

  it('lists the season’s events, coming up first, each a link to its event', () => {
    const c = draw(fx.list);
    expect(c.querySelector('[data-ch-tour-view="player"] h1')?.textContent).toBe('Tournaments');
    expect(links(c).map((a) => a.getAttribute('href'))).toEqual(fx.list.list.map((x) => `/golf/dashboard/tournaments/${x.eventId}`));
    // Teammates and the team are not on the player’s list: no place, no counting.
    expect(c.textContent).not.toMatch(/counted|dropped/i);
  });

  it.each([true, false])('shows one season under Played, the newest first, and the picker opens last season’s (phone %s)', (phone) => {
    const old = { ...played[0]!, eventId: 'old', name: 'Spring Classic', startDate: '2025-10-04', endDate: '2025-10-05' };
    const c = draw({ ...fx.list, list: [...fx.list.list, old] }, { phone });
    const sec = within(c.querySelector('#ch-tour-pl-played-t')!.closest('section')!);
    const pick = sec.getByRole('combobox', { name: 'Season' });
    expect([...pick.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['2026–27', '2025–26']);
    expect(sec.queryByText('Spring Classic')).toBeNull();
    fireEvent.change(pick, { target: { value: '2025–26' } });
    expect(sec.getByText('Spring Classic')).toBeTruthy();
    expect(sec.queryByText(played[0]!.name)).toBeNull();
    cleanup();
    // One season needs no picker.
    expect(within(draw(fx.list, { phone })).queryByRole('combobox', { name: 'Season' })).toBeNull();
  });

  it('draws the next event as the one green card: where, when, how far off, and each day with its first tee', () => {
    const c = draw(fx.list);
    const next = coming[0]!;
    const card = c.querySelector('.ch-tour-pl-next')!;
    expect(c.querySelectorAll('.ch-feat')).toHaveLength(1);
    expect(card).toHaveAttribute('href', `/golf/dashboard/tournaments/${next.eventId}`);
    // The link's name is what the card says (no label over it), so the days and tee times are read too.
    expect(card).not.toHaveAttribute('aria-label');
    expect(card.querySelector('.ch-feat__title')?.textContent).toBe(next.name);
    expect(card.querySelector('.ch-feat__kicker')?.textContent).toContain(next.courseName);
    expect(card.querySelector('.ch-feat__chip')?.textContent).toBe(inDays(teamToday(fx.list.now, fx.list.team.timezone), next.startDate));
    const days = card.querySelectorAll('.ch-tour-pl-next__day');
    expect(days).toHaveLength(next.days.length);
    expect(days[0]?.textContent).toMatch(/^Round 1.*First group \d{1,2}:\d{2} [AP]M ET$/);
    // The rest of the calendar follows it, a row an event.
    expect(c.querySelectorAll('.ch-tour-pl-later .ch-lgr__row')).toHaveLength(coming.length - 1);
    cleanup();
    // A day with no tee time says so, and an event with no days yet says that instead of an empty card.
    const noTee = draw({ ...fx.list, list: fx.list.list.map((x) => (x === next ? { ...x, days: x.days.map((d) => ({ ...d, firstTeeAt: null })) } : x)) });
    expect(noTee.querySelector('.ch-tour-pl-next__day')?.textContent).toContain('Tee time not set');
    cleanup();
    const noDays = draw({ ...fx.list, list: fx.list.list.map((x) => (x === next ? { ...x, days: [] } : x)) });
    expect(noDays.querySelector('.ch-tour-pl-next')?.textContent).toContain('Your coach hasn’t added the days yet.');
  });

  it('desktop: the events played are a table of the player’s own numbers, a column a round, then the total and the to-par', () => {
    const c = draw(fx.list);
    expect(c.querySelector('.ch-tour-pl-body--list')?.classList.contains('is-two')).toBe(true);
    const table = within(c).getByRole('table', { name: 'Events played' });
    const rounds = Math.max(...played.map((x) => x.days.length));
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Event', ...Array.from({ length: rounds }, (_, i) => `R${i + 1}`), 'Total', 'To par', 'Open']);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(played.length);
    const first = played[0]!;
    const cells = within(rows[0]!).getAllByRole('cell').map((x) => x.textContent);
    expect(cells[0]).toContain(first.name);
    expect(cells.slice(1, 1 + first.days.length)).toEqual(first.mine!.scores.map((r) => String(r.total)));
    expect(cells[1 + rounds]).toBe(String(first.mine!.total));
    expect(cells[2 + rounds]).toBe(formatToPar(first.mine!.toPar));
    // The total is the rounds added up, and the to-par theirs against par: nothing of the team's.
    expect(first.mine!.scores.reduce((sum, r) => sum + (r.total ?? 0), 0)).toBe(first.mine!.total);
  });

  it('desktop: a round the player has no score for is a dash, and an event with none of theirs shows no total', () => {
    const first = played[0]!;
    const gap = { ...first, mine: { ...first.mine!, scores: first.mine!.scores.map((r, i) => (i === 1 ? { ...r, total: null, toPar: null } : r)) } };
    const c = draw({ ...fx.list, list: fx.list.list.map((x) => (x === first ? gap : x === played[1] ? { ...x, mine: null } : x)) });
    const rows = within(within(c).getByRole('table', { name: 'Events played' })).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getAllByRole('cell')[2]?.textContent).toBe('—No score');
    expect(within(rows[1]!).getAllByRole('cell').slice(1, -1).every((x) => x.textContent === '—No score')).toBe(true);
  });

  it('phone: the card stands on the canvas, and a played row gives the total and the to-par over the rounds played', () => {
    const c = draw(fx.list, { phone: true });
    expect(c.querySelector('.ch-sec .ch-tour-pl-next')).toBeNull();
    expect(c.querySelector('.ch-tour-pl-next')).not.toBeNull();
    expect(c.querySelector('[role="table"]')).toBeNull();
    const rows = c.querySelectorAll('.ch-tour-pl-row');
    expect(rows).toHaveLength(played.length);
    const first = played[0]!;
    expect(rows[0]?.querySelector('.ch-tour-pl-row__r')?.textContent).toBe(`${first.mine!.total} · ${formatToPar(first.mine!.toPar)}${first.mine!.rounds} rounds`);
    // Where and when are separate facts, so the line wraps between them and never onto a lone dot.
    expect([...rows[0]!.querySelectorAll('.ch-tour-pl-bits > span > span')].map((x) => x.textContent)).toEqual([expect.stringMatching(/^[A-Z][a-z]{2} \d/), first.courseName]);
    expect(links(c)).toHaveLength(fx.list.list.length);
  });

  it('with only one of the two to show, the list keeps one column', () => {
    expect(draw({ ...fx.list, list: coming }).querySelector('.ch-tour-pl-body--list')?.classList.contains('is-two')).toBe(false);
    cleanup();
    const c = draw({ ...fx.list, list: played });
    expect(c.querySelector('.ch-tour-pl-body--list')?.classList.contains('is-two')).toBe(false);
    expect(c.querySelector('.ch-feat')).toBeNull();
  });

  it('an event past its last day that nobody closed waits under Played as not final yet (TRN-C36)', () => {
    const next = coming[0]!;
    const old = { ...next, eventId: 'old', name: 'September Shootout', startDate: '2026-09-20', endDate: '2026-09-21', status: 'live' as const, show: 'needs_closing' as const, mine: null };
    for (const phone of [false, true]) {
      const c = draw({ ...fx.list, list: [old, ...fx.list.list] }, { phone });
      expect(c.querySelector('.ch-tour-pl-next')?.textContent).toContain(next.name);
      const group = within(c).getByRole('region', { name: 'Played' });
      expect(within(group).getByRole('link', { name: /September Shootout/ })).toHaveAttribute('href', '/golf/dashboard/tournaments/old');
      expect(group.textContent).toContain('Not final yet');
      cleanup();
    }
  });

  it('shows the calendar’s tournaments the coach has not set up yet, never "No tournaments yet" (TRN-C35)', () => {
    const calendar = [
      { eventIds: ['c1', 'c2'], title: 'Fall Classic', first: '2026-10-26', last: '2026-10-27' },
      { eventIds: ['c3'], title: 'Winter Links', first: '2026-11-09', last: '2026-11-09' },
    ];
    for (const phone of [false, true]) {
      const c = draw({ ...fx.list, list: [], calendar }, { phone });
      expect(c.textContent).not.toContain('No tournaments yet');
      const group = within(c).getByRole('region', { name: 'On the calendar' });
      expect(within(group).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/golf/dashboard/calendar?event=c1', '/golf/dashboard/calendar?event=c3']);
      expect(group.textContent).toContain('Lineup and scores come when your coach sets it up.');
      cleanup();
    }
    const failed = draw({ ...fx.list, list: [], calendar: [], errors: { calendar: true } });
    expect(failed.querySelector('[data-ch-code="CH-16253"]')).not.toBeNull();
    expect(failed.textContent).not.toContain('No tournaments yet');
  });

  it('says there are no tournaments yet (CH-16390), never a failure', () => {
    const c = draw({ ...fx.list, list: [] });
    const empty = c.querySelector('[data-ch-code="CH-16390"]');
    expect(empty?.textContent).toContain('No tournaments yet');
    expect(c.querySelector('[data-ch-code="CH-16290"]')).toBeNull();
    // #2853: the page card, never the loose one-line variant, and one real next step.
    expect(empty?.classList.contains('ch-es--line')).toBe(false);
    expect(empty?.querySelector('a[href="/golf/dashboard/calendar"]')?.textContent).toContain('Open the calendar');
  });

  it('says the events did not load (CH-16290), never an empty list', () => {
    const c = draw({ ...fx.list, list: [], errors: { events: true } });
    expect(c.querySelector('[data-ch-code="CH-16290"]')?.textContent).toContain('The events didn’t load');
    expect(c.querySelector('[data-ch-code="CH-16390"]')).toBeNull();
  });
});

describe('PlayerEvent, an event', () => {
  it('shows the days, the player’s own score for each round, and what their coach shared', () => {
    const c = draw(oakmont);
    expect(c.querySelector('h1')?.textContent).toBe(oakmont.event!.event.name);
    const rounds = c.querySelectorAll('.ch-tour-pl-round');
    expect(rounds).toHaveLength(oakmont.event!.event.rounds.length);
    const own = oakmont.event!.event.playerRounds.filter((p) => p.playerId === oakmont.me.id && p.total != null);
    expect(own).toHaveLength(rounds.length);
    for (const p of own) expect(c.querySelector(`[data-ch-round="${p.roundNumber}"]`)?.textContent).toContain(String(p.total));
    expect(c.querySelector('.ch-tour-pl-note')?.textContent).toContain('Par 3 club selection');
  });

  it('has no Team results section (CH-16393 retired): the team’s result is the coach’s to read, final or not', () => {
    // Complete (every round final, the one case the old line promised results for) and still being played.
    for (const status of ['complete', 'live'] as const) {
      const c = draw({ ...oakmont, event: { ...oakmont.event!, event: { ...oakmont.event!.event, status } } });
      expect(c.querySelector('#ch-tour-pl-results')).toBeNull();
      expect(c.querySelector('[data-ch-code="CH-16393"]')).toBeNull();
      expect(within(c).queryByRole('heading', { name: 'Team results' })).toBeNull();
      expect(c.textContent).not.toMatch(/Team scores show here|on your coach’s page for now/);
      // The player's own rounds and their coach's notes are still drawn.
      expect(c.querySelectorAll('.ch-tour-pl-round')).toHaveLength(oakmont.event!.event.rounds.length);
      expect(c.querySelector('.ch-tour-pl-note')).not.toBeNull();
      cleanup();
    }
  });

  it('gives the player the host’s official results link when one is saved', () => {
    const c = draw(oakmont);
    expect(within(c).getByRole('link', { name: 'Official results' })).toHaveAttribute('href', oakmont.event!.event.resultsUrl);
    cleanup();
    const none = draw({ ...oakmont, event: { ...oakmont.event!, event: { ...oakmont.event!.event, resultsUrl: null } } });
    expect(within(none).queryByRole('link', { name: 'Official results' })).toBeNull();
  });

  it('draws the reveal when it is open to the player, and a plain line when it is not', () => {
    expect(draw(oakmont).querySelector('[data-ch-reveal]')?.getAttribute('data-ch-reveal')).not.toBe('closed');
    cleanup();
    const closed = draw({ ...oakmont, event: { ...oakmont.event!, reveal: null } });
    expect(closed.querySelector('[data-ch-reveal="closed"]')?.textContent).toMatch(/lineup/);
    expect(closed.querySelector('[data-ch-reveal="closed"]')?.textContent).toContain('Your spot isn’t shown here yet');
  });

  it('says, round by round, whether the player’s score counted (decided only when the round is final)', () => {
    const e = oakmont.event!;
    const reveal = { ...e.reveal!, status: 'lineup' as const, counting: [{ roundNumber: 1, state: 'counted' as const }, { roundNumber: 2, state: 'dropped' as const }, { roundNumber: 3, state: 'pending' as const }] };
    const c = draw({ ...oakmont, event: { ...e, reveal } });
    expect(c.querySelector('[data-ch-count-round="1"]')?.textContent).toContain('Your score counted');
    expect(c.querySelector('[data-ch-count-round="2"]')?.textContent).toContain('Your score did not count');
    expect(c.querySelector('[data-ch-count-round="3"]')?.textContent).toContain('Decided when the round is final');
    cleanup();
    const alt = draw({ ...oakmont, event: { ...e, reveal: { ...reveal, status: 'alternate', counting: [{ roundNumber: 1, state: 'not_playing' }] } } });
    expect(alt.querySelector('[data-ch-count-round]')).toBeNull();
    expect(alt.querySelector('[data-ch-reveal="alternate"]')?.textContent).toContain('You were the alternate and didn’t play');
  });

  it('an alternate at a finished event is told they didn’t play and is not asked for a reflection', () => {
    const e = oakmont.event!;
    const c = draw({ ...oakmont, event: { ...e, event: { ...e.event, playerRounds: [] }, reflection: null, reveal: { ...e.reveal!, status: 'alternate', counting: e.event.rounds.map((r) => ({ roundNumber: r.number, state: 'not_playing' as const })) } } });
    expect(c.textContent).toContain('You were the alternate and didn’t play');
    expect(c.textContent).not.toContain('Decided when the round is final');
    expect(c.querySelector('#ch-tour-pl-reflect')).toBeNull();
    expect(screen.queryByLabelText(/What went well/)).toBeNull();
  });

  it('a substitute sees the round they sat out as "Didn’t play", and when it locked is gone once the event has begun', () => {
    const e = oakmont.event!;
    const c = draw({ ...oakmont, event: { ...e, reveal: { ...e.reveal!, status: 'individual', slot: null, lockedAt: '2026-10-05T22:00:00Z', counting: [{ roundNumber: 1, state: 'not_playing' }, { roundNumber: 2, state: 'individual' }] } } });
    expect(c.querySelector('[data-ch-count-round="1"]')?.textContent).toContain('Didn’t play');
    expect(c.querySelector('[data-ch-reveal]')?.textContent).not.toMatch(/locked/i);
  });

  it('a shotgun round says so, with the zone', () => {
    const next = fx.list.list.find((x) => x.status !== 'complete')!;
    const c = draw({ ...fx.list, list: [{ ...next, days: [{ number: 1, date: next.startDate, startType: 'shotgun', firstTeeAt: `${next.startDate}T13:10:00Z` }] }] });
    expect(c.querySelector('.ch-tour-pl-next__day')?.textContent).toMatch(/Shotgun 9:10 AM ET$/);
  });

  it('says the spot did not load (CH-16293) instead of "not published"', () => {
    const c = draw({ ...oakmont, event: { ...oakmont.event!, reveal: null }, errors: { reveal: true } });
    expect(c.querySelector('[data-ch-code="CH-16293"]')?.textContent).toContain('Your spot didn’t load');
    expect(c.querySelector('[data-ch-reveal]')).toBeNull();
  });

  it('shows nothing about teammates or the team’s counting on a player’s page', () => {
    const c = draw({ ...oakmont, event: { ...oakmont.event!, reveal: null } });
    expect(c.textContent).not.toMatch(/Sofia|Ava Okafor|counted|dropped/);
  });

  it('leaves the coach’s notes out when there are none, and says when they did not load (CH-16291)', () => {
    const none = draw({ ...oakmont, event: { ...oakmont.event!, sharedNotes: [] } });
    expect(none.textContent).not.toContain('From your coach');
    cleanup();
    const failed = draw({ ...oakmont, event: { ...oakmont.event!, sharedNotes: [] }, errors: { notes: true } });
    expect(failed.querySelector('[data-ch-code="CH-16291"]')).not.toBeNull();
    cleanup();
    expect(draw(oakmont).textContent).toContain('From your coach');
  });

  it('CH-16296: says the trip did not load, never that there is none', () => {
    const c = draw({ ...oakmont, event: { ...oakmont.event!, trip: null }, errors: { trip: true } });
    expect(c.querySelector('[data-ch-code="CH-16296"]')?.textContent).toContain('Your trip didn’t load');
  });

  it('says no rounds are set (CH-16391)', () => {
    const c = draw({ ...oakmont, event: { ...oakmont.event!, event: { ...oakmont.event!.event, rounds: [] } } });
    expect(c.querySelector('[data-ch-code="CH-16391"]')).not.toBeNull();
  });
});

describe('PlayerEvent, an event still to come', () => {
  const ahead = fx.events.e34!;
  const card = (c: HTMLElement, id: string) => c.querySelector(`#${id}-t`)?.closest('.ch-tour-card') ?? null;
  const e = ahead.event!;
  const course = e.courses[0]!;
  const past = fx.list.list.find((x) => x.status === 'complete' && x.mine?.scores.length)!;

  it('opens on the time left and the course, and never the coach’s lineup deadline', () => {
    const c = draw(ahead);
    const strip = c.querySelector('[aria-label="Time to go"]')!;
    expect(strip.textContent).toContain('Days to go');
    expect(strip.textContent).toContain('Last round');
    expect(strip.textContent).not.toContain('Lineup locks');
    expect(card(c, 'ch-tour-desk-course')?.textContent).toContain(course.name);
  });

  it('draws the player’s earlier rounds on that course, and nothing when they have none', () => {
    expect(card(draw({ ...ahead, event: { ...e, past: [] } }), 'ch-tour-pl-here')).toBeNull();
    cleanup();
    const here = card(draw({ ...ahead, event: { ...e, past: [{ ...past, courseId: course.id }] } }), 'ch-tour-pl-here')!;
    const totals = past.mine!.scores.flatMap((x) => x.total ?? []);
    expect(here.textContent).toContain(`${totals.length} rounds`);
    expect(here.textContent).toContain(`${Math.min(...totals)}`);
    expect([...here.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([expect.stringContaining(past.eventId)]);
  });

  it('says so when those earlier rounds can’t be read', () => {
    expect(draw({ ...ahead, errors: { past: true } }).textContent).toContain('Your earlier rounds here didn’t load');
  });

  it('draws the card in hand hole by hole, colored against par, with the holes still to play bare', () => {
    const holes = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, strokes: [3, 4, 5, 6][i] ?? null }));
    const c = draw({ ...oakmont, event: { ...oakmont.event!, card: { roundEventId: 're-1', roundNumber: 1, date: '2026-11-12', holes } } });
    const marks = [...c.querySelectorAll('.ch-tour-holes.is-card i')].map((x) => x.getAttribute('data-d'));
    expect(marks.slice(0, 5)).toEqual(['under', 'par', 'bogey', 'worse', null]);
    expect(marks).toHaveLength(18);
    expect(c.textContent).toContain('Through 4 of 18');
    expect(c.textContent).toContain('14 holes to play');
  });

  it('once the event is played the page is the scores, with no countdown', () => {
    const c = draw(oakmont);
    expect(c.querySelector('[aria-label="Time to go"]')).toBeNull();
    expect(card(c, 'ch-tour-desk-course')).toBeNull();
  });
});

describe('PlayerEvent, their own card (hole by hole)', () => {
  const card = { roundEventId: 're-1', roundNumber: 1, date: '2026-11-12', holes: [1, 2, 3, 4].map((n) => ({ n, par: 4, strokes: n === 1 ? 4 : null })) };
  const withCard = (c: typeof card | null): ChTourPlayerData => ({ ...oakmont, event: { ...oakmont.event!, card: c } });

  it('offers the card for the round in play, with where they are, and nothing otherwise', () => {
    const c = draw(withCard(card));
    expect(c.querySelector('[data-ch-card]')?.textContent).toContain('Through 1 of 4');
    expect(screen.getByRole('button', { name: 'Continue your card' })).toBeInTheDocument();
    cleanup();
    expect(draw(withCard(null)).querySelector('[data-ch-card]')).toBeNull();
  });

  it('CH-16297: a card that did not load says so, and offers no scoring over holes it can’t see', () => {
    const c = draw({ ...withCard(null), errors: { card: true } });
    expect(c.querySelector('[data-ch-code="CH-16297"]')?.textContent).toContain('Your card didn’t load');
    expect(c.textContent).not.toContain('Nothing scored yet');
    expect(screen.queryByRole('button', { name: 'Score your round' })).toBeNull();
  });

  it('puts the card straight after their spot on a phone, before the days', () => {
    const c = draw(withCard(card), { phone: true });
    const order = [...c.querySelectorAll('[data-ch-reveal], [data-ch-card], [data-ch-round="1"]')].map((x) => Object.keys((x as HTMLElement).dataset)[0]);
    expect(order).toEqual(['chReveal', 'chCard', 'chRound']);
  });

  it('opens the hole sheet and saves their own hole for themselves (CH-16072 when it fails)', async () => {
    hole.mockResolvedValue({ success: true, data: { roundId: 'g1', thru: 2 } });
    draw(withCard(card));
    fireEvent.click(screen.getByRole('button', { name: 'Continue your card' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^4\s*Par$/ }));
    await waitFor(() => expect(hole).toHaveBeenCalledWith({ roundEventId: 're-1', playerId: oakmont.me.id, date: '2026-11-12', hole: 2, par: 4, strokes: 4 }));
    hole.mockResolvedValue({ success: false, error: 'Your coach has this round open. Ask them to score it or to clear it.', code: 'invalid' });
    fireEvent.click(within(dialog).getByRole('button', { name: /^5\s*Bogey$/ }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16072', title: 'Couldn’t save hole 3' })));
  });
});

describe('PlayerEvent, the reflection', () => {
  it('starts on what was saved, and Save reflection stays off until it changes', () => {
    draw(oakmont);
    expect(screen.getByLabelText(/What went well/)).toHaveValue(oakmont.event!.reflection!.body);
    expect(screen.getByRole('button', { name: 'Save reflection' })).toBeDisabled();
  });

  it('says a cancelled event is cancelled, and promises no lineup or reflection for it', () => {
    const ev = oakmont.event!;
    const event = { ...ev.event, cancelled: true, trust: 'live' as const, status: 'upcoming' as const, show: 'final' as const, playerRounds: [], rounds: ev.event.rounds.map((r) => ({ ...r, status: 'upcoming' as const, cancelled: 'calendar' as const })) };
    const c = draw({ ...oakmont, event: { ...ev, event, reveal: null, reflection: { state: 'unwritten', body: '', updatedAt: null }, sharedNotes: [], card: null } });
    expect(c.textContent).toContain('Cancelled');
    expect(c.textContent).not.toMatch(/Finished|isn’t published yet|You can write a reflection/);
  });

  it('re-reads while their round is being played, says when it can’t, and is quiet otherwise (TRN-C10)', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(<PlayerEvent data={oakmont} load="ready" phone={false} />);
      act(() => void vi.advanceTimersByTime(LIVE_REFRESH_MS * 2));
      expect(nav.refresh).not.toHaveBeenCalled();
      expect(document.querySelector('[data-ch-live-asof]')).toBeNull();
      const ev = oakmont.event!;
      const playing = { ...ev.event, rounds: ev.event.rounds.map((r, i) => (i === 0 ? { ...r, status: 'live' as const } : r)) };
      rerender(<PlayerEvent data={{ ...oakmont, event: { ...ev, event: playing } }} load="ready" phone={false} />);
      act(() => void vi.advanceTimersByTime(LIVE_REFRESH_MS + 1));
      expect(nav.refresh).toHaveBeenCalledTimes(1);
      act(() => void vi.advanceTimersByTime(LIVE_REFRESH_MS * 3));
      expect(document.querySelector('[data-ch-live-asof]')?.textContent).toContain('Can’t update, retrying');
    } finally {
      vi.useRealTimers();
    }
  });

  it('saves the typed text for this event through saveTournamentReflection, then re-reads', async () => {
    reflect.mockResolvedValue({ success: true, data: { savedAt: '2026-11-07T12:00:00Z' } });
    draw(unwritten(oakmont));
    fireEvent.change(screen.getByLabelText(/What went well/), { target: { value: '  Putting held up.  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save reflection' }));
    await waitFor(() => expect(reflect).toHaveBeenCalledWith(oakmont.event!.event.id, '  Putting held up.  '));
    await waitFor(() => expect(nav.refresh).toHaveBeenCalled());
    expect(screen.getByLabelText(/What went well/)).toHaveValue('Putting held up.');
    expect(screen.getByRole('button', { name: 'Save reflection' })).toBeDisabled();
  });

  it('stops at 2,000 characters and counts down near the end', () => {
    draw(unwritten(oakmont));
    const box = screen.getByLabelText(/What went well/);
    expect(box).toHaveAttribute('maxlength', '2000');
    fireEvent.change(box, { target: { value: 'a'.repeat(1500) } });
    expect(screen.queryByText(/ left$/)).toBeNull();
    fireEvent.change(box, { target: { value: 'a'.repeat(1900) } });
    expect(screen.getByText('100 characters left')).toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'a'.repeat(2000) } });
    expect(screen.getByRole('status')).toHaveTextContent('No characters left');
  });

  it('keeps what was typed and says why when the save is refused (CH-16092)', async () => {
    reflect.mockResolvedValue({ success: false, error: 'It didn’t save. Try again.', code: 'failed' });
    draw(unwritten(oakmont));
    fireEvent.change(screen.getByLabelText(/What went well/), { target: { value: 'Mine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save reflection' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-16092', title: 'Couldn’t save your reflection' })));
    expect(screen.getByLabelText(/What went well/)).toHaveValue('Mine');
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it('opens once the player has a score, and says what it waits on until then', () => {
    const e = unwritten(oakmont).event!;
    const coming = { ...e, event: { ...e.event, status: 'upcoming' as const, playerRounds: [], rounds: e.event.rounds.map((r) => ({ ...r, status: 'upcoming' as const })) } };
    const before = draw({ ...oakmont, event: coming });
    expect(before.textContent).toContain('once the first round has started');
    expect(screen.queryByLabelText(/What went well/)).toBeNull();
    cleanup();
    const playing = draw({ ...oakmont, event: { ...coming, event: { ...coming.event, status: 'live' as const, rounds: e.event.rounds.map((r, i) => ({ ...r, status: i ? ('upcoming' as const) : ('live' as const) })) } } });
    expect(playing.textContent).toContain('once your score is in');
    expect(screen.queryByLabelText(/What went well/)).toBeNull();
  });

  it('says the reflection did not load (CH-16292) instead of an empty box', () => {
    const c = draw({ ...oakmont, errors: { reflection: true } });
    expect(c.querySelector('[data-ch-code="CH-16292"]')).not.toBeNull();
    expect(screen.queryByLabelText(/What went well/)).toBeNull();
  });
});

describe.each([
  ['desktop', false],
  ['phone', true],
] as const)('PlayerEvent states, %s', (_, phone) => {
  it('draws the loading state busy (CH-16401) and the page failure (CH-16201), for the list and an event', () => {
    for (const d of [fx.list, oakmont]) {
      const loading = draw(d, { load: 'loading', phone }).querySelector('[data-ch-tour-view="player"]');
      expect(loading).toHaveAttribute('data-ch-code', 'CH-16401');
      expect(loading).toHaveAttribute('aria-busy', 'true');
      cleanup();
      expect(draw(d, { load: 'failed', phone }).querySelector('[data-ch-code="CH-16201"]')).toHaveAttribute('role', 'alert');
      cleanup();
    }
  });

  it('draws the event in one column with a back to the list', () => {
    const c = draw(oakmont, { phone });
    expect(c.querySelector('.ch-tour')?.classList.contains('is-phone')).toBe(phone);
    expect(within(c).queryAllByRole('link', { name: /Tournaments/ }).length + c.querySelectorAll('button').length).toBeGreaterThan(0);
  });
});

describe('PlayerEvent, the event’s trip (TRN-C19)', () => {
  it('a player on the event opens the same trip as the coach, from one row', () => {
    const c = draw(fx.events.e34!);
    expect(c.querySelector('[data-ctl="CTL-P016-164"]')).toHaveAttribute('href', '/golf/dashboard/team-hub?tab=travel&trip=it-pinehurst');
  });
});
