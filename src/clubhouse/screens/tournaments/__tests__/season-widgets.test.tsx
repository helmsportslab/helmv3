// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { FieldCard, HolesCard, LineupCard, RoundsCard } from '../DeskWidgets';
import { Review } from '../Review';
import { MyScoring, SeasonAgainstField, SeasonCarry, SeasonScoring, TeamsWeMeet } from '../SeasonWidgets';
import { PlayerEvent } from '../PlayerEvent';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/tournaments', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/app/golf/actions/tournaments-player', () => ({ saveTournamentReflection: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-holes', () => ({ saveTournamentHole: vi.fn() }));
afterEach(cleanup);

const { home, player, history } = tourFixture('ready');
const season = { events: home.events, seasonId: '2026-27', current: true, phone: false };
const oakmont = home.events.find((e) => e.id === 'e33')!;

describe('the season’s widgets open what is behind them', () => {
  it('each bar opens its event and says its figure', () => {
    render(<SeasonScoring {...season} />);
    expect(screen.getByRole('link', { name: 'Oakmont Fall Classic: −2.0 a round over 3 rounds' }).getAttribute('href')).toBe('/golf/dashboard/tournaments/e33');
  });
  it('a player opens the comparison of their tournaments and qualifiers', () => {
    render(<SeasonCarry {...season} players={home.players} />);
    const href = decodeURIComponent(screen.getByRole('link', { name: /^Jonah Okafor: 4 of 9 rounds counted/ }).getAttribute('href')!);
    expect(href).toContain('p:jonah');
    expect(href).toMatch(/ctx:events.*ctx:qual/);
  });
  it('nothing is drawn with nothing behind it', () => {
    const c = render(
      <>
        <SeasonScoring {...season} events={[]} />
        <SeasonCarry {...season} events={[]} players={home.players} />
        <SeasonAgainstField {...season} events={[]} />
        <TeamsWeMeet data={{ ...history, headToHead: [] }} />
        <RoundsCard event={{ ...oakmont, team: { rounds: [], result: null } }} to={() => '#'} phone={false} />
        <HolesCard event={oakmont} ledger={null} to="#" />
        <FieldCard event={{ ...oakmont, field: null, finish: null }} />
      </>,
    ).container;
    expect(c.innerHTML).toBe('');
  });
  it('shows the teams past the sixth when asked', () => {
    render(<TeamsWeMeet data={history} />);
    expect(screen.getAllByRole('link')).toHaveLength(6);
    const more = screen.getByRole('button', { name: `Show all ${history.headToHead.length}` });
    fireEvent.click(more);
    expect(screen.getAllByRole('link')).toHaveLength(history.headToHead.length);
    expect(more.getAttribute('aria-expanded')).toBe('true');
  });
});

describe('the event’s own widgets', () => {
  it('says the strokes to the winner and marks our row', () => {
    render(<FieldCard event={oakmont} />);
    expect(screen.getByText(/^7 strokes behind Harbor State/)).toBeTruthy();
    expect(document.querySelector('[aria-current]')!.textContent).toContain('858');
  });
  it('with no field entered, offers to add it only to a coach who can', () => {
    const add = vi.fn();
    const none = { ...oakmont, field: null, finish: null };
    render(<FieldCard event={none} onAdd={add} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add the field' }));
    expect(add).toHaveBeenCalledOnce();
  });
  it('a round opens who counted in it', () => {
    render(<RoundsCard event={oakmont} phone={false} to={(n) => `/x?round=${n}`} />);
    expect(screen.getByRole('link', { name: /^Round 2: 286, −2/ }).getAttribute('href')).toBe('/x?round=2');
  });
  it('a locked lineup has no key to change it, and its open spots say so', () => {
    const e = { ...oakmont, entries: oakmont.entries.filter((x) => x.slot !== 5), lineup: { ...oakmont.lineup, status: 'locked' as const } };
    render(<LineupCard event={e} players={home.players} timezone="America/New_York" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getAllByText('Open spot')).toHaveLength(1);
  });
  it('the review reads from the scores when nobody has written one', () => {
    const { review } = tourFixture('ready');
    render(<Review data={{ ...review, review: { ...review.review!, layers: [] } }} load="ready" phone={false} />);
    const card = document.querySelector<HTMLElement>('[aria-labelledby="ch-tour-rev-layers-t"], #ch-tour-rev-layers')!;
    expect(within(document.body).getByRole('link', { name: /Low round/ }).getAttribute('href')).toMatch(/round=3/);
    expect(card?.textContent ?? document.body.textContent).not.toContain('Possible reason');
  });
});

describe('a player sees only their own golf', () => {
  it('reads their own scores in My scoring', () => {
    render(<MyScoring rows={player.list.list} beforeName="2025–26" before={[]} season="2026–27" phone={false} />);
    expect(screen.getByRole('link', { name: 'Oakmont Fall Classic: round 1, 75, +3; round 2, 76, +4; round 3, 69, −3' })).toBeTruthy();
  });
  it('never draws a teammate’s round on an event, whatever the page is handed', () => {
    const own = player.events.e33!;
    const data = { ...own, event: { ...own.event!, event: { ...oakmont } } };
    const c = render(<PlayerEvent data={data} load="ready" phone={false} />).container;
    expect([...c.querySelectorAll('.ch-tour-par__bar > b')].map((x) => x.textContent)).toEqual(['+3', '+4', '−3']);
    expect(c.querySelector('[data-ch-round="1"]')!.textContent).toContain('75');
  });
});
