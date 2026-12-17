import { beforeEach } from 'vitest';
import { firstViewKey } from '../lib/motion-glide';

/**
 * The hero figures count to their value on a screen's first view in a session (owner 2026-12-16;
 * ui/__tests__/HeroCount.test.tsx covers the count). A test that reads the drawn figures calls this at the top level, so
 * every test starts with the session having already seen those screens.
 */
export function seenFirstViews(screens: readonly string[] = ['home', 'stats-team', 'stats-player', 'rounds']): void {
  beforeEach(() => {
    for (const screen of screens) sessionStorage.setItem(firstViewKey(`count:${screen}`), '1');
  });
}
