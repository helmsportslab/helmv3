import { describe, expect, it } from 'vitest';
import { FIRST_TIME_STARTERS, findingFigure, findingTone, movedLabel, setupRows } from '../home-a';

describe('option A home: the Since Monday figure', () => {
  it('a percentage wins', () => {
    expect(findingFigure('Downhill putts from 4 to 6 feet dropped to 58%')).toBe('58%');
    expect(findingFigure('Putts from 3 to 6 feet fell to 71.5%')).toBe('71.5%');
  });
  it('otherwise the first count', () => {
    expect(findingFigure('Theo Marchetti has 3 rounds under 72 in a row')).toBe('3');
  });
  it('a date’s day is not the figure', () => {
    expect(findingFigure('Qualifier on Oct 6, 2 players haven’t replied')).toBe('2');
    expect(findingFigure('2 players haven’t replied for Jan 12')).toBe('2');
  });
  it('no number, no figure (never a made-up one)', () => {
    expect(findingFigure('Practice plan for Thursday is missing')).toBeNull();
    expect(findingFigure('Qualifier on Oct 6')).toBeNull();
  });
});

describe('option A home: tone and label', () => {
  it('maps the pulse’s tones', () => {
    expect(findingTone('positive')).toBe('gain');
    expect(findingTone('attention')).toBe('loss');
    expect(findingTone('neutral')).toBe('info');
  });
  it('counts one thing and many', () => {
    expect(movedLabel(1)).toBe('1 thing moved since Monday');
    expect(movedLabel(3)).toBe('3 things moved since Monday');
  });
});

describe('option A home: the first-time rows', () => {
  it('a roster, no round, nothing scheduled: roster done, round and schedule to do', () => {
    const rows = setupRows({ rosterCount: 12, scheduledThisWeek: false });
    expect(rows.map((r) => [r.id, r.done, r.action])).toEqual([
      ['roster', true, null],
      ['round', false, 'Log'],
      ['schedule', false, 'Add'],
    ]);
    expect(rows[0]!.sub).toBe('12 players');
    expect(rows[1]!.href).toBe('/golf/dashboard/rounds/new');
    expect(rows[2]!.href).toBe('/golf/dashboard/calendar?new=1');
  });
  it('an event this week marks the schedule done', () => {
    const rows = setupRows({ rosterCount: 1, scheduledThisWeek: true });
    expect(rows[0]!.sub).toBe('1 player');
    expect(rows[2]).toMatchObject({ id: 'schedule', done: true, href: null, action: null });
  });
  it('an unread calendar leaves the schedule row out instead of calling it empty', () => {
    expect(setupRows({ rosterCount: 8, scheduledThisWeek: null }).map((r) => r.id)).toEqual(['roster', 'round']);
    expect(setupRows(undefined).map((r) => r.id)).toEqual(['roster', 'round']);
  });
  it('the first-time starters need no stats', () => {
    expect(FIRST_TIME_STARTERS.map((s) => s.text)).toEqual(['What can you do?', 'Plan a first practice', 'How do players log a round?']);
  });
});
