import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn(async () => ({ ok: true })) }));

import type { ChInsight } from '../../../../data/coachhelm-shape';
import type { ChTeamPlayer } from '../../../../data/coachhelm-team-shape';
import { PREVIEW_TEAM_BOARD } from '../../../../preview/fixtures-coachhelm-team';
import { ToastProvider } from '../../../../ui/Toast';
import { useFocusActions } from '../../parts';
import type { ChCoachHelmWrites } from '../../writes';
import { ReadPanel } from '../panels';

/**
 * The read sheet's comparison ladder (stats and charts audit 2026-11-15, CH-23): a signed figure such as strokes gained stands
 * either side of zero. Bars were once `width: v / max`, so a negative value drew nothing at all.
 */
afterEach(cleanup);

const PLAYER = PREVIEW_TEAM_BOARD.players.list[0] as ChTeamPlayer;
const BASE = PLAYER.reads.needs[0] as ChInsight;
const writes: ChCoachHelmWrites = { assign: vi.fn(async () => ({ success: true })), dismiss: vi.fn(async () => ({ success: true })), undo: vi.fn(async () => ({ success: true })) };
const Wrap = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{children}</ToastProvider>
  </LazyMotion>
);
function Sheet({ read }: { read: ChInsight }) {
  const fa = useFocusActions(writes);
  return <ReadPanel read={read} player={PLAYER} fa={fa} roster={[{ id: PLAYER.id }]} onClose={() => {}} />;
}

const ladder = (compare: NonNullable<ChInsight['compare']>) => {
  const { container } = render(
    <Wrap>
      <Sheet read={{ ...BASE, value: compare.unit === '%' ? `${compare.own}%` : String(compare.own), compare }} />
    </Wrap>,
  );
  const at = (sel: string) => parseFloat((container.querySelector(sel) as HTMLElement).style.getPropertyValue('--ch-x'));
  const run = container.querySelector('.ch-gap__run') as HTMLElement;
  return { you: at('.ch-gap__you'), tour: at('.ch-gap__tick.is-tour'), team: container.querySelector('.ch-gap__tick.is-team') ? at('.ch-gap__tick.is-team') : null, run: { left: parseFloat(run.style.left), width: parseFloat(run.style.width) } };
};

describe('ReadPanel comparison · signed figures either side of zero (CH-23)', () => {
  it('−0.8 stands left of zero and +0.3 right of it, each as far as its value, with the distance between them drawn', () => {
    const { you, tour, team, run } = ladder({ own: -0.8, team: null, tour: 0.3, higherBetter: true, unit: '' });
    expect(you).toBeLessThan(50);
    expect(tour).toBeGreaterThan(50);
    expect((50 - you) / (tour - 50)).toBeCloseTo(0.8 / 0.3, 1);
    expect(team).toBeNull();
    expect(run.left).toBeCloseTo(you, 1);
    expect(run.width).toBeCloseTo(tour - you, 1);
  });

  it('a share stands at its own place from 0 to 100', () => {
    expect(ladder({ own: 40, team: 50, tour: 60, higherBetter: true, unit: '%' })).toMatchObject({ you: 40, team: 50, tour: 60 });
  });

  it('better is always to the right, so a figure where lower is better runs the other way', () => {
    const { you, tour } = ladder({ own: 2, team: null, tour: 1, higherBetter: false, unit: '' });
    expect(tour).toBeGreaterThan(you);
  });
});
