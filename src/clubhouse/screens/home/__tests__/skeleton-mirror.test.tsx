import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ on: false }));
const role = vi.hoisted(() => ({ is: 'coach' as 'coach' | 'player' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../shell/context', async (real) => ({ ...(await real<object>()), useClubhouseRole: () => role.is }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn() }));

import { PREVIEW_HOME, PREVIEW_HOME_NOW } from '../../../preview/fixtures';
import { previewHomePractice, previewPlayerHomePractice } from '../../../preview/fixtures-home-practice';
import { PREVIEW_PLAYER_HOME } from '../../../preview/fixtures-player-home';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import '../../../__tests__/dialog-polyfill';
import { CoachHome } from '../CoachHome';
import { HomeSkeleton } from '../HomeSkeleton';
import { PlayerHome } from '../PlayerHome';

/**
 * Home's loading outline against the loaded page (every-page-37), as Practice and Rounds have: the same cards, in the same order, under
 * the same names, for each reader on the phone and the desk. A card added to the board without its outline fails here. The heights are
 * CSS and need a browser (`npm run clubhouse:perf`), so they are not measured in this file.
 */
afterEach(cleanup);

const frame = (node: ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <PhoneChromeProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </PhoneChromeProvider>
    </ToastProvider>
  </LazyMotion>
);

const board = (on: boolean) => document.querySelector(on ? '.ch-h-board.is-phone' : '.ch-h-board:not(.is-phone)')!;
/** Every card on a board: which it is, and the name it carries (Up next names itself in a kicker the loaded card words by its state). */
const cards = (on: boolean) =>
  [...board(on).querySelectorAll<HTMLElement>('[data-tile]')].map((t) => (t.dataset.tile === 'upnext' ? 'upnext' : `${t.dataset.tile}: ${t.querySelector('.ch-h-tile__title')?.textContent}`));

describe.each([
  ['coach', false],
  ['coach', true],
  ['player', false],
  ['player', true],
] as const)('Home loads in its own slots: %s, phone %s', (who, on) => {
  it('draws every card the loaded board draws, in order, under the same names', () => {
    phone.on = on;
    role.is = who;
    render(frame(who === 'coach' ? <CoachHome data={{ ...PREVIEW_HOME, clock: undefined }} now={PREVIEW_HOME_NOW} practice={previewHomePractice('published')} /> : <PlayerHome data={PREVIEW_PLAYER_HOME} now={PREVIEW_HOME_NOW} practice={previewPlayerHomePractice('published')} />));
    const loaded = cards(on);
    expect(loaded.length).toBeGreaterThan(4);
    cleanup();
    render(frame(<HomeSkeleton />));
    expect(cards(on)).toEqual(loaded);
  });
});
