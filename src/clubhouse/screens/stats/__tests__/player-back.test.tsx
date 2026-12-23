import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
const query = vi.hoisted(() => ({ current: '' }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(query.current), usePathname: () => '/golf/dashboard/stats' }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn() }));

// The phone top bar draws into the shell's slot; here it is a button that runs its Back.
vi.mock('../../../shell/phone-chrome', async (real) => ({
  ...(await real<typeof import('../../../shell/phone-chrome')>()),
  PhoneTop: (p: { back?: { label: string; onBack: () => void } }) => (p.back ? <button onClick={p.back.onBack}>{`Back to ${p.back.label}`}</button> : null),
}));

import { chTrailLeft, chTrailShown } from '../../../lib/back-to';
import { chNavPath } from '../../../lib/nav-path';
import { PREVIEW_PLAYER_SHS } from '../../../preview/fixtures-stats-redesign';
import { asDesktop, asPhone, painted, resetAddress, tree } from './_shs-harness';
import { StatsPlayer } from '../StatsPlayer';

/** QUAL-C31: Back on a player's phone page steps to the page that opened it, and opens the page it names when nothing of ours came before. */
const open = (address: string) => {
  window.history.pushState({}, '', address);
  chTrailShown(chNavPath(window.location.pathname, window.location.search), false);
};
const show = async () => {
  render(tree(<StatsPlayer data={PREVIEW_PLAYER_SHS} coachId="c1" />));
  await painted('sg');
};
let go: ReturnType<typeof vi.spyOn>;
let clock = Date.now();
beforeEach(() => {
  asPhone();
  resetAddress();
  chTrailLeft();
  query.current = '';
  clock += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  asDesktop();
  vi.restoreAllMocks();
  router.push.mockClear();
  router.replace.mockClear();
});

describe('Back on a player’s phone page (QUAL-C31)', () => {
  it('from Team stats: one step back, to the place in the list', async () => {
    open('/golf/dashboard/stats');
    open('/golf/dashboard/stats?player=p1');
    await show();
    await userEvent.click(screen.getByRole('button', { name: 'Back to Team' }));
    expect(go).toHaveBeenCalledWith(-1);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('opened cold: Team stats itself, never whatever the browser showed before', async () => {
    open('/golf/dashboard/stats?player=p1');
    await show();
    await userEvent.click(screen.getByRole('button', { name: 'Back to Team' }));
    expect(go).not.toHaveBeenCalled();
    expect(String(router.push.mock.calls[0]?.[0])).toMatch(/^\/golf\/dashboard\/stats/);
  });

  it('from Roster: the button says Roster and steps back to it', async () => {
    query.current = 'player=p1&from=roster';
    open('/golf/dashboard/roster');
    open('/golf/dashboard/stats?player=p1&from=roster');
    await show();
    await userEvent.click(screen.getByRole('button', { name: 'Back to Roster' }));
    expect(go).toHaveBeenCalledWith(-1);
    expect(router.push).not.toHaveBeenCalled();
  });
});
