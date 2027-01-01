import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));

import type { ChCalEvent, ChCalPerson } from '../model';
import type { InspCtx } from '../inspector';
import { AroundIt, ClassesUnder, ClearToCome, Rounds, Series, Soon, WeekLoad } from '../panel-widgets';
import { loadOf } from '../panel-model';

afterEach(cleanup);
const DAY = '2026-10-14';
const ev = (over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id: 'e', type: 'practice', title: 'Short game', date: DAY, start: 15.5, end: 17, allDay: false, location: null, notes: null, recurring: null, people: ['ava', 'eli'],
  rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: null, startIso: `${DAY}T19:30:00Z`, span: null, ...over,
});
const people = new Map<string, ChCalPerson>([['ava', { id: 'ava', name: 'Ava Brooks', year: 'Jr' }], ['eli', { id: 'eli', name: 'Eli Brandt', year: 'So' }]]);
const go = vi.fn();
const ctx = (over: Partial<InspCtx> = {}) => ({ role: 'coach', viewerPlayerId: null, now: { date: DAY, hour: 14 }, range: { from: '2026-10-01', to: '2026-10-31' }, people, events: [], classTerms: {}, go, ...over }) as unknown as InspCtx;
const nameOf = (id: string) => people.get(id)!.name.split(' ')[0]!;

describe('the panel’s widgets', () => {
  it('a neighbour opens its own event', () => {
    const next = ev({ id: 'z', title: 'Parent call', start: 18, end: 18.5 });
    render(<AroundIt e={ev()} ctx={ctx({ events: [ev(), next] })} />);
    fireEvent.click(screen.getByRole('button', { name: /After.*Parent call.*1 h gap/ }));
    expect(go).toHaveBeenLastCalledWith({ kind: 'event', id: 'z', date: DAY });
  });
  it('a player whose classes didn’t load isn’t told the day is clear', () => {
    render(<AroundIt e={ev()} ctx={ctx({ role: 'player', events: [ev()], classTerms: null })} />);
    expect(screen.queryByText('Nothing else of yours that day.')).toBeNull();
    expect(screen.getByText(/classes didn’t load/)).toBeTruthy();
  });
  it('nobody’s schedule known: no count of who is free', () => {
    const { container } = render(<ClearToCome e={ev()} ctx={ctx({ events: [ev()] })} terms={{}} nameOf={nameOf} told={false} />);
    expect(container.innerHTML).toBe('');
  });
  it('classes that didn’t load are said, not read as free', () => {
    render(<ClearToCome e={ev()} ctx={ctx({ events: [ev()] })} terms={null} nameOf={nameOf} told={false} />);
    expect(screen.getByText(/with no other team event then/)).toBeTruthy();
    expect(screen.getByText(/didn’t load/)).toBeTruthy();
  });
  it('a player reads only their own classes under an event', () => {
    const day = ev({ allDay: true, start: null, end: null, type: 'tournament' });
    const c = (id: string, owner: string) => ev({ id, type: 'class', title: id, owner, start: 9, end: 10, people: [owner] });
    render(<ClassesUnder e={day} ctx={ctx({ role: 'player', viewerPlayerId: 'ava', events: [c('STAT', 'ava'), c('BIOL', 'eli')] })} nameOf={nameOf} />);
    expect(screen.getByText('Classes you’d miss')).toBeTruthy();
    expect(screen.getByText(/STAT/)).toBeTruthy();
    expect(screen.queryByText(/BIOL/)).toBeNull();
  });
  it('rounds and series dates open, and this one is marked', () => {
    const r = (id: string, roundNo: number, date: string) => ev({ id, date, type: 'tournament', round: { tournamentId: 't', roundNo, roundsCount: 2 } as ChCalEvent['round'] });
    const rs = [r('a', 1, DAY), r('b', 2, '2026-10-15')];
    const { container } = render(<Rounds e={rs[0]!} ctx={ctx({ events: rs })} />);
    expect(container.querySelector('[aria-current="true"]')?.textContent).toContain('R1');
    fireEvent.click(screen.getByRole('button', { name: /R2 Thu 15/ }));
    expect(go).toHaveBeenLastCalledWith({ kind: 'event', id: 'b', date: '2026-10-15' });
    cleanup();
    const s = [ev({ seriesId: 's' }), ev({ id: 'n', seriesId: 's', date: '2026-10-21', cancelled: true })];
    render(<Series e={s[0]!} ctx={ctx({ events: s })} />);
    expect(screen.getByRole('button', { name: /Wed 21.*cancelled/ })).toBeTruthy();
  });
  it('the plate says how soon, with what matters beside it', () => {
    render(<Soon e={ev()} now={{ date: DAY, hour: 15 }} beside="1 of 2 accepted" />);
    expect(screen.getByText('In 30 min')).toBeTruthy();
    expect(screen.getByText('1 of 2 accepted')).toBeTruthy();
  });
  it('a day in the week strip says what it holds and sets the date', () => {
    const pick = vi.fn();
    render(<WeekLoad days={loadOf([ev()], [DAY, '2026-10-15'])} chosen="2026-10-15" onPick={pick} label="Days of that week" />);
    expect(screen.getByRole('button', { pressed: true }).getAttribute('aria-label')).toBe('Thu 15, Nothing on');
    fireEvent.click(screen.getByRole('button', { name: /Wed 14, 1 event, Short game 3:30/ }));
    expect(pick).toHaveBeenCalledWith(DAY);
  });
});
