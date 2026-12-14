import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

/**
 * The owner's Roster picks of 2026-12-03 (P003, option A of each), on the coach's screens: who can play leads the phone list and
 * the team card counts away players (ROS-1); a row swipes to Message or availability, with a visible way for VoiceOver and a
 * keyboard (ROS-2); a new team's roster leads with its code (ROS-4); a join request says who is asking and one is decided on
 * the page (ROS-5); an old injury asks whether it still holds (ROS-6); the phone says when it was read and holds a pull to
 * refresh while a write is in flight (ROS-7); the desk has an Availability column and an Out filter (ROS-8).
 */

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn(), back: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard/roster' }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
vi.mock('@/app/golf/actions/roster', () => ({ removePlayerFromTeam: vi.fn() }));
const setPlayerAvailability = vi.fn();
vi.mock('@/app/golf/actions/team-management', () => ({
  updatePlayerStatus: vi.fn(),
  setPlayerAvailability: (...a: unknown[]) => setPlayerAvailability(...a),
  setPlayerAvailabilityCoachNote: vi.fn(),
}));
const acceptJoinRequest = vi.fn();
vi.mock('@/app/golf/actions/teams', () => ({ acceptJoinRequest: (...a: unknown[]) => acceptJoinRequest(...a), rejectJoinRequest: vi.fn(), getTeamJoinRequests: vi.fn() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));

import type { ChRoster, ChRosterPlayer } from '../../../data/roster';
import { PREVIEW_ROSTER_CRH, PREVIEW_ROSTER_ONE_REQUEST } from '../../../preview/fixtures-roster';
import { clearPeople } from '../../../shell/command/people';
import { ToastProvider } from '../../../ui/Toast';
import { Roster } from '../Roster';
import { AvailabilityPanel, type AvailabilityControl } from '../RosterPeek';
import { otherAvailability, rowSwipeActions } from '../RosterPhoneCrh';
import { availabilityQuiet, availabilitySince, inShow, isStaleInjury, requestAsked, requestFacts, STALE_INJURY_DAYS, updatedAtLabel } from '../format';

const media = (phone: boolean) =>
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({
        matches: (phone && query === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)') || query.includes('hover: hover'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList,
  );

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
/** Ava injured 25 days ago (old enough to ask about), Luca away since today; everyone else available. */
const OUT: ChRoster = {
  ...PREVIEW_ROSTER_CRH,
  renderedAt: '2026-12-03T21:52:00.000Z',
  players: PREVIEW_ROSTER_CRH.players.map((p) =>
    p.id === 'ava' ? { ...p, availability: 'injured', availabilityUpdated: ago(25), attention: null } : p.id === 'luca' ? { ...p, availability: 'away', availabilityUpdated: ago(0), attention: null } : p,
  ),
};

beforeEach(() => {
  clearPeople();
  window.sessionStorage.clear();
  push.mockClear();
  setPlayerAvailability.mockReset();
  setPlayerAvailability.mockResolvedValue({ success: true });
  acceptJoinRequest.mockReset();
  acceptJoinRequest.mockResolvedValue({ success: true });
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

const show = (data: ChRoster, phone: boolean) => {
  media(phone);
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Roster data={data} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
};
const card = (title: string) => screen.getByRole('heading', { name: title }).closest('.ch-surface') as HTMLElement;

describe('30190 ROS-1 · who can play leads the phone roster', () => {
  it('Can play holds the available players; Out holds injured and away together, each with its word and since when', () => {
    show(OUT, true);
    const canPlay = card('Can play');
    expect(within(canPlay).queryByText('Ava Lindqvist')).toBeNull();
    // Bug (BUGS.md, RosterPhoneCrh.tsx:115): an away player sat in Active.
    expect(within(canPlay).queryByText('Luca Ferraro')).toBeNull();
    expect(within(canPlay).getByText('Theo Marchetti')).toBeTruthy();
    const out = card('Out');
    expect(within(out).getByText('Ava Lindqvist')).toBeTruthy();
    expect(within(out).getByText('Luca Ferraro')).toBeTruthy();
    const words = [...out.querySelectorAll('.ch-rsx-out .ch-rsx-inj')].map((w) => w.textContent);
    expect(words.sort()).toEqual(['Away', 'Injured']);
    expect(within(out).getByText('since today')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Injured' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Active' })).toBeNull();
  });

  it('ROS-6 the Out row’s date turns amber once an injury is three weeks old', () => {
    show(OUT, true);
    const since = within(card('Out')).getByText(/^since [A-Z][a-z]{2} \d{1,2}$/);
    expect(since.classList.contains('is-stale')).toBe(true);
    expect(within(card('Out')).getByText('since today').classList.contains('is-stale')).toBe(false);
  });

  it('the team card counts who can play, injured and away', () => {
    show(OUT, true);
    // Seven active players, Mia inactive: five can play.
    expect(screen.getByText(/^5 can play · 1 injured · 1 away/)).toBeTruthy();
  });
});

describe('30191 ROS-2 · a row swipes to Message or availability', () => {
  const p = (over: Partial<ChRosterPlayer>) => ({ ...OUT.players[0]!, ...over });
  const swipe = { message: vi.fn(), mark: vi.fn(), actions: vi.fn() };

  it('right is Message; left is the two states the player is not in; an inactive player has Message only', () => {
    expect(rowSwipeActions(p({}), swipe).leading.label).toBe('Message');
    expect(rowSwipeActions(p({ availability: 'available' }), swipe).trailing.map((a) => a.label)).toEqual(['Injured', 'Away']);
    expect(rowSwipeActions(p({ availability: 'injured' }), swipe).trailing.map((a) => a.label)).toEqual(['Available', 'Away']);
    expect(rowSwipeActions(p({ availability: 'away' }), swipe).trailing.map((a) => a.label)).toEqual(['Available', 'Injured']);
    expect(rowSwipeActions(p({ status: 'inactive' }), swipe).trailing).toEqual([]);
    expect(otherAvailability(undefined)).toEqual(['injured', 'away']);
    // Injured is amber, Away plain, Available green: never red (red is for errors).
    expect(rowSwipeActions(p({ availability: 'available' }), swipe).trailing.map((a) => a.tone)).toEqual(['warn', 'plain']);
  });

  it('a swipe left on a row opens its availability; Injured writes through the shared action, which checks the coach', async () => {
    show(OUT, true);
    const name = within(card('Can play')).getByText('Theo Marchetti');
    const row = name.closest('.ch-swipe') as HTMLElement;
    const at = (el: Element, kind: 'pointerDown' | 'pointerMove' | 'pointerUp', t: number, x: number) => {
      const ev = createEvent[kind](el, { pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: x, clientY: 30 });
      Object.defineProperty(ev, 'timeStamp', { value: t });
      fireEvent(el, ev);
    };
    at(name, 'pointerDown', 1000, 300);
    at(name, 'pointerMove', 1100, 290);
    at(row, 'pointerMove', 1300, 200);
    at(row, 'pointerMove', 1500, 100);
    at(row, 'pointerUp', 1700, 100);
    const injured = within(row).getByRole('button', { name: 'Injured' });
    at(injured, 'pointerDown', 2000, 350);
    await act(async () => {
      fireEvent.click(injured);
    });
    expect(setPlayerAvailability).toHaveBeenCalledWith({ playerId: 'theo', availability: 'injured' });
  });

  it('VoiceOver and a keyboard get the same actions from the row’s Actions button, and the list says so once', async () => {
    show(OUT, true);
    expect(screen.getByText('Swipe a player for Message or availability. Hold for a peek.')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Actions for Ava Lindqvist' }));
    });
    const menu = await screen.findByRole('menu', { name: 'Actions for Ava Lindqvist' });
    const items = within(menu).getAllByRole('menuitem').map((i) => i.textContent);
    expect(items).toEqual(['Message', 'Mark available', 'Mark away']);
    expect(within(menu).getByRole('menuitem', { name: 'Message' }).getAttribute('href')).toBe('/golf/dashboard/messages?player=ava');
    await act(async () => {
      fireEvent.click(within(menu).getByRole('menuitem', { name: 'Mark available' }));
    });
    expect(setPlayerAvailability).toHaveBeenCalledWith({ playerId: 'ava', availability: 'available' });
  });

  it('30390 ROS-7 the shell’s pull to refresh is held off while the write is in flight, and let go when it answers', async () => {
    let answer: (v: unknown) => void = () => {};
    setPlayerAvailability.mockImplementation(() => new Promise((r) => (answer = r)));
    show(OUT, true);
    const main = screen.getByRole('main', { name: 'Roster' });
    expect(main.hasAttribute('data-ch-pull-hold')).toBe(false);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Actions for Ava Lindqvist' }));
    });
    await act(async () => {
      fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Mark away' }));
    });
    expect(main.getAttribute('data-ch-pull-hold')).toBe('true');
    await act(async () => answer({ success: true }));
    await waitFor(() => expect(main.hasAttribute('data-ch-pull-hold')).toBe(false));
  });
});

describe('ROS-4 · a new team’s roster leads with its code', () => {
  it('the phone shows the code, Share invite link (the OS sheet with the join link), Copy code, the steps and Email players instead', async () => {
    const share = vi.fn(async () => {});
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { share }));
    show({ ...OUT, players: [], requests: [], joinCode: '7QK2PD' }, true);
    const el = document.querySelector('[data-ch-code="CH-3301"]') as HTMLElement;
    expect(within(el).getByText('7QK2PD')).toBeTruthy();
    const keys = within(el).getAllByRole('button').map((b) => b.textContent);
    expect(keys).toEqual(['Share invite link', 'Copy code', 'Email players instead']);
    await act(async () => {
      fireEvent.click(within(el).getByRole('button', { name: 'Share invite link' }));
    });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: `${window.location.origin}/golf/join/7QK2PD` }));
    expect(within(el).getAllByRole('listitem')).toHaveLength(3);
    // The bar's Invite players steps aside while the card carries the primary.
    expect(screen.queryByRole('button', { name: 'Invite players' })).toBeNull();
  });
});

describe('30192 ROS-5 · join requests say who is asking', () => {
  it('class, handicap and when they asked', () => {
    expect(requestFacts({ classYear: 'Freshman', handicap: 4.2 })).toBe('Freshman · Handicap 4.2');
    expect(requestFacts({ classYear: null, handicap: 6.8 })).toBe('Handicap 6.8');
    expect(requestFacts({ classYear: null, handicap: null })).toBeNull();
    expect(requestAsked({ requested: '2 days ago' })).toBe('Asked 2 days ago');
  });

  it('one request is decided on the row: its facts, and Approve runs the same approval the sheet does', async () => {
    show(PREVIEW_ROSTER_ONE_REQUEST, true);
    const row = screen.getByRole('group', { name: 'Join request from Grace Liu' });
    expect(within(row).getByText('Freshman · Handicap 7.2')).toBeTruthy();
    expect(within(row).getByText('Asked yesterday')).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(row).getByRole('button', { name: 'Approve Grace Liu' }));
    });
    expect(acceptJoinRequest).toHaveBeenCalledWith('r1');
  });

  it('two or more keep the summary row that opens the sheet', () => {
    show(PREVIEW_ROSTER_CRH, true);
    expect(screen.queryByRole('group', { name: /^Join request from/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Approve / })).toBeNull();
  });
});

describe('30193 ROS-6 · an old injury asks whether it still holds', () => {
  const now = new Date('2026-12-03T17:00:00Z');
  const dayIso = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  it(`asks from ${STALE_INJURY_DAYS} days, never for away`, () => {
    expect(STALE_INJURY_DAYS).toBe(21);
    expect(isStaleInjury({ availability: 'injured', availabilityUpdated: dayIso(20) }, now, 'America/New_York')).toBe(false);
    expect(isStaleInjury({ availability: 'injured', availabilityUpdated: dayIso(21) }, now, 'America/New_York')).toBe(true);
    expect(isStaleInjury({ availability: 'away', availabilityUpdated: dayIso(40) }, now, 'America/New_York')).toBe(false);
    expect(isStaleInjury({ availability: 'injured', availabilityUpdated: null }, now, 'America/New_York')).toBe(false);
  });

  it('since when reads today, a weekday inside the week, then the date', () => {
    expect(availabilitySince(dayIso(0), now, 'America/New_York')).toBe('since today');
    expect(availabilitySince('2026-11-30T17:00:00Z', now, 'America/New_York')).toBe('since Mon');
    expect(availabilitySince('2026-11-12T17:00:00Z', now, 'America/New_York')).toBe('since Nov 12');
    expect(availabilitySince(null, now, 'America/New_York')).toBeNull();
  });

  it('the profile asks, and each answer is the shared availability write', () => {
    const set = vi.fn();
    const control: AvailabilityControl = { set, pending: false };
    const ava = { ...OUT.players.find((x) => x.id === 'ava')! };
    render(<AvailabilityPanel p={ava} control={control} tz="America/New_York" />);
    expect(screen.getByText('Is Ava still injured?')).toBeTruthy();
    expect(screen.getByText('Marked injured 25 days ago.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Still injured' }));
    expect(set).toHaveBeenLastCalledWith(ava, 'injured');
    fireEvent.click(screen.getByRole('button', { name: 'Ava’s available' }));
    expect(set).toHaveBeenLastCalledWith(ava, 'available');
  });

  it('the desk’s panel asks too, beside the table', async () => {
    show(OUT, false);
    const who = within(screen.getByRole('table', { name: 'Roster' })).getByText('Ava Lindqvist').closest('button')!;
    await act(async () => {
      fireEvent.click(who);
    });
    const ask = await screen.findByRole('group', { name: 'Is Ava still injured?' });
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Still injured' }));
    });
    expect(setPlayerAvailability).toHaveBeenCalledWith({ playerId: 'ava', availability: 'injured' });
  });

  it('a recent injury is not asked about', () => {
    const ava = { ...OUT.players.find((x) => x.id === 'ava')!, availabilityUpdated: ago(3) };
    render(<AvailabilityPanel p={ava} control={{ set: vi.fn(), pending: false }} tz="America/New_York" />);
    expect(screen.queryByText(/still injured\?/)).toBeNull();
  });
});

describe('31590 ROS-7 · when the phone roster was read', () => {
  it('"Updated 4:52 PM" on the team’s clock, in the device’s format', () => {
    expect(updatedAtLabel('2026-12-03T21:52:00.000Z', 'America/New_York', '12')).toBe('Updated 4:52 PM');
    expect(updatedAtLabel('2026-12-03T21:52:00.000Z', 'America/New_York', '24')).toBe('Updated 16:52');
    expect(updatedAtLabel(undefined, 'America/New_York')).toBeNull();
  });

  it('rides the team’s line under the title (finding 22, 10 Dec 2026)', () => {
    show(OUT, true);
    const stamp = screen.getByText('· Updated 4:52 PM', { exact: false });
    expect(stamp.textContent).toBe('\u00a0· Updated 4:52 PM');
    expect(stamp.parentElement!.className).toContain('ch-large-title__context');
  });
});

describe('30194 ROS-8 · the desk’s Availability column and Out filter', () => {
  it('filters: Out is the active players injured or away', () => {
    const p = (status: 'active' | 'inactive', availability: 'available' | 'injured' | 'away') => ({ status, availability });
    expect(inShow(p('active', 'injured'), 'out')).toBe(true);
    expect(inShow(p('active', 'away'), 'out')).toBe(true);
    expect(inShow(p('active', 'available'), 'out')).toBe(false);
    expect(inShow(p('inactive', 'injured'), 'out')).toBe(false);
    expect(inShow(p('active', 'injured'), 'active')).toBe(true);
    expect(availabilityQuiet([p('active', 'available')], 'active')).toBe(true);
    expect(availabilityQuiet([p('active', 'away')], 'active')).toBe(false);
    expect(availabilityQuiet([p('inactive', 'available')], 'inactive')).toBe(true);
    expect(availabilityQuiet([p('inactive', 'available'), p('active', 'available')], 'all')).toBe(false);
  });

  it('the column says availability, never team status beside it (D-58), and Out narrows the table to who is out', async () => {
    show(OUT, false);
    const table = screen.getByRole('table', { name: 'Roster' });
    expect(within(table).getByRole('columnheader', { name: 'Availability' })).toBeTruthy();
    expect(within(table).queryByRole('columnheader', { name: 'Status' })).toBeNull();
    // Bug (BUGS.md, Roster.tsx:812-817): the Status column drew "Active" beside "Injured".
    expect(within(table).queryByText('Active')).toBeNull();
    const avaRow = within(table).getByText('Ava Lindqvist').closest('[role="row"]') as HTMLElement;
    expect(within(avaRow).getByText('Injured')).toBeTruthy();
    expect(within(avaRow).getByText(/^since /)).toBeTruthy();
    // The line under the name no longer repeats the word (the column holds it).
    expect(avaRow.querySelector('.ch-rs-who__m')!.textContent).not.toMatch(/Injured/);
    const theoRow = within(table).getByText('Theo Marchetti').closest('[role="row"]') as HTMLElement;
    expect(within(theoRow).getByText('Available')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Out · 2' }));
    });
    const names = [...screen.getByRole('table', { name: 'Roster' }).querySelectorAll('.ch-rs-who b')].map((b) => b.textContent);
    expect(names.sort()).toEqual(['Ava Lindqvist', 'Luca Ferraro']);
  });

  it('with nobody out the column goes, as one status did (QA-13)', () => {
    show(PREVIEW_ROSTER_CRH, false);
    expect(screen.getByRole('table', { name: 'Roster' }).classList.contains('is-one-status')).toBe(true);
  });
});
