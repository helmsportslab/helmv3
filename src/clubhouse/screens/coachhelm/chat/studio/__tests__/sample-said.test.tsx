// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Studio } from '..';
import { SampleSaid } from '../sample-said';
import type { StudioPart } from '../types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

afterEach(cleanup);

// 16 Dec 2026: an SG card said "9 rounds each" in its head and "9 rounds · Sep 1 to Nov 30 · computed Dec 10" under it.
const ranking: StudioPart = {
  kind: 'ranking',
  data: {
    label: 'Strokes gained',
    signed: true,
    highlight: null,
    rows: [
      { rank: 1, id: 'a', label: 'Off the tee', display: '+0.3', of: '9 rounds', value: 0.3, pct: 30, tone: 'good' as const },
      { rank: 2, id: 'b', label: 'Putting', display: '−0.4', of: '9 rounds', value: -0.4, pct: 40, tone: 'loss' as const },
    ],
  },
};

describe('a sample said once', () => {
  it('a bare block keeps "9 rounds each" in its head', () => {
    const { container } = render(<Studio part={ranking} size="full" />);
    expect(container.querySelector('.ch-aks-title')?.textContent).toContain('9 rounds each');
  });

  it('inside a card whose provenance line says the sample, the head and the rows do not repeat it', () => {
    const { container } = render(
      <SampleSaid.Provider value>
        <Studio part={ranking} size="full" />
      </SampleSaid.Provider>,
    );
    expect(container.textContent).not.toContain('9 rounds');
  });
});
