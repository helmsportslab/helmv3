import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Animations off (design guide, must-meets): what is added after the page has loaded is there at once, with no fade. */
const choice = vi.hoisted(() => ({ showAnimations: false }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => choice }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/calendar', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_CALENDAR } from '../../../preview/fixtures-calendar';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import type { ChCalendarData } from '../../../data/calendar';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const page = (data: ChCalendarData) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        <Calendar data={data} />
      </div>
    </ToastProvider>
  </LazyMotion>
);
/** The Needs attention key's opacity two frames after it comes onto a page that had nothing to say. */
async function keyComesIn() {
  const r = render(page({ ...PREVIEW_CALENDAR, events: [] }));
  expect(document.querySelector('.ch-cal-key')).toBeNull();
  r.rerender(page(PREVIEW_CALENDAR));
  for (let i = 0; i < 3; i++) await new Promise((f) => requestAnimationFrame(f));
  return Number(document.querySelector<HTMLElement>('.ch-cal-key')!.style.opacity);
}

describe('Needs attention, once something needs it', () => {
  it('is there at once with Animations off', async () => {
    choice.showAnimations = false;
    expect(await keyComesIn()).toBe(1);
  });

  it('fades in otherwise', async () => {
    choice.showAnimations = true;
    expect(await keyComesIn()).toBeLessThan(1);
  });
});
