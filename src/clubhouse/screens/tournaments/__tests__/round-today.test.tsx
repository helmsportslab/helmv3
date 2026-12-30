import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    channel: () => {
      const ch = { on: () => ch, subscribe: () => ch };
      return ch;
    },
    removeChannel: vi.fn(),
  }),
}));

import { tourFixture } from '../../../preview/fixtures-tournaments';
import { EventDesk } from '../EventDesk';
import { TournamentsHome } from '../TournamentsHome';
import { roundToStart } from '../format';
import type { ChTourDeskSearch, ChTourEvent, ChTourHomeData } from '../types';
import '../../../__tests__/dialog-polyfill';

afterEach(cleanup);

/**
 * tournaments-01: on the morning of round 1 the event's one green button said "Edit lineup" and nothing on the page
 * opened the round, so a coach could not start it. On the day, with the lineup out, the button starts the round.
 */
const ready = tourFixture('ready');
const search: ChTourDeskSearch = { tab: 'overview', round: 'all', view: 'team', holes: 'to-par' };
const onTheDay = (e: ChTourEvent, status: 'published' | 'draft' = 'published', first: ChTourEvent['rounds'][number]['status'] = 'upcoming'): ChTourEvent => ({
  ...e,
  status: 'upcoming',
  mood: 'prep',
  show: 'today',
  close: null,
  lineup: { ...e.lineup, status },
  rounds: e.rounds.map((r, i) => ({ ...r, status: i === 0 ? first : 'upcoming' })),
});

describe('an event with a round today that has not started', () => {
  const desk = ready.desks.e33!;
  for (const phone of [false, true]) {
    it(`${phone ? 'phone' : 'desk'}: the event page starts round 1, and the lineup is still one step away`, () => {
      const track = { version: 1, entries: 1, cancelled: false, official: false, scored: false } as unknown as NonNullable<typeof desk.track>;
      render(<EventDesk data={{ ...desk, track: desk.track ?? track, event: onTheDay(desk.event) }} search={search} load="ready" phone={phone} />);
      expect(screen.getByRole('link', { name: 'Start round 1' }).getAttribute('href')).toBe(`/golf/dashboard/tournaments/${desk.event.id}/live?round=1`);
      if (phone) fireEvent.click(screen.getByRole('button', { name: 'Tournament actions' }));
      const lineup = screen.getByRole(phone ? 'menuitem' : 'link', { name: 'Manage lineup' });
      expect(lineup.getAttribute('href')).toBe(`/golf/dashboard/tournaments/${desk.event.id}/lineup`);
    });

    it(`${phone ? 'phone' : 'desk'}: the Tournaments page starts it too`, () => {
      const home = ready.home;
      const id = home.next!.eventId;
      const data: ChTourHomeData = { ...home, events: home.events.map((e) => (e.id === id ? onTheDay(e) : e)), next: { ...home.next!, action: 'start' } };
      const { container } = render(<TournamentsHome data={data} load="ready" phone={phone} />);
      const hero = container.querySelector('.ch-tour-home-feat') as HTMLElement;
      expect(within(hero).getByRole('link', { name: 'Start round 1' }).getAttribute('href')).toBe(`/golf/dashboard/tournaments/${id}/live?round=1`);
    });
  }

  it('starts the round that is next, resumes a delayed one, and waits for the lineup', () => {
    const e = onTheDay(desk.event);
    expect(roundToStart(e)).toEqual({ round: 1, resume: false });
    expect(roundToStart(onTheDay(desk.event, 'published', 'suspended'))).toEqual({ round: 1, resume: true });
    expect(roundToStart(onTheDay(desk.event, 'draft'))).toBeNull();
    expect(roundToStart({ ...e, show: 'upcoming' })).toBeNull();
    if (e.rounds.length > 1) expect(roundToStart(onTheDay(desk.event, 'published', 'final'))).toEqual({ round: 2, resume: false });
  });
});
