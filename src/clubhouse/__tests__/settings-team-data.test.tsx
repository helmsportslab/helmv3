import { existsSync } from 'node:fs';
import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * A coach's downloads listed in one place, with a way to them from Delete account (settings-76), and a new email that
 * is still waiting on its link, read from the account's own record so it shows after a reload (settings-80).
 */

const hapticSpy = vi.hoisted(() => vi.fn());
const track = vi.hoisted(() => ({ report: vi.fn(), trail: vi.fn() }));
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: track.report, chTrail: track.trail, chTagSession: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ getFeedback: () => undefined, addBreadcrumb: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));
// The School calendar card reads its own dates (CAL-C30, school-calendar-settings.test.tsx): a team with none set, so no read here fails.
vi.mock('../data/class-day', async (orig) => ({ ...(await orig<typeof import('../data/class-day')>()), loadTeamTerms: vi.fn(async () => []), loadTeamBreaks: vi.fn(async () => []) }));

import { ToastProvider } from '../ui/Toast';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { SettingsView } from '../screens/settings/SettingsView';
import { waitingEmail, type ChDevice, type ChResult, type ChSettingsData, type ChSettingsSection, type ChSettingsWrites } from '../screens/settings/model';
import { TEAM_DATA } from '../screens/settings/team-data';
import { PREVIEW_STAFF, coachData, playerData } from '../preview/fixtures-settings';
import './dialog-polyfill';

const ok = (): Promise<ChResult> => Promise.resolve({ success: true });

function makeWrites(): ChSettingsWrites {
  return {
    saveProfile: vi.fn(ok),
    uploadAvatar: vi.fn(() => Promise.resolve({ success: true, data: { url: 'https://x.test/a.png' } })),
    changeEmail: vi.fn(ok),
    changePassword: vi.fn(ok),
    setDelivery: vi.fn(ok),
    setDigest: vi.fn(ok),
    setRoutingCell: vi.fn(ok),
    setRoutingAll: vi.fn(ok),
    setRoutingQuiet: vi.fn(ok),
    saveScoring: vi.fn(ok),
    changeTimezone: vi.fn(ok),
    comingEvents: vi.fn(() => Promise.resolve({ success: true, data: { count: 0, next: null } })),
    saveReminders: vi.fn(ok),
    saveTeam: vi.fn(ok),
    regenerateCode: vi.fn(() => Promise.resolve({ success: true, data: { joinCode: 'R4T8W2PL' } })),
    saveGolf: vi.fn(ok),
    leaveTeam: vi.fn(ok),
    requestJoin: vi.fn(ok),
    cancelRequest: vi.fn(ok),
    setCoachHelmCoach: vi.fn(ok),
    setCoachHelmTeam: vi.fn(ok),
    savePhilosophy: vi.fn((id: string | null) => Promise.resolve({ success: true, data: { id: id ?? 'ph1' } })),
    staff: {
      list: vi.fn(() => Promise.resolve({ success: true, data: PREVIEW_STAFF.slice(0, 1) })),
      pending: vi.fn(() => Promise.resolve({ success: true, data: [] })),
      invite: vi.fn(() => Promise.resolve({ success: true, data: { token: 't', code: 'STAFF7QX', role: 'coach' as const, hours: 72 } })),
      approve: vi.fn(ok),
      decline: vi.fn(ok),
      change: vi.fn(ok),
      openInvites: vi.fn(() => Promise.resolve({ success: true, data: [] })),
      cancelInvite: vi.fn(ok),
    },
    deleteAccount: vi.fn(ok),
    signOut: vi.fn(() => Promise.resolve()),
    cleanupAfterDelete: vi.fn(() => Promise.resolve()),
    refresh: vi.fn(),
  };
}

const device: ChDevice = { native: false, push: { status: 'unsubscribed', pending: false, subscribe: vi.fn(), unsubscribe: vi.fn() } as unknown as ChDevice['push'] };

function show(section: ChSettingsSection, data: ChSettingsData = coachData()) {
  const user = userEvent.setup();
  const writes = makeWrites();
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <SettingsView data={data} writes={writes} device={device} initialSection={section} opened onDeleted={vi.fn()} />
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
  return { user, writes };
}

const realMatchMedia = window.matchMedia;
function onPhone() {
  window.matchMedia = ((q: string) => ({ matches: /max-width/.test(q), media: q, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia;
}
afterEach(() => {
  window.matchMedia = realMatchMedia;
});

const links = (el: HTMLElement) => within(el).getAllByRole('link').map((a) => a.getAttribute('href'));

describe('Your team’s data', () => {
  it('every link is a real page', () => {
    for (const d of TEAM_DATA) expect(existsSync(`src/app/golf/(dashboard)/dashboard/${d.href.replace('/golf/dashboard/', '')}/page.tsx`), d.href).toBe(true);
  });

  it('the desk lists all six downloads', async () => {
    show('team');
    const card = await screen.findByRole('region', { name: 'Your team’s data' });
    expect(links(card)).toEqual(TEAM_DATA.map((d) => d.href));
    expect(within(card).getByText('Roster')).toBeTruthy();
  });

  it('the phone lists the ones it can export, and says where the roster is', async () => {
    onPhone();
    show('team');
    const group = await screen.findByRole('region', { name: 'Your team’s data' });
    expect(links(group)).toEqual(TEAM_DATA.filter((d) => d.phone).map((d) => d.href));
    expect(links(group)).not.toContain('/golf/dashboard/roster');
    expect(within(group).getByText(/The roster exports from GolfHelm on a computer/)).toBeTruthy();
  });

  it('Delete account offers a coach the downloads first', async () => {
    const { user, writes } = show('account');
    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    await user.click(await screen.findByRole('button', { name: 'Download your team’s data first' }));
    expect(await screen.findByRole('region', { name: 'Your team’s data' })).toBeTruthy();
    expect(writes.deleteAccount).not.toHaveBeenCalled();
  });

  it('a player has no team downloads to offer', async () => {
    const { user } = show('account', playerData(true));
    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    expect(await screen.findByLabelText('Type delete to confirm')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Download your team/ })).toBeNull();
  });

  it('the phone’s delete sheet has the same way out', async () => {
    onPhone();
    const { user, writes } = show('account');
    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Delete your account?' });
    await user.click(within(ask).getByRole('button', { name: 'Delete account' }));
    await user.click(await screen.findByRole('button', { name: 'Download your team’s data first' }));
    expect(await screen.findByRole('region', { name: 'Your team’s data' })).toBeTruthy();
    expect(writes.deleteAccount).not.toHaveBeenCalled();
  });
});

describe('a new email that waits on its link', () => {
  const now = Date.parse('2026-12-23T18:00:00Z');
  const user = { email: 'maya.reyes@unc.edu', new_email: 'maya@new.edu', email_change_sent_at: '2026-12-23T17:30:00Z' };

  it('reads it from the account for a day, then says nothing', () => {
    expect(waitingEmail(user, now)).toBe('maya@new.edu');
    expect(waitingEmail({ ...user, email_change_sent_at: '2026-12-22T17:30:00Z' }, now)).toBeNull();
    expect(waitingEmail({ ...user, new_email: '' }, now)).toBeNull();
    expect(waitingEmail({ ...user, email_change_sent_at: undefined }, now)).toBeNull();
    expect(waitingEmail({ ...user, new_email: 'Maya.Reyes@unc.edu' }, now)).toBeNull();
    expect(waitingEmail(null, now)).toBeNull();
  });

  it.each(['desk', 'phone'])('the %s shows it on opening, and sends it again to the same address', async (where) => {
    if (where === 'phone') onPhone();
    const { user: u, writes } = show('account', { ...coachData(), newEmail: 'maya@new.edu' });
    expect(await screen.findByText(/Waiting for you to confirm maya@new\.edu/)).toBeTruthy();
    await u.click(screen.getByRole('button', { name: where === 'phone' ? 'Send the link again' : 'Send again' }));
    await waitFor(() => expect(writes.changeEmail).toHaveBeenCalledWith('maya@new.edu'));
  });

  it('says nothing with no change waiting', () => {
    show('account');
    expect(screen.queryByText(/Waiting for you to confirm/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send again' })).toBeNull();
  });
});
