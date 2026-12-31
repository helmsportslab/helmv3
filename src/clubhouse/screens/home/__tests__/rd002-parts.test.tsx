import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scoreKind } from '../../../ui/ScoreMark';
import { HomeTile } from '../HomeTile';
import { ScorecardStrip, scorecardStripLabel, type StripHole } from '../ScorecardStrip';
import { TodaysPlan } from '../TodaysPlan';
import { coachTodaysPlan, playerTodaysPlan, clockMinutes, minutesInZone } from '../todays-plan-model';
import { HOME_PLAN_NOW, HOME_PLAN_STATES, previewHomePractice, previewPlayerHomePractice } from '../../../preview/fixtures-home-practice';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

afterEach(cleanup);

describe('scoreKind (C-12): one place a hole is classed', () => {
  it('reads a hole against par', () => {
    expect(scoreKind(2, 4)).toBe('eagle');
    expect(scoreKind(3, 4)).toBe('birdie');
    expect(scoreKind(4, 4)).toBe('');
    expect(scoreKind(5, 4)).toBe('bogey');
    expect(scoreKind(7, 4)).toBe('double');
    expect(scoreKind(null, 4)).toBe('');
    expect(scoreKind(4, undefined)).toBe('');
  });
});

const PAR = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5];
const holes = (scores: Array<number | null>): StripHole[] => PAR.map((par, i) => ({ n: i + 1, par, score: scores[i]! }));

describe('ScorecardStrip', () => {
  it('draws one mark a hole, nine to a row, and no digits but the two totals', () => {
    const scores = PAR.map((p) => p);
    scores[0] = 3; // birdie
    scores[1] = 5; // bogey
    scores[2] = 5; // double
    scores[3] = 3; // eagle
    const { container } = render(<ScorecardStrip holes={holes(scores)} />);
    const rows = container.querySelectorAll('.ch-h-strip__row');
    expect(rows).toHaveLength(2);
    const marks = [...container.querySelectorAll('.ch-h-strip__m')].map((m) => m.getAttribute('data-mark'));
    expect(marks).toHaveLength(18);
    expect(marks.slice(0, 4)).toEqual(['birdie', 'bogey', 'double', 'eagle']);
    expect(marks.slice(4)).toEqual(Array(14).fill('par'));
    expect([...container.querySelectorAll('.ch-h-strip__sum')].map((s) => s.textContent)).toEqual([String(scores.slice(0, 9).reduce((a, b) => a! + b!, 0)), String(scores.slice(9).reduce((a, b) => a! + b!, 0))]);
    expect(container.querySelectorAll('.ch-h-strip__m')[0]!.textContent).toBe('');
  });
  it('says what it draws', () => {
    const scores = PAR.map((p) => p);
    scores[0] = 3;
    scores[1] = 5;
    scores[2] = 5;
    expect(scorecardStripLabel(holes(scores))).toMatch(/^Scorecard\. Out \d+, In \d+\. 1 birdie, 1 bogey, 1 double bogey or worse$/);
  });
  it('leaves a nine without a total when a hole is not scored, and marks it open', () => {
    const { container } = render(<ScorecardStrip holes={holes([...PAR.slice(0, 17), null])} />);
    expect(container.querySelectorAll('.ch-h-strip__m')[17]!.getAttribute('data-mark')).toBe('open');
    expect(container.querySelectorAll('.ch-h-strip__sum')[1]!.textContent).toContain('No data');
  });
  it('empty mode is 18 hollow circles and a dash in both totals, nothing real', () => {
    const { container } = render(<ScorecardStrip empty />);
    expect([...container.querySelectorAll('.ch-h-strip__m')].every((m) => m.getAttribute('data-mark') === 'open')).toBe(true);
    expect(container.querySelectorAll('.ch-h-strip__m')).toHaveLength(18);
    expect([...container.querySelectorAll('.ch-h-strip__sum')].every((s) => s.textContent?.includes('No data'))).toBe(true);
    expect(container.firstElementChild?.getAttribute('aria-label')).toBe('Scorecard, no round yet');
  });
});

describe('HomeTile', () => {
  it('a ready tile with a page is a pressable card with a chevron link; the title row is the link', () => {
    const { container } = render(
      <HomeTile tile="t" title="Team scoring" meta="Last 10" href="/golf/dashboard/stats">
        body
      </HomeTile>,
    );
    const card = container.querySelector('section')!;
    expect(card.getAttribute('data-ch-press-scale')).toBe('.98');
    expect(screen.getByRole('link', { name: 'Open team scoring' }).getAttribute('href')).toBe('/golf/dashboard/stats');
    expect(screen.getByText('Last 10')).toBeTruthy();
  });
  it('loading, failed and empty tiles are not pressable and carry no chevron link', () => {
    const { container } = render(
      <>
        <HomeTile tile="a" title="A" mode="loading">
          x
        </HomeTile>
        <HomeTile tile="b" title="B" mode="failed" what="B" reassure="Safe." />
        <HomeTile tile="c" title="C" mode="empty" visual={<i />} line="Nothing" sentence="Soon." />
      </>,
    );
    expect(container.querySelectorAll('[data-ch-press-scale]')).toHaveLength(0);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(container.querySelector('[data-tile="a"]')!.getAttribute('aria-busy')).toBe('true');
  });
  it('a failed tile says what, reassures, and offers Try again; quiet says only "Didn’t load"', () => {
    const { rerender } = render(<HomeTile tile="b" title="Today’s plan" mode="failed" what="Today’s plan" reassure="Your plans are safe." />);
    expect(screen.getByText('Today’s plan didn’t load')).toBeTruthy();
    expect(screen.getByText('Your plans are safe.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    rerender(<HomeTile tile="b" title="Today’s plan" mode="failed" what="Today’s plan" reassure="Your plans are safe." quiet />);
    expect(screen.getByText('Didn’t load')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Today’s plan model', () => {
  const coach = (plan: string, at = HOME_PLAN_NOW) => coachTodaysPlan(previewHomePractice(plan), at);
  const player = (plan: string, at = HOME_PLAN_NOW) => playerTodaysPlan(previewPlayerHomePractice(plan), at);

  it('reads the clock', () => {
    expect(clockMinutes('3:30 PM')).toBe(15 * 60 + 30);
    expect(clockMinutes('12:05 AM')).toBe(5);
    expect(clockMinutes('All day')).toBeNull();
    expect(minutesInZone(HOME_PLAN_NOW, 'America/New_York')).toBe(14 * 60 + 40);
  });
  it('a coach: published, draft and updated carry the blocks, the chip and the ends', () => {
    const p = coach('published');
    expect(p).toMatchObject({ kind: 'plan', chip: null, time: '3:30 PM', title: 'Short-game block', place: 'Practice green', minutes: 80, label: 'Putting rotation', href: '/golf/dashboard/practice/plan/p-today' });
    if (p.kind !== 'plan') throw new Error('plan');
    expect(p.blocks.map((b) => [b.min, b.name, b.state])).toEqual([[60, 'Putting rotation', 'next'], [13, 'Chip to the circle', 'later'], [7, 'Cool-down', 'later']]);
    expect(p.ends).toEqual({ from: '3:30', mid: { label: '4:30', at: 0.75 }, to: '4:50' });
    expect(coach('draft')).toMatchObject({ kind: 'plan', chip: 'Draft', href: '/golf/dashboard/practice/plan/p-today/edit' });
    expect(coach('updated')).toMatchObject({ kind: 'plan', chip: 'Edits not published' });
  });
  it('the green fill moves on as a block’s start passes, and everything is past when the day is done', () => {
    const at = (clock: string) => Date.parse(`2026-10-14T${clock}:00Z`);
    const states = (ms: number) => (coach('published', ms) as Extract<ReturnType<typeof coach>, { kind: 'plan' }>).blocks.map((b) => b.state);
    expect(states(at('18:40'))).toEqual(['next', 'later', 'later']); // 2:40 PM: before it starts, the first is next
    expect(states(at('19:45'))).toEqual(['next', 'later', 'later']); // 3:45 PM: in the rotation
    expect(states(at('20:34'))).toEqual(['past', 'next', 'later']); // 4:34 PM
    expect(states(at('20:48'))).toEqual(['past', 'past', 'next']); // 4:48 PM
    expect(states(at('21:30'))).toEqual(['past', 'past', 'past']);
  });
  it('a coach: no plan written, no practice, failed, unavailable', () => {
    expect(coach('open')).toMatchObject({ kind: 'noplan', time: '3:30 PM', title: 'Short-game block', place: 'Practice green', newHref: '/golf/dashboard/practice?new=1&event=e-today' });
    expect(coach('none')).toEqual({ kind: 'none' });
    expect(coach('failed')).toEqual({ kind: 'failed' });
    expect(coach('unavailable')).toEqual({ kind: 'hidden' });
  });
  it('a coach: a practice that is over keeps its time and title with a quiet Done chip and no strip', () => {
    expect(coach('done')).toMatchObject({ kind: 'plan', chip: 'Done', time: '3:30 PM', blocks: [], ends: null });
  });
  it('a player: their group’s stops are the strip; a plan not posted shows the time and title; chips are the coach’s', () => {
    const p = player('published');
    if (p.kind !== 'plan') throw new Error('plan');
    expect(p).toMatchObject({ chip: null, title: 'Short-game block', place: 'Green, back', minutes: 80, label: 'Putting rotation' });
    expect(p.blocks.map((b) => [b.min, b.name, b.state])).toEqual([[20, 'Lag ladder', 'next'], [20, 'Up and down', 'later'], [20, 'Clock drill', 'later'], [13, 'Chip to the circle', 'later'], [7, 'Cool-down', 'later']]);
    expect(p.ends).toEqual({ from: '3:30', mid: { label: '4:10', at: 0.5 }, to: '4:50' });
    expect(player('draft')).toEqual({ kind: 'unposted', time: '3:30 PM', title: 'Short-game block', place: 'Practice green', over: false });
    expect(player('none')).toEqual({ kind: 'none' });
    expect(player('failed')).toEqual({ kind: 'failed' });
    expect(player('unavailable')).toEqual({ kind: 'hidden' });
  });
  it('a player: the active block follows the clock, not the loader’s now/next flags', () => {
    const at = (clock: string) => Date.parse(`2026-10-14T${clock}:00Z`);
    const states = (ms: number) => (player('published', ms) as Extract<ReturnType<typeof player>, { kind: 'plan' }>).blocks.map((b) => b.state);
    expect(states(at('18:40'))).toEqual(['next', 'later', 'later', 'later', 'later']); // before it starts
    expect(states(at('19:55'))).toEqual(['past', 'next', 'later', 'later', 'later']); // 3:55 PM: second stop
    expect(states(at('21:30'))).toEqual(['past', 'past', 'past', 'past', 'past']); // after the day
  });
  it('a player: a plan that was posted and has run is done, not “not posted yet”', () => {
    expect(player('done')).toMatchObject({ kind: 'plan', chip: 'Done', time: '3:30 PM', title: 'Short-game block', blocks: [], ends: null });
  });
});

describe('Today’s practice against the clock', () => {
  const at = (clock: string) => Date.parse(`2026-10-14T${clock}:00Z`);
  const noPlan = (eventId: string | null) => {
    const load = previewHomePractice('open');
    if (load.status !== 'ready') throw new Error('ready');
    const week = load.data.week.map((t) => (t.today ? { ...t, items: [{ time: '9:00 AM', state: 'No plan' as const, href: null, eventId }] } : t));
    return { ...load, data: { ...load.data, week, open: eventId ? load.data.open : [] } };
  };
  it('a practice that ended with no plan is done, never "No practice today"', () => {
    expect(coachTodaysPlan(noPlan(null), HOME_PLAN_NOW)).toEqual({ kind: 'done', time: '9:00 AM' });
    render(<TodaysPlan who="coach" practice={noPlan(null)} serverNow={HOME_PLAN_NOW} />);
    expect(screen.getByText('No plan added for today’s practice')).toBeTruthy();
    expect(screen.getByText('Done')).toBeTruthy();
    expect(screen.queryByText('No practice today')).toBeNull();
    expect(screen.queryByRole('link', { name: 'New plan' })).toBeNull();
  });
  it('a plan is On now while it runs and Done after its last block, for a coach and a player', () => {
    const chip = (ms: number) => [coachTodaysPlan(previewHomePractice('published'), ms), playerTodaysPlan(previewPlayerHomePractice('published'), ms)].map((v) => (v.kind === 'plan' ? v.chip : v.kind));
    expect(chip(at('18:40'))).toEqual([null, null]);
    expect(chip(at('19:45'))).toEqual(['On now', 'On now']);
    expect(chip(at('21:30'))).toEqual(['Done', 'Done']);
    const draft = coachTodaysPlan(previewHomePractice('draft'), at('19:45'));
    expect(draft).toMatchObject({ chip: 'Draft' });
  });
  it('every block’s name is on the card and read out, the short ones too', () => {
    const { container } = render(<TodaysPlan who="player" practice={previewPlayerHomePractice('published')} serverNow={HOME_PLAN_NOW} />);
    const names = ['Lag ladder', 'Up and down', 'Clock drill', 'Chip to the circle', 'Cool-down'];
    expect(container.querySelector('.ch-h-plan__names')!.textContent).toBe(names.join(', '));
    const read = screen.getByRole('img').getAttribute('aria-label')!;
    for (const n of names) expect(read).toContain(n);
  });
});

/** 31 Dec 2026: the strip broke words in half ("Pressu / re finis / h") and a player's blocks carried their whole drill notes. */
describe('the strip writes a name only where its words fit whole', () => {
  const plan = (rows: Array<[title: string, min: number]>) => {
    const load = previewHomePractice('published');
    if (load.status !== 'ready') throw new Error('ready');
    const up = load.data.upNext!;
    return { ...load, data: { ...load.data, upNext: { ...up, rows: rows.map(([title, min]) => ({ ...up.rows[0]!, title, min })) } } };
  };
  const five = () => plan([['Warm-up', 15], ['Wedge ladder', 25], ['Putting gate', 25], ['Driver', 20], ['Pressure finish', 15]]);
  const written = (root: ParentNode) => [...root.querySelectorAll('.ch-h-plan__seg:not([data-tight]) > span')].map((n) => n.textContent);
  const sized = (el: Element, client: number, scroll: number) => {
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: client });
    Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scroll });
  };

  it('before it is measured, a block too narrow on a phone keeps its name for the list under the strip', () => {
    const { container } = render(<TodaysPlan who="coach" practice={five()} serverNow={HOME_PLAN_NOW} />);
    expect(written(container)).not.toContain('Pressure finish');
    const list = container.querySelector('.ch-h-plan__names')!;
    expect(list.classList.contains('is-repeated')).toBe(false);
    expect(list.textContent).toBe('Warm-up, Wedge ladder, Putting gate, Driver, Pressure finish');
  });
  it('once measured, the drawn width decides, both ways', () => {
    const { container } = render(<TodaysPlan who="coach" practice={five()} serverNow={HOME_PLAN_NOW} />);
    const names = [...container.querySelectorAll('.ch-h-plan__seg > span')];
    names.forEach((n, i) => sized(n, 100, i === 1 ? 130 : 100));
    fireEvent(window, new Event('resize'));
    expect(written(container)).toEqual(['Warm-up', 'Putting gate', 'Driver', 'Pressure finish']);
    sized(names[1]!, 140, 140);
    fireEvent(window, new Event('resize'));
    expect(written(container)).toHaveLength(5);
    expect(container.querySelector('.ch-h-plan__names')!.classList.contains('is-repeated')).toBe(true);
  });
  it('a player’s block is named by its drill, never by the drill’s note', () => {
    const load = previewPlayerHomePractice('published');
    if (load.status !== 'ready') throw new Error('ready');
    const next = load.data.next!;
    const noted = { ...load, data: { ...load.data, next: { ...next, stops: next.stops.map((s, i) => (i === 0 ? { ...s, line: 'Lag ladder · 10 balls from 30, 40 and 50 feet, finish inside 3' } : s)) } } };
    const p = playerTodaysPlan(noted, HOME_PLAN_NOW);
    if (p.kind !== 'plan') throw new Error('plan');
    expect(p.blocks[0]!.name).toBe('Lag ladder');
  });
});

describe('Today’s plan card', () => {
  const draw = (role: 'coach' | 'player', plan: string, withAction?: boolean) =>
    render(role === 'coach' ? <TodaysPlan who="coach" practice={previewHomePractice(plan)} serverNow={HOME_PLAN_NOW} withAction={withAction} /> : <TodaysPlan who="player" practice={previewPlayerHomePractice(plan)} serverNow={HOME_PLAN_NOW} withAction={withAction} />);

  it('draws every state a coach can be in', () => {
    for (const plan of HOME_PLAN_STATES) {
      const { container, unmount } = draw('coach', plan);
      expect(container.querySelector('[data-tile="plan"]') !== null, plan).toBe(plan !== 'unavailable');
      unmount();
    }
  });
  it('published: the big time with PM beside it, the label, a strip as wide as the minutes, the next block named', () => {
    const { container } = draw('coach', 'published');
    expect(container.querySelector('.ch-h-plan__time')!.textContent).toBe('3:30PM');
    const segs = [...container.querySelectorAll('.ch-h-plan__seg')] as HTMLElement[];
    expect(segs.map((s) => s.style.flexGrow)).toEqual(['60', '13', '7']);
    expect(segs.map((s) => s.getAttribute('data-state'))).toEqual(['next', 'later', 'later']);
    expect(segs[0]!.textContent).toBe('Putting rotation60 min');
    expect(segs[1]!.textContent).toBe('');
    expect(screen.getByRole('link', { name: 'Open today’s plan' })).toBeTruthy();
  });
  it('draft and updated carry their chip for the coach; a player never sees one', () => {
    draw('coach', 'draft');
    expect(screen.getByText('Draft')).toBeTruthy();
    cleanup();
    draw('player', 'published');
    expect(container_text()).not.toMatch(/Draft|Updated|Edits not published/);
  });
  it('empty cards: the title line and sentence by role; a coach’s action once, never a player’s', () => {
    draw('coach', 'none');
    expect(screen.getByText('No practice today')).toBeTruthy();
    expect(screen.getByText('A plan you publish shows here as the day’s blocks, in order.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'New plan' }).getAttribute('href')).toBe('/golf/dashboard/practice?new=1');
    cleanup();
    draw('coach', 'none', false);
    expect(screen.queryByRole('link', { name: 'New plan' })).toBeNull();
    cleanup();
    draw('player', 'none');
    expect(screen.getByText('When your coach posts a plan, the day shows here block by block.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    cleanup();
    draw('player', 'draft');
    expect(screen.getByText('No plan yet')).toBeTruthy();
    expect(screen.getByText('You’ll get an alert when your coach posts it.')).toBeTruthy();
    cleanup();
    draw('coach', 'open');
    expect(screen.getByText('No plan written yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'New plan' }).getAttribute('href')).toBe('/golf/dashboard/practice?new=1&event=e-today');
  });
  it('failed: its own error body; unavailable: nothing is drawn', () => {
    draw('coach', 'failed');
    expect(screen.getByText('Today’s plan didn’t load')).toBeTruthy();
    expect(screen.getByText('Your plans are safe.')).toBeTruthy();
    cleanup();
    const { container } = draw('coach', 'unavailable');
    expect(container.innerHTML).toBe('');
  });
});

function container_text() {
  return document.body.textContent ?? '';
}
