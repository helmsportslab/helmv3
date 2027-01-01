import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard/coachhelm' }));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));

import type { ChDeepDive } from '../../../../data/coachhelm-dive-shape';
import { correctionsOf } from '../../../../data/coachhelm-engine-shape';
import { PREVIEW_DIVE } from '../../../../preview/fixtures-coachhelm-views';
import { ToastProvider } from '../../../../ui/Toast';
import { CorrectionWritesProvider } from '../../Corrections';
import { DeepDive } from '../DeepDive';

const data: ChDeepDive = {
  ...PREVIEW_DIVE,
  list: PREVIEW_DIVE.list.map((i) => ({ ...i, base: { ...i.base, engine: { ...i.base.engine, corrections: correctionsOf(i.base.id, { role: 'player', latest: null, laterRounds: null }) } } })) as ChDeepDive['list'],
};
const rows = () => [...document.querySelectorAll<HTMLButtonElement>('.ch-hd-it')];
const dossier = () => within(document.querySelector<HTMLElement>('.ch-hd-dos')!);
const show = (status: 'recorded' | 'failed') =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CorrectionWritesProvider value={{ record: vi.fn(async () => ({ status })) as never }}>
          <DeepDive load={{ status: 'ready', data }} />
        </CorrectionWritesProvider>
      </ToastProvider>
    </LazyMotion>,
  );

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe('an answer on a read (Is this read right?)', () => {
  it('still stands when the player opens another read and comes back', async () => {
    const u = userEvent.setup();
    show('recorded');
    await u.click(rows()[0]!);
    await u.click(dossier().getByRole('button', { name: /^Good read/ }));
    expect(await screen.findByText('Your answer: Good read.')).toBeTruthy();
    await u.click(rows()[1]!);
    expect(screen.queryByText('Your answer: Good read.')).toBeNull();
    await u.click(rows()[0]!);
    expect(screen.getByText('Your answer: Good read.')).toBeTruthy();
  });

  it('one that did not save is not claimed on the way back', async () => {
    const u = userEvent.setup();
    show('failed');
    await u.click(rows()[0]!);
    await u.click(dossier().getByRole('button', { name: /^Good read/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    await u.click(rows()[1]!);
    await u.click(rows()[0]!);
    expect(screen.queryByText('Your answer: Good read.')).toBeNull();
  });
});
