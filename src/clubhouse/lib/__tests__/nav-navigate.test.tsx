/** Motion audit I-1: a navigation the code makes pushes or pops as a tap would; a change of query does neither. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chNavigate, chNavKind, chNavShown, chStayTo, classifyNav } from '../nav-motion';

const DASH = '/golf/dashboard';

beforeEach(() => {
  vi.useFakeTimers();
  window.matchMedia = ((q: string) => ({ matches: !q.includes('reduced-motion') })) as unknown as typeof window.matchMedia;
});

afterEach(() => vi.useRealTimers());

function on(path: string) {
  chNavShown(path);
  vi.runAllTimers(); // the last kind lapses
}

describe('chNavigate', () => {
  it('pushes into a detail page and pops back to its parent', () => {
    on(`${DASH}/qualifiers`);
    chNavigate(`${DASH}/qualifiers/abc`);
    expect(chNavKind()).toBe('push');
    on(`${DASH}/qualifiers/abc`);
    chNavigate(`${DASH}/qualifiers`, { replaced: true });
    expect(chNavKind()).toBe('pop');
  });

  it('leaves a query change and a view switch alone', () => {
    on(`${DASH}/calendar`);
    chNavigate(`${DASH}/calendar?date=2026-10-14`);
    expect(chNavKind()).toBe('fade');
    chStayTo(() => chNavigate(`${DASH}/practice/plan/1`));
    expect(chNavKind()).toBe('fade');
  });

  it('a page of its own on a parent’s route returns to it as a pop', () => {
    expect(classifyNav({ from: `${DASH}/stats?player`, to: `${DASH}/stats`, tabRoots: [`${DASH}/stats`] })).toBe('pop');
  });
});
