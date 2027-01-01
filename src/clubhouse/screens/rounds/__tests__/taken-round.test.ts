import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteOpenedFromLibrary, openedFromLibrary, takeOpenedRound } from '../return-state';

const ROUND = 'A0000000-0000-4000-8000-000000000001';

/** The unit project has no window: a session store of its own, which a test can block. */
function store() {
  const kept = new Map<string, string>();
  return {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
}

describe('takeOpenedRound', () => {
  beforeEach(() => vi.stubGlobal('sessionStorage', store()));
  afterEach(() => vi.unstubAllGlobals());

  it('gives the round just opened once, in lower case, then null', () => {
    noteOpenedFromLibrary(ROUND);
    expect(takeOpenedRound()).toBe(ROUND.toLowerCase());
    expect(takeOpenedRound()).toBeNull();
  });

  it('leaves the note Back reads', () => {
    noteOpenedFromLibrary(ROUND);
    takeOpenedRound();
    expect(openedFromLibrary(ROUND)).toBe(true);
  });

  it('gives null when no round was opened', () => {
    expect(takeOpenedRound()).toBeNull();
  });

  it('gives null when storage is blocked', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    noteOpenedFromLibrary(ROUND);
    expect(takeOpenedRound()).toBeNull();
  });
});
