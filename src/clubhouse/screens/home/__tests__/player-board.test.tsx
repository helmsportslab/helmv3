import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
// The asks' writes are Team Hub's server actions; the sheet only lists them here, so the action modules never load.
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn() }));

import type { ChLatestRound } from '../../../data/home';
import type { ChAskItem, ChPlayerAsks, ChScoringPoint } from '../../../data/player-home';
import { PREVIEW_HOME_NOW } from '../../../preview/fixtures';
import { PREVIEW_PLAYER_HOME, PREVIEW_PLAYER_HOME_EMPTY } from '../../../preview/fixtures-player-home';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import './../../../__tests__/dialog-polyfill';
import { PlayerHome } from '../PlayerHome';
import { QueueTile } from '../QueueTile';
import { RoundsTile } from '../RoundsTile';
import { ScoreLine } from '../ScoreLine';
import { PlayerScoringTile } from '../ScoringTile';
import { playerAsksTile, playerScoring, queueDots } from '../board-model';

afterEach(cleanup);

const frame = (node: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <PhoneChromeProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </PhoneChromeProvider>
    </ToastProvider>
  </LazyMotion>
);
const show = (node: React.ReactNode) => render(frame(node));
const tile = (name: string) => document.querySelector<HTMLElement>(`[data-tile="${name}"]`)!;
const modeOf = (name: string) => tile(name).getAttribute('data-ch-mode');

const pt = (i: number, score: number, par: number | null = 72): ChScoringPoint => ({ id: `s${i}`, label: `D${i}`, score, par });
const scores = (list: number[], par: number | null = 72) => list.map((s, i) => pt(i, s, par));
const TEN = scores([80, 81, 79, 80, 82, 80, 79, 81, 80, 80]);
const BETTER = scores([71, 72, 70, 71, 72, 71, 70, 72, 71, 71]).map((p, i) => ({ ...p, id: `b${i}`, label: `E${i}` }));

const scoring = (points: ChScoringPoint[], avg: number | null = null) => ({ scoring: { points, error: false }, scoringLast10: avg == null ? null : { avg, n: Math.min(10, points.length) } });

describe('PlayerScoringTile', () => {
  it('no 18-hole round is the empty card: an outline of ten hollow markers, a title line, one sentence, nothing to press', () => {
    {
      show(<PlayerScoringTile fail={false} phone={false} data={scoring([])} />);
      const t = tile('scoring');
      expect(t.getAttribute('data-ch-mode')).toBe('empty');
      expect(t.querySelectorAll('.ch-h-oline i')).toHaveLength(10);
      expect(t.querySelector('.ch-h-tile__empty-line')!.textContent).toBe('No scoring line yet');
      expect(t.querySelector('.ch-h-tile__empty-sentence')!.textContent).toBe('Your average and scoring line start with your first 18-hole round.');
      // No chevron, no button: the title row carries nothing a player can press, and no data is drawn.
      expect(within(t).queryAllByRole('link')).toHaveLength(0);
      expect(within(t).queryAllByRole('button')).toHaveLength(0);
      expect(t.querySelector('.ch-h-line')).toBeNull();
      expect(t.querySelector('.ch-h-avg')).toBeNull();
      cleanup();
    }
  });

  it('two or more rounds: the average, the verdict against the ten before, the line with its end value and a labelled par line', () => {
    show(<PlayerScoringTile fail={false} phone data={scoring([...TEN, ...BETTER], 71.1)} />);
    const t = tile('scoring');
    expect(t.getAttribute('data-ch-mode')).toBe('ready');
    expect(t.querySelector('.ch-h-tile__meta')!.textContent).toBe('Last 10');
    expect(t.querySelector('.ch-h-avg b .ch-sr-only')!.textContent).toBe('71.1');
    expect(t.querySelector('.ch-h-avg > span')!.textContent).toBe('average');
    // Better than the ten before it, said with its signed change.
    expect(t.querySelector('.ch-h-verdict')!.textContent).toMatch(/^−\d+\.\d · Better than previous 10$/);
    // The line against par: its end value is labelled, and the par line carries its own label.
    expect(t.querySelector('.ch-h-line__end')!.textContent).toBe('71');
    expect(t.querySelector('.ch-h-line__parlabel')!.textContent).toBe('Par 72');
    // Par 72 is the axis's own label where par meets the top tick, so 72 is said once.
    expect([...t.querySelectorAll('.ch-h-line__tick')].map((n) => n.textContent)).toEqual(['70']);
    expect(t.querySelector('.ch-h-line__par')).not.toBeNull();
    expect(screen.getByRole('figure', { name: /^Your scoring over your last 10 rounds, from 71 to 71\.$/ })).toBeTruthy();
    // Its title row opens the player's own stats (never a coach's team page).
    expect(within(t).getByRole('link', { name: 'Open your stats' }).getAttribute('href')).toBe('/golf/dashboard/stats');
  });

  it('a window that got worse says so, and with no earlier window the verdict says only what the figure is', () => {
    show(<PlayerScoringTile fail={false} phone data={scoring([...BETTER, ...TEN])} />);
    expect(tile('scoring').querySelector('.ch-h-verdict')!.textContent).toMatch(/^\+\d+\.\d · /);
    expect(tile('scoring').querySelector('.ch-h-verdict')!.textContent).not.toMatch(/Better/);
    cleanup();
    show(<PlayerScoringTile fail={false} phone data={scoring(TEN)} />);
    expect(tile('scoring').querySelector('.ch-h-verdict')!.textContent).toBe('Your average over your last rounds');
  });

  it('draws no par line when the rounds were played to different pars: a par line would be wrong for some', () => {
    const mixed = [...scores([75, 74, 76], 72), ...scores([70, 71], 71)].map((p, i) => ({ ...p, id: `m${i}` }));
    show(<PlayerScoringTile fail={false} phone={false} data={scoring(mixed)} />);
    expect(tile('scoring').querySelector('.ch-h-line')).not.toBeNull();
    expect(tile('scoring').querySelector('.ch-h-line__par')).toBeNull();
    expect(tile('scoring').querySelector('.ch-h-line__parlabel')).toBeNull();
  });

  it('a failed read is its own card, never an empty line or a zero: loud with Try again, quiet when the page’s banner carries it', () => {
    show(<PlayerScoringTile fail="loud" phone={false} data={{ scoring: { points: [], error: true }, scoringLast10: null }} />);
    expect(modeOf('scoring')).toBe('failed');
    expect(tile('scoring').textContent).toContain('Scoring didn’t load');
    expect(within(tile('scoring')).getByRole('button', { name: 'Try again' })).toBeTruthy();
    cleanup();
    show(<PlayerScoringTile fail="quiet" phone={false} data={{ scoring: { points: [], error: true }, scoringLast10: null }} />);
    expect(tile('scoring').textContent).toContain('Didn’t load');
    expect(within(tile('scoring')).queryByRole('button')).toBeNull();
  });
});

describe('playerScoring and ScoreLine', () => {
  it('reads the newest ten against the ten before, and says no change without three earlier rounds', () => {
    const m = playerScoring([...TEN, ...BETTER]);
    expect(m.points).toHaveLength(10);
    expect(m.points.map((p) => p.label)).toEqual(BETTER.map((p) => p.label));
    expect(m.avg).toBeCloseTo(71.1, 5);
    expect(m.par).toBe(72);
    expect(m.verdict).toMatch(/^−\d+\.\d · Better than previous 10$/);
    expect(playerScoring(TEN).verdict).toBeNull();
    expect(playerScoring(TEN.slice(0, 5)).points).toHaveLength(5);
    expect(playerScoring([]).avg).toBeNull();
    // Rounds without a par are still a line, with no par claimed.
    expect(playerScoring(scores([70, 71, 72], null)).par).toBeNull();
  });

  it('labels only the first and last dates, the end value once, and puts a higher score higher', () => {
    const pts = [{ value: 70, label: 'Sep 2' }, { value: 74, label: 'Sep 9' }, { value: 72, label: 'Sep 16' }];
    const { container } = render(<ScoreLine points={pts} format={(v) => v.toFixed(1)} par={72} parLabel="Par 72" label="Line" />);
    expect(screen.getByRole('figure', { name: 'Line', description: 'Sep 2: 70.0; Sep 9: 74.0; Sep 16: 72.0. Par 72' })).toBeTruthy();
    expect([...container.querySelectorAll('.ch-h-line__axis span')].map((s) => s.textContent)).toEqual(['Sep 2', 'Sep 16']);
    expect(container.querySelectorAll('.ch-h-line__end')).toHaveLength(1);
    expect(container.querySelector('.ch-h-line__end')!.textContent).toBe('72.0');
    // Every point but the last is a plain dot; the last is the end dot.
    expect(container.querySelectorAll('.ch-h-line__dot')).toHaveLength(3);
    expect(container.querySelectorAll('.ch-h-line__dot.is-end')).toHaveLength(1);
    const top = (el: Element) => parseFloat((el as HTMLElement).style.top);
    const dots = [...container.querySelectorAll('.ch-h-line__dot')];
    expect(top(dots[1]!)).toBeLessThan(top(dots[0]!));
    expect(container.querySelector('figure')!.getAttribute('aria-label')).toBe('Line');
  });

  it.each([
    [[71], 72, '71.0–72.0'],
    [[72, 72], 72, '72.0'],
    [[76, 77], 70, '70.0–77.0'],
    [[69, 69], null, '69.0'],
  ] as const)('shows the plotted bounds for %j with par %s', (values, par, bounds) => {
    const points = values.map((value) => ({ value }));
    const { container } = render(<ScoreLine points={points} format={(v) => v.toFixed(1)} par={par} label="Line" />);
    const ticks = [...container.querySelectorAll('.ch-h-line__tick')].map((n) => n.textContent);
    expect([...new Set([ticks[ticks.length - 1], ticks[0]])].join('–')).toBe(bounds);
    expect(container.querySelectorAll('.ch-h-line__dot')).toHaveLength(values.length);
  });

  it('draws nothing with no points, one dot for one, and no par label without par', () => {
    expect(render(<ScoreLine points={[]} format={(v) => String(v)} label="x" />).container.innerHTML).toBe('');
    cleanup();
    const one = render(<ScoreLine points={[{ value: 70, label: 'Sep 2' }]} format={(v) => String(v)} label="x" />);
    expect(one.container.querySelectorAll('.ch-h-line__dot')).toHaveLength(1);
    expect([...one.container.querySelectorAll('.ch-h-line__tick')].map((n) => n.textContent)).toEqual(['70']);
    // The day is said once, not at both ends.
    expect(one.container.querySelector('.ch-h-line__axis')!.textContent).toBe('Sep 2');
    cleanup();
    const two = render(<ScoreLine points={[{ value: 70 }, { value: 71 }]} format={(v) => String(v)} label="x" />);
    expect(two.container.querySelector('.ch-h-line__par')).toBeNull();
    expect(two.container.querySelector('.ch-h-line__parlabel')).toBeNull();
  });
});

const round = (i: number, over: Partial<ChLatestRound> = {}): ChLatestRound => ({
  ...PREVIEW_PLAYER_HOME.latest.rounds[0]!,
  id: `p${i}`,
  meta: `Course ${i} · Mon, Oct ${i} · Member tees`,
  score: 70 + i,
  toPar: i - 2,
  ...over,
});
const REAL = '5b0c6a1e-2f4d-4c8e-9a7b-1d2e3f4a5b6c';

describe('RoundsTile as the player’s Your rounds', () => {
  it('no rounds is the empty card with the real strip empty beneath it, a sentence for the player, and no button', () => {
    show(<RoundsTile who="player" rounds={[]} fail={false} />);
    const t = tile('rounds');
    expect(t.getAttribute('data-ch-mode')).toBe('empty');
    expect(within(t).getByRole('heading', { level: 2, name: 'Your rounds' })).toBeTruthy();
    expect(t.querySelector('.ch-h-tile__empty-line')!.textContent).toBe('No rounds posted yet this season');
    expect(t.querySelector('.ch-h-tile__empty-sentence')!.textContent).toBe('Your newest round appears here as soon as you post it, hole by hole when it’s 18.');
    expect(t.querySelectorAll('.ch-h-strip.is-empty .ch-h-strip__m')).toHaveLength(18);
    expect(within(t).queryAllByRole('link')).toHaveLength(0);
    expect(within(t).queryAllByRole('button')).toHaveLength(0);
  });

  it('the newest round in full, two compact rows named by their course and day, and a link to Rounds', () => {
    show(<RoundsTile who="player" rounds={[round(1), round(2), round(3), round(4), round(5)]} fail={false} />);
    const t = tile('rounds');
    expect(t.querySelector('.ch-h-tile__meta')).toBeNull();
    expect(t.querySelectorAll('.ch-h-rd.is-newest')).toHaveLength(1);
    expect(t.querySelector('.ch-h-rd.is-newest')!.textContent).toContain('Course 1');
    const compact = [...t.querySelectorAll('.ch-h-rd__row.is-compact')];
    // A player's rows are their own: the course and day, not a first name.
    expect(compact.map((r) => r.querySelector('.ch-h-rd__b b')!.textContent)).toEqual(['Course 2', 'Course 3']);
    expect(compact[0]!.querySelector('.ch-h-rd__when')!.textContent).toBe('Mon, Oct 2 · Member tees');
    expect(compact.map((r) => r.querySelector('.ch-h-rd__n')!.textContent)).toEqual(['72', '73']);
    expect(t.querySelectorAll('.ch-h-strip')).toHaveLength(1);
    expect(within(t).getByRole('link', { name: 'Open your rounds' }).getAttribute('href')).toBe('/golf/dashboard/rounds');
  });

  it('a round with a real id opens its recap for the player; a round with only some holes has no strip and says how many', () => {
    show(<RoundsTile who="player" rounds={[round(1, { id: REAL, holes: null, holesRecorded: 14 }), round(2)]} fail={false} />);
    const link = within(tile('rounds')).getByRole('link', { name: /Open recap/ });
    expect(link.getAttribute('href')).toBe(`/golf/dashboard/rounds/${REAL}?from=home`);
    expect(tile('rounds').querySelector('.ch-h-strip')).toBeNull();
    expect(tile('rounds').querySelector('.ch-h-rd__note')!.textContent).toBe('14 of 18 holes recorded. Open recap to see them.');
  });

  it('the strip’s hole scores failing to load say so on the newest round, and the total stays', () => {
    show(<RoundsTile who="player" rounds={[round(1, { holes: null })]} fail={false} holesError />);
    expect(document.querySelector('[data-ch-code="CH-2203"]')!.textContent).toContain('Hole-by-hole scores didn’t load for this round. The total is right.');
    expect(tile('rounds').querySelector('.ch-h-rd__score b')!.textContent).toBe('71');
  });

  it('a failed read is its own card named Your rounds: loud with Try again, quiet with only "Didn’t load"', () => {
    show(<RoundsTile who="player" rounds={[]} fail="loud" />);
    expect(modeOf('rounds')).toBe('failed');
    expect(tile('rounds').textContent).toContain('Your rounds didn’t load');
    expect(within(tile('rounds')).getByRole('button', { name: 'Try again' })).toBeTruthy();
    cleanup();
    show(<RoundsTile who="player" rounds={[]} fail="quiet" />);
    expect(tile('rounds').textContent).toContain('Didn’t load');
    expect(within(tile('rounds')).queryByRole('button')).toBeNull();
  });
});

const ev = (id: string): ChAskItem => ({ kind: 'event', id, title: `Event ${id}`, when: 'Fri · 7:00 PM' });
const ack = (id: string): ChAskItem => ({ kind: 'ack', id, title: `Post ${id}`, body: 'Bus leaves at 7' });
const task = (id: string): ChAskItem => ({ kind: 'task', id, title: `Task ${id}`, due: '2026-10-20' });
const asksOf = (items: ChAskItem[]): ChPlayerAsks => ({
  rsvps: items.filter((x) => x.kind === 'event').length,
  acks: items.filter((x) => x.kind === 'ack').length,
  tasksDue: items.filter((x) => x.kind === 'task').length,
  items,
});

describe('QueueTile as the player’s From your coach', () => {
  it('the total, the asks by name with the one to answer first leading, and how many more; a tap opens the sheet that lists the asks', async () => {
    const user = userEvent.setup();
    // Four asks, three drawn (ASKS_SHOWN): the rest are a See all in Team Hub away.
    const asks = asksOf([ev('a'), ack('c'), task('d'), ev('b')]);
    show(<QueueTile who="player" model={playerAsksTile(asks, false)} fail={false} asks={asks} today="2026-10-14" />);
    const t = tile('queue');
    expect(t.getAttribute('data-ch-mode')).toBe('ready');
    expect(t.querySelector('.ch-h-total')!.textContent).toBe('4');
    expect([...t.querySelectorAll('.ch-h-q__b > b')].map((x) => x.textContent)).toEqual(['Event a', 'Post c', 'Task d']);
    expect(t.querySelector('.ch-h-q__b > span')!.textContent).toMatch(/^To accept · /);
    expect(t.querySelector('.ch-h-qline')!.textContent).toBe('1 more');
    // The sheet is closed until the chevron is tapped, and it is a button (the card opens a sheet, not a page).
    expect(document.querySelector('dialog')!.textContent).toBe('');
    await user.click(within(t).getByRole('button', { name: 'From your coach: 4. Open the list' }));
    const sheet = within(document.querySelector('dialog') as HTMLElement);
    // Each ask with its own action: an event to accept, a post to acknowledge, a task to open.
    expect(sheet.getByText('Event a')).toBeTruthy();
    expect(sheet.getByText('Post c')).toBeTruthy();
    expect(sheet.getByText('Task d')).toBeTruthy();
    expect(sheet.queryByText('Event b')).toBeNull();
    expect(sheet.getByRole('button', { name: /^Accept\s*Event a$/ })).toBeTruthy();
    expect(sheet.getByRole('button', { name: 'Got it' })).toBeTruthy();
    expect(sheet.getByRole('link', { name: 'Open Task d' }).getAttribute('href')).toContain('tab=tasks&task=d');
    expect(sheet.getByRole('link', { name: /See all in Team Hub/ }).getAttribute('href')).toContain('/golf/dashboard/team-hub');
  });

  it('asks known only as counts open a sheet with the counts and the way to Team Hub', async () => {
    const user = userEvent.setup();
    const asks: ChPlayerAsks = { rsvps: 2, acks: 1, tasksDue: 2 };
    show(<QueueTile who="player" model={playerAsksTile(asks, false)} fail={false} asks={asks} today="2026-10-14" />);
    expect(tile('queue').querySelector('.ch-h-total')!.textContent).toBe('5');
    await user.click(screen.getByRole('button', { name: /^From your coach: 5/ }));
    const sheet = document.querySelector('dialog')!;
    expect(sheet.textContent).toContain('2 to accept · 1 to acknowledge · 2 tasks due');
    expect(within(sheet as HTMLElement).getByRole('link', { name: /From your coach/ }).getAttribute('href')).toBe('/golf/dashboard/team-hub');
  });

  it('nothing waiting is the empty card, "Nothing from your coach", with no chevron and no sheet to open', () => {
    for (const asks of [null, undefined, { rsvps: 0, acks: 0, tasksDue: 0 }]) {
      show(<QueueTile who="player" model={playerAsksTile(asks, false)} fail={false} asks={asks} />);
      const t = tile('queue');
      expect(t.getAttribute('data-ch-mode')).toBe('empty');
      expect(t.querySelector('.ch-h-tile__empty-line')!.textContent).toBe('Nothing from your coach');
      expect(t.querySelector('.ch-h-tile__empty-sentence')!.textContent).toBe('Events to accept, posts to acknowledge and tasks due land here.');
      expect(within(t).queryAllByRole('button')).toHaveLength(0);
      expect(within(t).queryAllByRole('link')).toHaveLength(0);
      cleanup();
    }
  });

  it('a read that failed is a failed card, never "Nothing from your coach": loud with Try again, quiet when the banner carries it', () => {
    show(<QueueTile who="player" model={playerAsksTile(null, true)} fail="loud" asks={null} />);
    expect(modeOf('queue')).toBe('failed');
    expect(tile('queue').textContent).toContain('From your coach didn’t load');
    expect(tile('queue').textContent).toContain('Nothing was lost.');
    expect(within(tile('queue')).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('Nothing from your coach')).toBeNull();
    cleanup();
    show(<QueueTile who="player" model={playerAsksTile(null, true)} fail="quiet" asks={null} />);
    expect(tile('queue').textContent).toContain('Didn’t load');
    expect(within(tile('queue')).queryByRole('button')).toBeNull();
    cleanup();
    // The model alone says failed even when the page's read count did not (the card still never shows a zero).
    show(<QueueTile who="player" model={playerAsksTile(null, true)} fail={false} asks={null} />);
    expect(modeOf('queue')).toBe('failed');
  });

  it('playerAsksTile groups the kinds largest first, one dot each, and keeps every dot once past the cap', () => {
    const m = playerAsksTile({ rsvps: 1, acks: 3, tasksDue: 2 }, false);
    expect(m.total).toBe(6);
    expect(m.kinds.map((k) => [k.key, k.count])).toEqual([['acks', 3], ['tasks', 2], ['rsvps', 1]]);
    expect(m.line).toBe('3 to acknowledge');
    expect(m.dots).toEqual(['acks', 'acks', 'acks', 'tasks', 'tasks', 'rsvps']);
    expect(m.failed).toBe(false);
    const big = queueDots([{ key: 'a', count: 20 }, { key: 'b', count: 1 }]);
    expect(big.length).toBeLessThanOrEqual(12);
    expect(big).toContain('b');
  });
});

describe('the player’s board, first run', () => {
  it('a player with nothing yet is greeted "Welcome to the team" and the cards do the explaining', () => {
    show(<PlayerHome data={PREVIEW_PLAYER_HOME_EMPTY} now={PREVIEW_HOME_NOW} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome to the team');
    expect(document.querySelectorAll('.ch-h-tile.is-empty')).toHaveLength(6);
    for (const line of ['No events coming up', 'No scoring line yet', 'No parts to compare yet', 'No rounds posted yet this season', 'No events this week', 'Nothing from your coach']) expect(screen.getByText(line)).toBeTruthy();
    expect(document.querySelector('.ch-h-main--first, [data-ch-code="CH-2312"]')).toBeNull();
  });

  it('a player with rounds is greeted by the day, never the welcome', () => {
    show(<PlayerHome data={PREVIEW_PLAYER_HOME} now={PREVIEW_HOME_NOW} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good afternoon, Theo');
  });
});

describe('Scoring values disclosure', () => {
  it('retains the named series and shows exact values and full dates in order', async () => {
    const { container } = render(<ScoreLine points={[{ value: 69.5, label: 'Oct 1', date: '2025-10-01' }, { value: 72, label: 'Oct 1', date: '2026-10-01' }]} format={(n) => n.toFixed(1)} label="Team" />);
    const summary = container.querySelector('summary')!;
    expect(summary.closest('details')!.open).toBe(false);
    await userEvent.click(summary);
    expect(summary.closest('details')!.open).toBe(true);
    expect([...screen.getByRole('table', { name: 'Scoring values' }).querySelectorAll('tbody tr')].map((r) => r.textContent)).toEqual(['2025-10-0169.5', '2026-10-0172.0']);
    expect(screen.getByRole('figure', { name: 'Team', description: 'Oct 1: 69.5; Oct 1: 72.0' })).toBeTruthy();
  });

  it('keeps missing observations out of the geometry without substituting a score', () => {
    const { container } = render(<ScoreLine points={[{ value: 72 }, { value: NaN }]} format={String} label="Scores" />);
    expect(container.querySelector('figure')).toBeNull();
    expect([...container.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual(['72', 'Not available']);
  });
});
