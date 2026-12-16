import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

/**
 * Coach audit 13 Nov 2026 (§8 #1): a pick went to the player's profile, so the side panel never left the first player.
 * The cards this was written for are gone (#2955: desk Roster has one layout, the list), so it holds for the list's
 * rows: a click on a row's player shows them in the panel and goes nowhere, and Command-Enter opens their profile.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }) }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
vi.mock('@/app/golf/actions/roster', () => ({ removePlayerFromTeam: vi.fn() }));
vi.mock('@/app/golf/actions/team-management', () => ({ updatePlayerStatus: vi.fn(), setPlayerAvailability: vi.fn() }));
vi.mock('@/app/golf/actions/teams', () => ({ acceptJoinRequest: vi.fn(), rejectJoinRequest: vi.fn(), getTeamJoinRequests: vi.fn() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));

import { PREVIEW_ROSTER } from '../../../preview/fixtures-roster';
import { clearPeople } from '../../../shell/command/people';
import { ToastProvider } from '../../../ui/Toast';
import { Roster } from '../Roster';

beforeEach(() => {
  clearPeople();
  push.mockClear();
  window.sessionStorage.clear();
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) => ({ matches: query.includes('hover: hover'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => cleanup());

const show = () =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Roster data={PREVIEW_ROSTER} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
/** Each row's player key (the table's primary control). */
const picks = () => [...document.querySelectorAll<HTMLButtonElement>('.ch-rs-row .ch-rs-who')];
const nameOf = (pick: HTMLElement) => pick.querySelector('b')!.textContent!;
/** The panel's player: the newest heading (one leaving still animates out beside it). */
const panelName = () => [...document.querySelectorAll('.ch-rs-body h2')].at(-1)?.textContent;

describe('a roster row', () => {
  it('has no card layout: the list is the one desk layout', () => {
    show();
    expect(document.querySelector('.ch-rs-faces, .ch-rs-face')).toBeNull();
    expect(document.querySelector('[aria-label="Team view"], [aria-label="Layout"]')).toBeNull();
    expect(picks().length).toBe(PREVIEW_ROSTER.players.filter((p) => p.status === 'active').length);
  });

  it('a click on its player shows them in the panel, and goes nowhere', () => {
    show();
    const second = picks()[1]!;
    expect(panelName()).not.toBe(nameOf(second));
    fireEvent.click(second);
    expect(panelName()).toBe(nameOf(second));
    expect(push).not.toHaveBeenCalled();
  });

  it('a second click on the same row keeps it in the panel', () => {
    show();
    const second = picks()[1]!;
    fireEvent.click(second);
    fireEvent.click(second);
    expect(panelName()).toBe(nameOf(second));
  });

  it('Command-Enter on a focused row opens the player’s profile, kept from Roster', () => {
    show();
    const second = picks()[1]!;
    second.focus();
    fireEvent.keyDown(second, { key: 'Enter', metaKey: true });
    expect(push).toHaveBeenCalledTimes(1);
    expect(String(push.mock.calls[0]![0])).toMatch(/\/golf\/dashboard\/stats\?player=/);
    // Opened from Roster, the profile keeps Roster in the sidebar and as its way back (§8 #7).
    expect(String(push.mock.calls[0]![0])).toMatch(/[?&]from=roster(&|$)/);
  });

  // F-21 (audit 2026-11-19, WCAG 2.5.3): the row's player is named by what it shows, not an aria-label that left that
  // out; what a click does is its description.
  it('says what a click does', () => {
    show();
    const pick = picks()[0]!;
    expect(pick.hasAttribute('aria-label')).toBe(false);
    expect(document.getElementById(pick.getAttribute('aria-describedby') ?? '')?.textContent).toMatch(/Shows in the panel/);
  });
});
