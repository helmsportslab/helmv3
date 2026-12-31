// @vitest-environment jsdom
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What a Settings save may and may not do, on both sizes: a state typed in full keeps its own code, only what changed is
 * sent, an old Try again never undoes a newer choice, a save with no answer claims nothing, and the wrong field is the
 * one marked and focused.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ getFeedback: () => undefined, addBreadcrumb: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));
vi.mock('@/app/golf/actions/message-safety', () => ({
  listBlockedGolfUsers: vi.fn(async () => ({ success: true, available: true, people: [{ userId: 'u9', name: 'Avery Lee', blockedAt: '2026-12-01' }] })),
  unblockGolfUser: vi.fn(async () => ({ success: true })),
}));

import '../../../__tests__/dialog-polyfill';
import { coachData, playerData, PREVIEW_STAFF } from '../../../preview/fixtures-settings';
import { PhoneChromeProvider, usePhoneChromeState } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { useRouting } from '../hooks';
import { keepSaved } from '../live';
import { SettingsView } from '../SettingsView';
import type { ChDevice, ChReminders, ChResult, ChScoring, ChSettingsData, ChSettingsSection, ChSettingsWrites, ChTeamInfo } from '../model';

const okw = (): Promise<ChResult> => Promise.resolve({ success: true });
const fail = (error?: string): Promise<ChResult> => Promise.resolve({ success: false, error });

function makeWrites(over: Partial<ChSettingsWrites> = {}): ChSettingsWrites {
  const names = ['saveProfile', 'changeEmail', 'changePassword', 'setDelivery', 'setDigest', 'setRoutingCell', 'setRoutingAll', 'setRoutingQuiet', 'saveScoring', 'saveReminders', 'saveTeam', 'saveGolf', 'leaveTeam', 'requestJoin', 'cancelRequest', 'setCoachHelmCoach', 'setCoachHelmTeam', 'deleteAccount'] as const;
  return {
    ...(Object.fromEntries(names.map((n) => [n, vi.fn(okw)])) as unknown as ChSettingsWrites),
    uploadAvatar: vi.fn(async () => ({ success: true, data: { url: 'https://x.test/a.png' } })),
    comingEvents: vi.fn(async () => ({ success: true, data: { count: 0, next: null } })),
    regenerateCode: vi.fn(async () => ({ success: true, data: { joinCode: 'R4T8W2PL' } })),
    savePhilosophy: vi.fn(async (id: string | null) => ({ success: true, data: { id: id ?? 'ph1' } })),
    signOut: vi.fn(async () => {}),
    cleanupAfterDelete: vi.fn(async () => {}),
    refresh: vi.fn(),
    staff: {
      list: vi.fn(async () => ({ success: true, data: PREVIEW_STAFF.slice(0, 1) })),
      pending: vi.fn(async () => ({ success: true, data: [] })),
      invite: vi.fn(),
      approve: vi.fn(okw),
      decline: vi.fn(okw),
    },
    ...over,
  };
}

const device: ChDevice = { native: false, push: { status: 'unsubscribed', pending: false, subscribe: async () => ({ ok: true }), unsubscribe: async () => ({ ok: true }) } };

const SIZES = ['desktop', 'iPhone'] as const;
type Size = (typeof SIZES)[number];
const realMatchMedia = window.matchMedia;
const asSize = (size: Size) => {
  window.matchMedia = ((q: string) => ({ matches: size === 'iPhone' && q.includes('max-width: 820px'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as never;
};
beforeEach(() => {
  window.history.replaceState(null, '', '/golf/dashboard/settings');
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
});

function SlotHost() {
  const { setSlot } = usePhoneChromeState();
  return <div ref={setSlot} />;
}
function open(size: Size, section: ChSettingsSection, data: ChSettingsData, over: Partial<ChSettingsWrites> = {}) {
  asSize(size);
  const writes = makeWrites(over);
  const view = (d: ChSettingsData) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <SlotHost />
            <SettingsView data={d} writes={writes} device={device} initialSection={section} opened onDeleted={vi.fn()} />
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>
  );
  const r = render(view(data));
  return { writes, user: userEvent.setup(), serve: (d: ChSettingsData) => r.rerender(view(d)) };
}
type User = ReturnType<typeof userEvent.setup>;

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`) as HTMLElement | null;
const toast = async (c: string) => {
  await waitFor(() => expect(code(c)?.querySelector('.ch-toast__body')).toBeTruthy());
  return code(c)!;
};
const bodyOf = (el: HTMLElement) => el.querySelector('.ch-toast__body')!.textContent!;
const region = (name: string) => screen.findByRole('region', { name });

/** The form that holds these fields, and its Save: the card on desktop, the edit sheet on the iPhone. */
async function form(size: Size, user: User, card: string, row: RegExp) {
  const group = await region(card);
  if (size === 'desktop') return { box: within(group), save: 'Save changes' };
  await user.click(within(group).getByRole('button', { name: row }));
  return { box: within(await screen.findByRole('dialog', { name: card === 'Profile' ? 'Profile' : card })), save: 'Save' };
}
const press = async (user: User, f: Awaited<ReturnType<typeof form>>) => user.click(f.box.getByRole('button', { name: f.save }));
const retype = async (user: User, field: HTMLElement, text: string) => {
  await user.clear(field);
  await user.type(field, text);
};
const golfData = (over: object): ChSettingsData => {
  const d = playerData(true);
  return { ...d, golf: d.golf && !d.golf.error ? { value: { ...d.golf.value, ...over }, error: false } : d.golf };
};

describe.each(SIZES)('Settings saves · %s', (size) => {
  describe('State', () => {
    it.each([
      ['Nevada', 'NV'],
      ['nebraska', 'NE'],
      ['nv', 'NV'],
      ['West Virginia', 'WV'],
      // A home address on a military base abroad has one of these three.
      ['ae', 'AE'],
    ])('Golf details: "%s" saves as %s', async (typed, stored) => {
      const { user, writes } = open(size, 'golf', playerData(true));
      const f = await form(size, user, 'Golf details', /^State/);
      await retype(user, f.box.getByLabelText('State'), typed);
      await press(user, f);
      await waitFor(() => expect(writes.saveGolf).toHaveBeenCalledTimes(1));
      expect(vi.mocked(writes.saveGolf).mock.calls[0]![0].state).toBe(stored);
    });

    it('Golf details: a saved handicap out of range can be corrected', async () => {
      const { user, writes } = open(size, 'golf', golfData({ handicap: '99', handicapIndex: '' }));
      const f = await form(size, user, 'Golf details', /^State/);
      await user.clear(f.box.getByLabelText('Handicap index'));
      await press(user, f);
      await waitFor(() => expect(writes.saveGolf).toHaveBeenCalledTimes(1));
      expect(vi.mocked(writes.saveGolf).mock.calls[0]![0]).toMatchObject({ handicap: '', handicapIndex: '' });
    });

    it('Golf details: a saved handicap out of range does not stop another field', async () => {
      const { user, writes } = open(size, 'golf', golfData({ handicap: '99', handicapIndex: '' }));
      const f = await form(size, user, 'Golf details', /^State/);
      await retype(user, f.box.getByLabelText('Hometown'), 'Durham');
      await press(user, f);
      await waitFor(() => expect(writes.saveGolf).toHaveBeenCalledTimes(1));
      expect(vi.mocked(writes.saveGolf).mock.calls[0]![0]).toMatchObject({ hometown: 'Durham', handicap: '99' });
    });

    it('Team details: "Nevada" saves as NV', async () => {
      const { user, writes } = open(size, 'team', coachData());
      const f = await form(size, user, 'Team details', /^School/);
      await retype(user, f.box.getByLabelText('State'), 'Nevada');
      await press(user, f);
      await waitFor(() => expect(writes.saveTeam).toHaveBeenCalledTimes(1));
      expect(vi.mocked(writes.saveTeam).mock.calls[0]![0].org!.state).toBe('NV');
    });

    it('a saved state that is not a code stays as it is while another field is saved', async () => {
      const { user, writes } = open(size, 'golf', golfData({ state: 'N. Carolina' }));
      const f = await form(size, user, 'Golf details', /^State/);
      await retype(user, f.box.getByLabelText('Hometown'), 'Durham');
      await press(user, f);
      await waitFor(() => expect(writes.saveGolf).toHaveBeenCalledTimes(1));
      expect(vi.mocked(writes.saveGolf).mock.calls[0]![0]).toMatchObject({ hometown: 'Durham', state: 'N. Carolina' });
    });
  });

  describe('the wrong field is marked, and Save goes to it', () => {
    it.each([
      ['Handicap index', '99', 'CH-8113'],
      ['Graduation year', '1901', 'CH-8114'],
      ['State', 'Nevad', 'CH-8115'],
    ])('Golf details: %s', async (label, typed, problem) => {
      const { user, writes } = open(size, 'golf', playerData(true));
      const f = await form(size, user, 'Golf details', /^State/);
      const field = f.box.getByLabelText(label);
      await retype(user, field, typed);
      // Somewhere else has the focus when Save is pressed.
      f.box.getByLabelText('Hometown').focus();
      await press(user, f);
      expect(writes.saveGolf).not.toHaveBeenCalled();
      await waitFor(() => expect(document.activeElement).toBe(field));
      expect(field).toHaveAttribute('aria-invalid', 'true');
      const words = document.getElementById(field.getAttribute('aria-describedby')!)!;
      expect(words).toHaveAttribute('role', 'alert');
      expect(words).toHaveAttribute('data-ch-code', problem);
    });

    it('Team details: the team name, then the state', async () => {
      const { user, writes } = open(size, 'team', coachData());
      const f = await form(size, user, 'Team details', /^Team name/);
      const name = f.box.getByLabelText('Team name');
      const state = f.box.getByLabelText('State');
      await user.clear(name);
      await retype(user, state, 'ZZ');
      await press(user, f);
      await waitFor(() => expect(document.activeElement).toBe(name));
      expect(name).toHaveAttribute('aria-invalid', 'true');
      await user.type(name, 'Varsity');
      await press(user, f);
      await waitFor(() => expect(document.activeElement).toBe(state));
      expect(state).toHaveAttribute('aria-invalid', 'true');
      expect(writes.saveTeam).not.toHaveBeenCalled();
    });

    it('Team details: the school name', async () => {
      const { user, writes } = open(size, 'team', coachData());
      const f = await form(size, user, 'Team details', /^School/);
      const school = f.box.getByLabelText('Name');
      await user.clear(school);
      f.box.getByLabelText('State').focus();
      await press(user, f);
      await waitFor(() => expect(document.activeElement).toBe(school));
      expect(school).toHaveAttribute('aria-invalid', 'true');
      expect(document.getElementById(school.getAttribute('aria-describedby')!)).toHaveAttribute('data-ch-code', 'CH-8109');
      expect(writes.saveTeam).not.toHaveBeenCalled();
    });

    it('Profile: the empty name', async () => {
      const { user, writes } = open(size, 'account', playerData(true));
      const f = await form(size, user, 'Profile', /^Name and photo/);
      const last = f.box.getByLabelText('Last name');
      await user.clear(last);
      f.box.getByLabelText('First name').focus();
      await press(user, f);
      await waitFor(() => expect(document.activeElement).toBe(last));
      expect(last).toHaveAttribute('aria-invalid', 'true');
      expect(writes.saveProfile).not.toHaveBeenCalled();
    });

    it('a state is not called wrong while it is still being typed', async () => {
      const { user } = open(size, 'golf', playerData(true));
      const f = await form(size, user, 'Golf details', /^State/);
      await retype(user, f.box.getByLabelText('State'), 'Nev');
      expect(code('CH-8115')).toBeNull();
      await user.type(f.box.getByLabelText('State'), 'ada');
      await user.tab();
      expect(code('CH-8115')).toBeNull();
    });
  });

  describe('two devices', () => {
    it('Golf details: a save starts from what this page showed, though the page read newer details meanwhile', async () => {
      const { user, writes, serve } = open(size, 'golf', golfData({ hometown: 'Charlotte', phone: '555-0100' }));
      const f = await form(size, user, 'Golf details', /^State/);
      await retype(user, f.box.getByLabelText('Hometown'), 'Durham');
      serve(golfData({ hometown: 'Charlotte', phone: '555-0199' }));
      await press(user, f);
      await waitFor(() => expect(writes.saveGolf).toHaveBeenCalledTimes(1));
      const [next, was] = vi.mocked(writes.saveGolf).mock.calls[0]! as unknown as [Record<string, string>, Record<string, string>];
      expect(next.hometown).toBe('Durham');
      // Phone is the same on both sides, so it is not part of the save.
      expect(was).toMatchObject({ hometown: 'Charlotte', phone: next.phone });
    });

    it('Profile: the save says what this page showed', async () => {
      const { user, writes } = open(size, 'account', playerData(true));
      const f = await form(size, user, 'Profile', /^Name and photo/);
      await user.type(f.box.getByLabelText('First name'), 'x');
      await press(user, f);
      await waitFor(() => expect(writes.saveProfile).toHaveBeenCalledTimes(1));
      const [next, was] = vi.mocked(writes.saveProfile).mock.calls[0]! as unknown as [Record<string, string>, Record<string, string>];
      expect(next.firstName).toBe(`${was.firstName}x`);
      expect(next.lastName).toBe(was.lastName);
    });
  });

  describe('Try again', () => {
    it('an old Try again leaves a newer CoachHelm choice alone', async () => {
      // Off fails, then the coach turns it off and on again themselves: On is the newer choice.
      const setCoachHelmTeam = vi.fn<(on: boolean) => Promise<ChResult>>().mockImplementationOnce(() => fail('nope')).mockImplementation(okw);
      const { user } = open(size, 'coachhelm', coachData(), { setCoachHelmTeam });
      const sw = await screen.findByRole('switch', { name: 'CoachHelm for the whole team' });
      await user.click(sw);
      const old = await toast('CH-8021');
      expect(sw).toBeChecked();
      await user.click(sw);
      await waitFor(() => expect(setCoachHelmTeam).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(sw).toBeEnabled());
      await user.click(sw);
      await waitFor(() => expect(setCoachHelmTeam).toHaveBeenCalledTimes(3));
      await waitFor(() => expect(sw).toBeEnabled());
      await user.click(within(old).getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText(/changed this again/)).toBeTruthy();
      expect(setCoachHelmTeam).toHaveBeenCalledTimes(3);
      expect(sw).toBeChecked();
    });

    it('an old Try again on a form leaves a newer save alone', async () => {
      const saveGolf = vi.fn<ChSettingsWrites['saveGolf']>().mockImplementationOnce(() => fail('nope')).mockImplementation(okw);
      const { user } = open(size, 'golf', playerData(true), { saveGolf });
      let f = await form(size, user, 'Golf details', /^State/);
      await retype(user, f.box.getByLabelText('Hometown'), 'Durham');
      await press(user, f);
      await toast('CH-8016');
      await retype(user, f.box.getByLabelText('Hometown'), 'Raleigh');
      await press(user, f);
      await waitFor(() => expect(saveGolf).toHaveBeenCalledTimes(2));
      await screen.findByText('Golf details saved');
      // Found again: the notice moves out of the sheet when the sheet closes.
      await user.click(within(await toast('CH-8016')).getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText(/changed this again/)).toBeTruthy();
      expect(saveGolf).toHaveBeenCalledTimes(2);
      f = await form(size, user, 'Golf details', /^State/);
      expect(f.box.getByLabelText('Hometown')).toHaveValue('Raleigh');
    });
  });

  it('Try again on one cancelled request still works after another was cancelled', async () => {
    const d = playerData(false);
    const m = (d.membership as { value: { requests: object[] } }).value;
    const requests = [
      { id: 'a', teamName: 'Wake Forest Golf', createdAt: '2026-10-12T15:00:00Z' },
      { id: 'b', teamName: 'Elon Golf', createdAt: '2026-10-13T15:00:00Z' },
    ];
    const cancelRequest = vi.fn<ChSettingsWrites['cancelRequest']>().mockImplementationOnce(() => fail('nope')).mockImplementation(okw);
    const { user } = open(size, 'golf', { ...d, membership: { value: { ...m, requests }, error: false } } as ChSettingsData, { cancelRequest });
    const cancel = () => screen.getAllByRole('button', { name: /^Cancel/ });
    await waitFor(() => expect(cancel()).toHaveLength(2));
    await user.click(cancel()[0]!);
    const old = await toast('CH-8019');
    await user.click(cancel()[1]!);
    await waitFor(() => expect(screen.queryByText('Elon Golf')).toBeNull());
    await user.click(within(old).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(cancelRequest).toHaveBeenCalledTimes(3));
    expect(cancelRequest.mock.calls[2]![0]).toBe('a');
    await waitFor(() => expect(screen.queryByText('Wake Forest Golf')).toBeNull());
  });

  describe('a save with no answer', () => {
    it.each([
      ['a dropped connection', () => Promise.reject(new TypeError('Load failed'))],
      ['no reason', () => fail()],
    ])('a switch never says the old value is back (%s)', async (_why, answer) => {
      const { user } = open(size, 'coachhelm', coachData(), { setCoachHelmTeam: vi.fn(answer) });
      await user.click(await screen.findByRole('switch', { name: 'CoachHelm for the whole team' }));
      const words = bodyOf(await toast('CH-8021'));
      expect(words).not.toMatch(/back where it was/);
      expect(words).toMatch(/may have saved/);
    });

    it('a CoachHelm autosave never says the old value is back', async () => {
      const { user } = open(size, 'coachhelm', coachData(), { savePhilosophy: vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))) });
      if (size === 'desktop') await user.click(await screen.findByRole('radio', { name: 'More alerts' }));
      else {
        await user.click(await screen.findByRole('button', { name: /^Alert sensitivity/ }));
        await user.click(await screen.findByRole('radio', { name: 'More alerts' }));
      }
      const words = bodyOf(await toast('CH-8022'));
      expect(words).not.toMatch(/back where it was/);
      expect(words).toMatch(/may have saved/);
    });
  });
});

describe('Settings saves · iPhone says Saved', () => {
  const savedIn = async (row: HTMLElement) => waitFor(() => expect(within(row).getByText('Saved')).toBeTruthy());
  const rowOf = (el: HTMLElement) => el.closest('.ch-setm-row') as HTMLElement;

  it('a switch, a picker and a CoachHelm setting each say it by their own row', async () => {
    const { user } = open('iPhone', 'coachhelm', coachData());
    const sw = await screen.findByRole('switch', { name: 'CoachHelm for the whole team' });
    await user.click(sw);
    await savedIn(rowOf(sw));
    await user.click(screen.getByRole('button', { name: /^Alert sensitivity/ }));
    await user.click(await screen.findByRole('radio', { name: 'More alerts' }));
    await savedIn(await screen.findByRole('button', { name: /^Alert sensitivity/ }));
  });

  it('Notifications: quiet mode, and a kind’s switch in its sheet', async () => {
    const { user } = open('iPhone', 'notifications', coachData());
    const quiet = await screen.findByRole('switch', { name: 'Quiet mode' });
    await user.click(quiet);
    await savedIn(rowOf(quiet));
    await user.click(quiet);
    await user.click(screen.getByRole('button', { name: /^Messages/ }));
    const email = within(await screen.findByRole('dialog', { name: 'Messages' })).getByRole('switch', { name: 'Push' });
    await user.click(email);
    await savedIn(rowOf(email));
  });

  it('Team: the default tees and Send reminders', async () => {
    const { user } = open('iPhone', 'team', coachData());
    await user.click(await screen.findByRole('button', { name: /^Default tees/ }));
    await user.click(await screen.findByRole('radio', { name: 'Gold' }));
    await savedIn(await screen.findByRole('button', { name: /^Default tees/ }));
    const send = screen.getByRole('switch', { name: 'Send reminders' });
    await user.click(send);
    await savedIn(rowOf(send));
  });

  it('Notifications: a player’s quiet hours for CoachHelm, and the weekly email', async () => {
    const { user } = open('iPhone', 'notifications', playerData(true));
    const quiet = (await screen.findAllByRole('switch')).at(-1)!;
    await user.click(quiet);
    await savedIn(rowOf(quiet));
    cleanup();
    const coach = open('iPhone', 'notifications', coachData());
    const weekly = await screen.findByRole('switch', { name: /^Weekly/ });
    await coach.user.click(weekly);
    await savedIn(rowOf(weekly));
  });
});

describe('Settings saves · what the page shows after a Try again', () => {
  const base = coachData();
  const scoring = (base.scoring as { value: ChScoring }).value;
  const reminders = (base.reminders as { value: ChReminders }).value;
  const team = (base.team as { value: ChTeamInfo }).value;
  /** A save that lands on a page which has read newer values since the save was made. */
  const land = async (now: ChSettingsData, save: (w: ChSettingsWrites) => Promise<unknown>) => {
    let d = now;
    await save(keepSaved(makeWrites(), (next) => (d = typeof next === 'function' ? next(d) : next)));
    return d as unknown as Record<string, { value: Record<string, unknown> }>;
  };

  it('team defaults keep the newer choice beside the one that landed', async () => {
    const d = await land({ ...base, scoring: { value: { ...scoring, defaultTees: 'gold' }, error: false } } as ChSettingsData, (w) => w.saveScoring({ ...scoring, timezone: 'America/Denver' }, scoring));
    expect(d.scoring!.value).toMatchObject({ defaultTees: 'gold', timezone: 'America/Denver' });
  });

  it('reminders keep the newer time', async () => {
    const d = await land({ ...base, reminders: { value: { ...reminders, earlyHours: 71 }, error: false } }, (w) => w.saveReminders({ ...reminders, enabled: !reminders.enabled }, reminders));
    expect(d.reminders!.value).toMatchObject({ earlyHours: 71, enabled: !reminders.enabled });
  });

  it('team details keep the newer school details', async () => {
    const now = { ...base, team: { value: { ...team, org: { ...team.org!, city: 'Newer' } }, error: false } } as ChSettingsData;
    const d = await land(now, (w) => w.saveTeam({ ...team, name: 'Varsity', org: { ...team.org!, state: 'VA' } }, team));
    expect(d.team!.value).toMatchObject({ name: 'Varsity', org: { city: 'Newer', state: 'VA' } });
    expect(d.teamName).toBe('Varsity');
  });

  it('one channel of a kind keeps the other choices read since', async () => {
    const p = playerData(true);
    const pref = { in_app: true, push: true, email: true };
    const now = { ...p, playerRouting: { value: { prefs: { goal_missed: { ...pref, email: false } }, quiet: false }, error: false } } as ChSettingsData;
    const d = await land(now, (w) => w.setRoutingAll({ goal_missed: pref, goal_achieved: { ...pref, push: false } }, { categories: ['goal_achieved'], channel: 'push', on: false }));
    expect(d.playerRouting!.value.prefs).toMatchObject({ goal_missed: { email: false }, goal_achieved: { push: false } });
  });

  it('a kind’s Try again leaves a newer choice on another channel alone', async () => {
    const setRoutingAll = vi.fn<ChSettingsWrites['setRoutingAll']>().mockImplementationOnce(() => fail('nope')).mockImplementation(okw);
    asSize('desktop');
    const writes = makeWrites({ setRoutingAll });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>{children}</ToastProvider>
      </LazyMotion>
    );
    // One read for the whole page, as the page holds it.
    const read = { prefs: {}, quiet: false };
    const { result } = renderHook(() => useRouting(read, writes), { wrapper });
    await act(() => result.current.setGroup('goals', ['goal_achieved'], 'push', false, 'Couldn’t change goals') as Promise<never>);
    await act(async () => result.current.setCell('goal_missed', 'email', false));
    await act(async () => result.current.setCell('goal_achieved', 'email', false));
    const user = userEvent.setup();
    await user.click(within(await toast('CH-8008')).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(result.current.prefs.goal_achieved?.push).toBe(false));
    expect(result.current.prefs.goal_missed?.email).toBe(false);
    expect(result.current.prefs.goal_achieved?.email).toBe(false);
  });

  it('Send reminders’ Try again leaves a newer reminder time alone, and the time’s leaves the switch alone', async () => {
    const saveReminders = vi.fn<ChSettingsWrites['saveReminders']>().mockImplementationOnce(() => fail('nope')).mockImplementation(okw);
    const { user } = open('iPhone', 'team', coachData(), { saveReminders });
    const row = () => screen.findByRole('button', { name: /^First reminder/ });
    const before = (await row()).textContent;
    await user.click(await row());
    const sheet = within(await screen.findByRole('dialog', { name: /First reminder/ }));
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(sheet.getByRole('slider'), { target: { value: String(reminders.earlyHours + 1) } });
    await user.click(sheet.getByRole('button', { name: 'Save' }));
    await toast('CH-8015');
    await user.click(sheet.getByRole('button', { name: 'Cancel' }));
    const discard = screen.queryByRole('button', { name: /^Discard/ });
    if (discard) await user.click(discard);
    const send = await screen.findByRole('switch', { name: 'Send reminders' });
    await user.click(send);
    await waitFor(() => expect(saveReminders).toHaveBeenCalledTimes(2));
    await user.click(within(await toast('CH-8015')).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(saveReminders).toHaveBeenCalledTimes(3));
    const [next, was] = saveReminders.mock.calls[2]!;
    expect(next).toEqual({ ...was, earlyHours: reminders.earlyHours + 1 });
    expect(next.enabled).toBe(false);
    expect(screen.getByRole('switch', { name: 'Send reminders' })).not.toBeChecked();
    expect(before).toBeTruthy();
  });
});

describe('Settings saves · today’s iPhone screens that had no test', () => {
  it('Blocked people: the row counts them, the sheet names them, and Unblock takes the person off', async () => {
    const { user } = open('iPhone', 'account', coachData());
    await user.click(await screen.findByRole('button', { name: /^Blocked people 1/ }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Blocked people' }));
    await user.click(sheet.getByRole('button', { name: 'Unblock' }));
    expect(await screen.findByText('Avery is unblocked')).toBeTruthy();
    await waitFor(() => expect(sheet.queryByText('Avery Lee')).toBeNull());
    expect(sheet.getByText(/You haven’t blocked anyone/)).toBeTruthy();
  });

  it('CoachHelm: a slider saves once, a moment after it stops', async () => {
    const { writes } = open('iPhone', 'coachhelm', coachData());
    const slider = (await screen.findByRole('slider', { name: 'Minimum rounds' })) as HTMLInputElement;
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(slider, { target: { value: '7' } });
    fireEvent.change(slider, { target: { value: '8' } });
    expect(writes.savePhilosophy).not.toHaveBeenCalled();
    await waitFor(() => expect(writes.savePhilosophy).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(vi.mocked(writes.savePhilosophy).mock.calls[0]![1]).toEqual({ minRoundsForSignal: 8 });
  });

  it.each(SIZES)('Golf details: a double tap on Save makes one save · %s', async (size) => {
    let land: (r: ChResult) => void = () => {};
    const { user, writes } = open(size, 'golf', playerData(true), { saveGolf: vi.fn(() => new Promise<ChResult>((r) => (land = r))) });
    const f = await form(size, user, 'Golf details', /^State/);
    await retype(user, f.box.getByLabelText('Hometown'), 'Durham');
    const save = f.box.getByRole('button', { name: f.save });
    await user.dblClick(save);
    expect(writes.saveGolf).toHaveBeenCalledTimes(1);
    land({ success: true });
  });
});
