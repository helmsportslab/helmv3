// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { collectRoutes, storyRoutes } from '../routes.mjs';
import { planStories } from '../stories.mjs';

const routes = storyRoutes(await collectRoutes());

describe('Storybook covers the app', () => {
  it('has a story for every screen, and none for a screen that is gone', () => {
    const { missing, gone } = planStories(routes);
    expect(missing, 'add the screen to .storybook/screens').toEqual([]);
    expect(gone, 'take the screen out of .storybook/screens').toEqual([]);
  });

  it('gives each story of a screen its own name', () => {
    for (const { route, stories } of planStories(routes).screens) {
      const names = stories.map((s) => s.name);
      expect(names.length, route).toBeGreaterThan(0);
      expect(new Set(names).size, route).toBe(names.length);
    }
  });

  it('names a new screen that nobody gave a story', () => {
    const extra = { ...routes[0], section: 'Clubhouse', route: '/golf/dashboard/brand-new' };
    expect(planStories([...routes, extra]).missing.join()).toContain('/golf/dashboard/brand-new');
  });

  it('names a new screen whose address needs a value', () => {
    const extra = { ...routes[0], section: 'BaseballHelm', route: '/baseball/dashboard/brand-new/[id]' };
    expect(planStories([...routes, extra]).missing.join()).toContain('[id]');
  });
});
