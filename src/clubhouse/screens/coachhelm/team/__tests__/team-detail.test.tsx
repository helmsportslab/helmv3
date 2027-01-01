import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));

import type { ChBriefGoalPlayer, ChCoachBrief } from '../../../../data/coachhelm-coach-brief-shape';
import type { ChTeamPlayer } from '../../../../data/coachhelm-team-shape';
import { PREVIEW_TEAM_BOARD } from '../../../../preview/fixtures-coachhelm-team';
import { RecordCard, RosterCard, WorkingCard } from '../Cards';
import { CheckMarks, GoalsPart, LeakLine, PlayerGlance, SpotFigures, SpotMoving, ThemesContext, WeekFoot, RosterFigures } from '../Detail';
import { ticksOf } from '../Huddle';
import { Inspector } from '../Inspector';
import { ReadRow } from '../parts';
import { SpotCard } from '../SpotCard';

/** The board's added detail (owner, 1 Jan 2027): every line is a figure the board already loads, and every way on lands where it says. */

const list = PREVIEW_TEAM_BOARD.players.list;
const by = (first: string) => list.find((p) => p.first === first)!;
const brief = (PREVIEW_TEAM_BOARD.brief as { status: 'ok'; value: ChCoachBrief }).value;
const withApproach = (p: ChTeamPlayer, strokes: number | null, early = false): ChTeamPlayer => ({ ...p, early, legs: { ...p.legs, approach: { ...p.legs.approach, strokes } } });
afterEach(cleanup);

describe('the hole’s answer', () => {
  it('counts who is behind Tour and starts with the furthest back', () => {
    const go = vi.fn();
    render(<LeakLine station="approach" team={-0.3} players={list} onPlayer={go} />);
    expect(screen.getByText('Approach costs the most')).toBeTruthy();
    expect(screen.getByText(/4 of 6 players behind Tour/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Start with Jonah/ }));
    expect(go).toHaveBeenCalledWith(by('Jonah').id);
  });
  it('prefers a player with enough rounds, and names nobody when nobody is behind', () => {
    const early = withApproach(by('Theo'), -3, true);
    const firm = withApproach(by('Eli'), -0.4);
    const { unmount } = render(<LeakLine station="approach" team={-1} players={[early, firm]} onPlayer={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Start with Eli/ })).toBeTruthy();
    unmount();
    // −0.04 prints as 0.0, so it isn't behind.
    render(<LeakLine station="approach" team={0} players={[withApproach(by('Eli'), -0.04)]} onPlayer={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/0 of 1 player behind Tour/)).toBeTruthy();
  });
});

describe('a spot’s figures and movement', () => {
  it('gives the count and the two ends, and nothing for one player', () => {
    const { container, unmount } = render(<SpotFigures players={list} station="approach" />);
    expect([...container.querySelectorAll('.ch-br-fig__v, .ch-br-fig__ctx')].map((n) => n.textContent)).toEqual(['4 of 6', 'players', '−1.2', 'Jonah', '+0.5', 'Sofia']);
    unmount();
    expect(render(<SpotFigures players={[by('Jonah')]} station="approach" />).container.innerHTML).toBe('');
  });
  const moving = (value: { byPlayer: never; pending: boolean } | { byPlayer: null; pending: boolean }, station: 'approach' | 'putting' | 'tee' = 'approach', go = vi.fn()) =>
    render(
      <ThemesContext.Provider value={value}>
        <SpotMoving players={list} station={station} onPlayer={go} />
      </ThemesContext.Provider>,
    );
  const themes = { byPlayer: (PREVIEW_TEAM_BOARD.themes as unknown as { value: never }).value, pending: false };
  it('lists who slipped before who improved, and opens that player', () => {
    const go = vi.fn();
    moving(themes, 'approach', go);
    const rows = screen.getAllByRole('button');
    expect(rows.map((r) => r.querySelector('b')!.textContent)).toEqual(['Jonah is slipping', 'Ava is improving']);
    expect(rows[0]!.textContent).toContain('Strokes gained averaged −1.6 a round');
    fireEvent.click(rows[1]!);
    expect(go).toHaveBeenCalledWith(by('Ava').id);
  });
  it('tells no clear change from too few rounds, holds its place while it loads, and stays away when the read failed', () => {
    moving(themes, 'putting');
    expect(screen.getByText(/Nobody has clearly moved here/)).toBeTruthy();
    cleanup();
    moving(themes, 'tee');
    expect(screen.getByText(/once players have enough rounds to compare/)).toBeTruthy();
    cleanup();
    expect(moving({ byPlayer: null, pending: true }).container.querySelector('[aria-busy="true"]')).not.toBeNull();
    cleanup();
    expect(moving({ byPlayer: null, pending: false }).container.innerHTML).toBe('');
  });
});

it('a trend that did not come back is said, never read as no change', () => {
  const at = (byPlayer: unknown) =>
    render(
      <ThemesContext.Provider value={{ byPlayer: byPlayer as never, pending: false }}>
        <SpotMoving players={list} station="approach" onPlayer={vi.fn()} />
      </ThemesContext.Provider>,
    );
  at({});
  expect(screen.getByText('6 players’ trends didn’t load.')).toBeTruthy();
  cleanup();
  const { [by('Eli').id]: _gone, ...rest } = (PREVIEW_TEAM_BOARD.themes as unknown as { value: Record<string, unknown> }).value;
  at(rest);
  expect(screen.getByText('Jonah is slipping')).toBeTruthy();
  expect(screen.getByText('1 player’s trend didn’t load.')).toBeTruthy();
});

it('two players who share a first name are told apart wherever a line names one', () => {
  const two = [{ ...withApproach(by('Jonah'), -2), name: 'Sam Lee', first: 'Sam' }, { ...withApproach(by('Eli'), -1), name: 'Sam Ortiz', first: 'Sam' }];
  const { container } = render(
    <>
      <LeakLine station="approach" team={-1.5} players={two} onPlayer={vi.fn()} />
      <SpotFigures players={two} station="approach" />
    </>,
  );
  expect(screen.getByRole('button', { name: /Start with Sam L\./ })).toBeTruthy();
  expect(container.textContent).toContain('Sam O.');
});

it('an item opened from inside the panel starts at its own heading, and closing goes back to the first opener', () => {
  const panel = (at: string | undefined, name: string) => (
    <>
      <button type="button">opener</button>
      <Inspector open={!!at} at={at} onClose={vi.fn()} label={name}>
        <h3>{name}</h3>
      </Inspector>
    </>
  );
  const { rerender } = render(panel(undefined, 'Jonah'));
  const opener = screen.getByText('opener');
  opener.focus();
  rerender(panel('player:1', 'Jonah'));
  const box = document.querySelector('.insp')!;
  box.scrollTop = 200;
  rerender(panel('read:9', 'Lag putts'));
  expect(box.scrollTop).toBe(0);
  expect(document.activeElement?.textContent).toBe('Lag putts');
  rerender(panel(undefined, 'Lag putts'));
  expect(document.activeElement).toBe(opener);
});

describe('a crowded spot', () => {
  const eli = by('Eli');
  const read = eli.reads.needs.find((r) => r.week?.title)!;
  const approach = PREVIEW_TEAM_BOARD.players.list.flatMap((p) => p.reads.needs).find((r) => r.title === 'Long approaches finish short-right') ?? read;
  const many = { ...PREVIEW_TEAM_BOARD, players: { error: false, list: [{ ...eli, reads: { needs: Array.from({ length: 6 }, (_, i) => ({ ...approach, id: `x${i}` })), working: [] } }] }, patterns: { ...PREVIEW_TEAM_BOARD.patterns!, rows: PREVIEW_TEAM_BOARD.patterns!.rows.filter((r) => r.area === 'approach').flatMap((r) => [0, 1, 2].map((i) => ({ ...r, id: `${r.id}-${i}`, next: 'Recommended: have the player call the number' }))) } };
  it('opens with four reads and two patterns, then all of each', () => {
    const props = { onRead: vi.fn(), onPlayer: vi.fn() };
    const { container } = render(<SpotCard data={many} station="approach" {...props} />);
    const count = (s: string) => container.querySelectorAll(s).length;
    expect([count('.spl-r > .rds .rd'), count('.pat')]).toEqual([4, 2]);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 6 reads' }));
    fireEvent.click(screen.getByRole('button', { name: /^Show all \d shared patterns$/ }));
    expect([count('.spl-r > .rds .rd'), count('.pat')]).toEqual([6, many.patterns.rows.length]);
    expect(container.querySelector('.pat')!.textContent).toContain('Common step: Have the player call the number');
    fireEvent.click(screen.getAllByRole('button', { name: 'Show fewer' })[0]!);
    expect(count('.spl-r > .rds .rd')).toBe(4);
  });
});

describe('this week, goals and the record', () => {
  it('names what cleared and for whom, and counts the rest on the way to the brief', () => {
    const { unmount } = render(<WeekFoot brief={brief} />);
    expect(screen.getByText('Three-putts from 30 feet and out')).toBeTruthy();
    expect(screen.getByText('Sofia Alvarez')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the Monday brief' }).getAttribute('href')).toContain('/golf/dashboard/coachhelm');
    unmount();
    render(<WeekFoot brief={{ ...brief, cleared: ['A · 1', 'B · 2', 'C · 3', 'D · 4', 'E · 5'] }} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('link', { name: '2 more in the Monday brief' })).toBeTruthy();
  });
  it('shows three players’ goals and the rest on asking', () => {
    const goal = (n: number): ChBriefGoalPlayer => ({ ...brief.goals[0]!, id: `p${n}`, name: `P${n} Last`, goals: [{ ...brief.goals[0]!.goals[0]!, id: `g${n}` }] });
    const go = vi.fn();
    render(<GoalsPart goals={[1, 2, 3, 4].map(goal)} none={null} onPlayer={go} />);
    expect(screen.queryByText(/P4 ·/)).toBeNull();
    const more = screen.getByRole('button', { name: 'Show all 4 players’ goals' });
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('button', { name: /P4 ·/ }));
    expect(go).toHaveBeenCalledWith('p4');
  });
  it('a working row opens its player and a proposed one its read', () => {
    const onPlayer = vi.fn();
    const onRead = vi.fn();
    const eli = by('Eli');
    const read = eli.reads.needs[0]!;
    render(<WorkingCard working={brief.working} proposed={[{ player: eli, read }]} failed={false} onPlayer={onPlayer} onRead={onRead} />);
    fireEvent.click(screen.getByRole('button', { name: /^Jonah · / }));
    expect(onPlayer).toHaveBeenCalledWith(by('Jonah').id);
    fireEvent.click(screen.getByRole('button', { name: /^Eli · / }));
    expect(onRead).toHaveBeenCalledWith(read.id);
  });
  it('draws one mark a check, hollow when it was wrong, and none past sixty', () => {
    const { container, unmount } = render(<CheckMarks right={38} of={42} />);
    expect(container.querySelectorAll('i')).toHaveLength(42);
    expect(container.querySelectorAll('i.is-wrong')).toHaveLength(4);
    unmount();
    expect(render(<CheckMarks right={60} of={61} />).container.innerHTML).toBe('');
  });
  it('the record leads to the Track record', () => {
    render(<RecordCard part={PREVIEW_TEAM_BOARD.record as never} desk />);
    expect(screen.getByRole('link', { name: 'Open the Track record' }).getAttribute('href')).toContain('track');
  });
});

describe('the roster, a read and the player panel', () => {
  it('heads its columns only when there are figures under them', () => {
    const { container, rerender } = render(<RosterCard players={list} phone={false} onPlayer={vi.fn()} />);
    expect(container.querySelector('.rh')).not.toBeNull();
    expect(screen.getByText('Downhill putts from 5 to 10 feet')).toBeTruthy();
    rerender(<RosterCard players={list.map((p) => ({ ...p, total: null }))} phone={false} onPlayer={vi.fn()} />);
    expect(container.querySelector('.rh')).toBeNull();
    expect(screen.queryByText(/T tee/)).toBeNull();
  });
  it('a read says its drill only where asked and only when it has one', () => {
    const p = by('Eli');
    const read = p.reads.needs.find((r) => r.week?.title)!;
    const { rerender } = render(<ReadRow player={p} read={read} onOpen={vi.fn()} drill />);
    expect(screen.getByText(/^Drill: /)).toBeTruthy();
    rerender(<ReadRow player={p} read={{ ...read, week: undefined } as never} onOpen={vi.fn()} drill />);
    expect(screen.queryByText(/^Drill: /)).toBeNull();
    rerender(<ReadRow player={p} read={read} onOpen={vi.fn()} />);
    expect(screen.queryByText(/^Drill: /)).toBeNull();
  });
  it('the panel gives the four parts, the first reads and this player’s own work, never another’s', () => {
    const onRead = vi.fn();
    const jonah = by('Jonah');
    const { container } = render(<PlayerGlance player={jonah} stations={PREVIEW_TEAM_BOARD.stations} brief={brief} onRead={onRead} />);
    const parts = container.querySelector('[data-ch-team-glance="parts"]') as HTMLElement;
    expect(within(parts).getByText('−1.2')).toBeTruthy();
    fireEvent.click(container.querySelector('[data-ch-team-glance="reads"] button')!);
    expect(onRead).toHaveBeenCalledWith(jonah.reads.needs[0]!.id);
    const work = container.querySelector('[data-ch-team-glance="work"]')!;
    expect(work.textContent).toContain('Goal · Greens in regulation');
    expect(work.textContent).not.toContain('Scrambling');
  });
  it('a player with nothing measured is told what is missing, in the board’s own words', () => {
    const p = by('Sam');
    const bare = { ...p, legs: Object.fromEntries(Object.entries(p.legs).map(([k, l]) => [k, { ...l, strokes: null }])), reads: { needs: [], working: [] } } as unknown as ChTeamPlayer;
    render(<PlayerGlance player={bare} stations={PREVIEW_TEAM_BOARD.stations} brief={null} onRead={vi.fn()} />);
    expect(screen.getByText(/^Against Tour\. Shows from \d rounds with shots\.$/)).toBeTruthy();
  });
});

it('the huddle’s axis counts whole strokes, every second one on a wide range', () => {
  expect(ticksOf(-1.8, 1.2)).toEqual([-1, 0, 1]);
  expect(ticksOf(-4.3, 4.2)).toEqual([-4, -2, 0, 2, 4]);
});

describe('the figures under the hole', () => {
  const figures = (el: HTMLElement) => [...el.querySelectorAll('.spf > div')].map((d) => d.textContent);
  const at = (id: string, total: number | null, worst: 'tee' | 'putting') => ({ ...by('Eli'), id, name: `${id} Last`, first: id, total, worst, rounds: total == null ? 0 : 10 });
  it('the roster says both ends and the part most players lose most in, and no such part on a tie', () => {
    const { container, rerender } = render(<RosterFigures players={[at('Ann', -3, 'tee'), at('Bo', -1, 'putting'), at('Cy', 0.4, 'tee')]} />);
    expect(figures(container)).toEqual(['Behind Tour2 of 3players', 'Weakest−3.0Ann', 'Strongest+0.4Cy', 'Most often weakestTeefor 2 of 3 players']);
    rerender(<RosterFigures players={[at('Ann', -3, 'tee'), at('Bo', -1, 'putting'), at('Cy', 0.4, 'tee'), at('Di', -2, 'putting')]} />);
    expect(figures(container)).toHaveLength(3);
    rerender(<RosterFigures players={[at('Ann', -3, 'tee'), at('Bo', null, 'tee')]} />);
    expect(container.innerHTML).toBe('');
  });
  it('reads in one unit share one ruler, so the further one stands further off', () => {
    const p = by('Eli');
    const at = (id: string, own: number) => ({ ...p.reads.needs[0]!, id, area: 'approach' as const, value: `${own} ft`, compare: { own, team: 27, tour: 19, higherBetter: false, unit: '' } });
    const data = { ...PREVIEW_TEAM_BOARD, players: { error: false, list: [{ ...p, reads: { needs: [at('a', 43), at('b', 23)], working: [] } }] } };
    const { container } = render(<SpotCard data={data} station="approach" onRead={vi.fn()} onPlayer={vi.fn()} />);
    const x = (s: string) => [...container.querySelectorAll<HTMLElement>(s)].map((e) => parseFloat(e.style.left));
    expect(new Set(x('.rg__tour')).size).toBe(1);
    expect(x('.rg__you')[0]).toBeLessThan(x('.rg__you')[1]!);
    expect(screen.getAllByText('On each line, better is to the right.')).toHaveLength(1);
  });
  it('a read above zero beside one below it stands on the same ruler, and an aside in the figure starts no second one', () => {
    const p = by('Eli');
    const at = (id: string, value: string, own: number, team: number, tour: number, higherBetter = true) => ({ ...p.reads.needs[0]!, id, area: 'approach' as const, value, compare: { own, team, tour, higherBetter, unit: '' } });
    const draw = (needs: unknown[]) => {
      const data = { ...PREVIEW_TEAM_BOARD, players: { error: false, list: [{ ...p, reads: { needs, working: [] } }] } } as typeof PREVIEW_TEAM_BOARD;
      const { container, unmount } = render(<SpotCard data={data} station="approach" onRead={vi.fn()} onPlayer={vi.fn()} />);
      const x = (s: string) => [...container.querySelectorAll<HTMLElement>(s)].map((e) => parseFloat(e.style.left));
      const out = { you: x('.rg__you'), team: x('.rg__team'), tour: x('.rg__tour') };
      unmount();
      return out;
    };
    const signed = draw([at('a', '\u22120.12 per shot', -0.12, -0.05, 0), at('b', '+0.02 per shot', 0.02, 0.06, 0)]);
    expect(signed.you[1]).toBeGreaterThan(signed.team[0]!);
    expect(new Set(signed.tour).size).toBe(1);
    const putts = draw([at('c', '3.0 per round', 3, 1, 0.5, false), at('d', '1.5 per round (lag 40% inside 5 ft)', 1.5, 1, 0.5, false)]);
    expect(new Set(putts.tour).size).toBe(1);
    expect(putts.you[0]).toBeLessThan(putts.you[1]!);
  });
  it('a read draws its figure between the team and the Tour, and nothing with neither on file', () => {
    const p = by('Eli');
    const read = { ...p.reads.needs[0]!, value: '31 ft', compare: { own: 31, team: 27, tour: 19, higherBetter: false, unit: '' } };
    const { container, rerender } = render(<ReadRow player={p} read={read} onOpen={vi.fn()} drill />);
    expect(container.querySelector('.rg__w')!.textContent).toBe('Eli 31 ft Teammates 27 Tour 19');
    const x = (s: string) => parseFloat(container.querySelector<HTMLElement>(s)!.style.left);
    expect(x('.rg__you')).toBeLessThan(x('.rg__team'));
    expect(x('.rg__team')).toBeLessThan(x('.rg__tour'));
    expect(container.querySelector('.rg__run.is-ahead')).toBeNull();
    rerender(<ReadRow player={p} read={{ ...read, compare: { ...read.compare, team: null, tour: null } }} onOpen={vi.fn()} drill />);
    expect(container.querySelector('.rg')).toBeNull();
    rerender(<ReadRow player={p} read={read} onOpen={vi.fn()} />);
    expect(container.querySelector('.rg')).toBeNull();
  });
});
