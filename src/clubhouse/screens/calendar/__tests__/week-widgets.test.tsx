import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChCalEvent, ChCalPerson } from '../model';
import { DayLine, OpenTimes, RoadTo, WeekBrief, WeekHours } from '../week-widgets';

const ev = (o: Partial<ChCalEvent> & { id: string; date: string }): ChCalEvent => ({ title: o.id, type: 'practice', start: 15, end: 17, people: [], allDay: false, location: null, ...o }) as unknown as ChCalEvent;
const now = { date: '2026-10-07', hour: 10 };
const range = { from: '2026-09-01', to: '2026-11-30' };
const light = { rise: 7, set: 18, golden: 17 };
const cup = ev({ id: 'Cup', date: '2026-10-12', type: 'tournament', allDay: true, start: null, end: null });
const lift = ev({ id: 'Lift', date: '2026-10-08', start: 7, end: 8 });
afterEach(cleanup);

describe('the brief on the green head', () => {
  it('opens the next event, today and the competition', () => {
    const [onOpen, onDay] = [vi.fn(), vi.fn()];
    render(<WeekBrief events={[lift, cup]} now={now} range={range} light={light} onOpen={onOpen} onDay={onDay} />);
    const [next, sun, far] = screen.getAllByRole('button');
    fireEvent.click(next!);
    fireEvent.click(sun!);
    fireEvent.click(far!);
    expect(onOpen.mock.calls).toEqual([['Lift', '2026-10-08'], ['Cup', '2026-10-12']]);
    expect(onDay).toHaveBeenCalledWith('2026-10-07');
    expect(sun!.textContent).toContain('8 h of light left');
    expect(far!.textContent).toContain('Mon');
  });

  it('names a competition once when it is also the next event', () => {
    render(<WeekBrief events={[cup]} now={now} range={range} light={light} onOpen={vi.fn()} onDay={vi.fn()} />);
    expect(screen.getAllByText('Cup')).toHaveLength(1);
  });

  it('leaves out light the sun never gives', () => {
    render(<WeekBrief events={[]} now={now} range={range} light={{ rise: null, set: null, golden: null } as never} onOpen={vi.fn()} onDay={vi.fn()} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('days that were not read', () => {
  const far = { from: '2026-12-01', to: '2027-02-28' };
  it('claims no next event, competition or open time', () => {
    const people = new Map([['a', { id: 'a', name: 'A' }]]) as unknown as Map<string, ChCalPerson>;
    const late = ev({ id: 'Late cup', date: '2026-12-10', type: 'tournament' });
    render(
      <>
        <WeekBrief events={[late]} now={now} range={far} light={light} onOpen={vi.fn()} onDay={vi.fn()} />
        <RoadTo events={[late]} now={now} range={far} onOpen={vi.fn()} />
        <OpenTimes events={[late]} people={people} terms={{}} now={now} range={far} light={() => light} onNew={vi.fn()} />
      </>,
    );
    expect(screen.queryByText('Late cup')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});

describe('the widgets', () => {
  it('opens a day from its bar, and says what is on it', () => {
    const onDay = vi.fn();
    render(<WeekHours events={[lift]} date={now.date} now={now} range={range} mine={false} onDay={onDay} />);
    fireEvent.click(screen.getByRole('button', { name: 'Thu, Oct 8: practice 1 h. Open the day' }));
    expect(onDay).toHaveBeenCalledWith('2026-10-08');
  });

  it('says how far it looked when no competition is ahead', () => {
    render(<RoadTo events={[lift]} now={now} range={range} onOpen={vi.fn()} />);
    expect(screen.getByText(/through Nov 30/)).toBeTruthy();
  });

  it('starts a new event at an open time, and says when classes did not load', () => {
    const onNew = vi.fn();
    const people = new Map([['a', { id: 'a', name: 'A' }]]) as unknown as Map<string, ChCalPerson>;
    render(<OpenTimes events={[]} people={people} terms={null} now={now} range={range} light={() => light} onNew={onNew} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Plan it$/ })[0]!);
    expect(onNew).toHaveBeenCalledWith('2026-10-07', [15, 17]);
    expect(screen.getByText(/didn’t load/)).toBeTruthy();
  });

  it('reads the day line out', () => {
    render(<DayLine light={light} events={[ev({ id: 'Range', date: now.date })]} now={now} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/Sunrise 7.*sunset 6.*8 h of light left.*Range, 3/);
  });
});
