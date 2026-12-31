import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ChPlayerPracticeHome } from '../../../data/practice-home-shape';

// On a player's desk the next practice, "didn't load" and the scores still waiting to send were each put in the same grid cell, so
// they printed over one another. They now share one column.
vi.mock('../../../lib/use-phone', async (real) => ({ ...(await real<object>()), useChPhone: () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/practice' }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));

import { PlayerPracticeHome } from '../PlayerPracticeHome';

const data: ChPlayerPracticeHome = {
  next: { title: 'Thursday practice', context: 'Thursday', when: '2:00 to 4:00', focus: '', group: null, stops: [], planHref: '/golf/dashboard/practice', planId: null, version: null },
  week: [],
  upcoming: [],
  past: [],
} as unknown as ChPlayerPracticeHome;

describe('Practice: the player’s left column on a desk', () => {
  it('holds the next practice and what sits under it in one place, in order', () => {
    render(<PlayerPracticeHome data={data} below={<p>Scores waiting to send</p>} />);
    const next = screen.getByRole('region', { name: 'Next practice' });
    const note = screen.getByText('Scores waiting to send');
    const lead = note.parentElement!;
    expect(lead.className).toBe('ch-prc-ply__lead');
    expect(lead.contains(next)).toBe(true);
  });
  it('is one stacked column on a desk and leaves a phone’s page as it was', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/practice.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\n\.ch-prc-ply__lead \{\s*display: contents;/);
    expect(css).toMatch(/\.ch-prc--ply\.has-next > \.ch-prc-ply__lead \{\s*display: flex;\s*flex-direction: column;/);
  });
});
