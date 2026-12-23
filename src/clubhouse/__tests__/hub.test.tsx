import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

/** Team Hub: every numbered state in docs/clubhouse/catalog/hub.md, found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
const track = vi.hoisted(() => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/track', () => track);
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams() }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
const actions = vi.hoisted(() => ({
  summary: vi.fn(),
  playerAnns: vi.fn(),
  coachAnns: vi.fn(),
  docs: vi.fn(),
  notifs: vi.fn(),
}));
vi.mock('@/app/golf/actions/player-hub-data', () => ({ getPlayerHubSummaryData: actions.summary }));
vi.mock('@/app/golf/actions/player-notifications', () => ({ getPlayerHubAnnouncements: actions.playerAnns }));
vi.mock('@/app/golf/actions/announcements', () => ({ getAnnouncementsWithMeta: actions.coachAnns, createEnrichedAnnouncement: vi.fn(), deleteAnnouncement: vi.fn(), updateAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: actions.docs, createGolfDocument: vi.fn(), deleteGolfDocument: vi.fn(), getPreviewUrl: vi.fn(), uploadGolfDocument: vi.fn() }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: actions.notifs, markAllNotificationsRead: vi.fn(), markNotificationRead: vi.fn() }));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/tasks', () => ({ completeTask: vi.fn(), uncompleteTask: vi.fn(), createTask: vi.fn(), deleteTask: vi.fn() }));
vi.mock('@/app/golf/actions/travel', () => ({ createGolfTravelItinerary: vi.fn(), getTravelerClassConflicts: vi.fn() }));
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(session.current) }));
const teamOf = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: () => Promise.resolve(teamOf.current) }));

import Loading from '@/app/golf/(dashboard)/dashboard/team-hub/loading';
import { eventSpan, folders, formatters, loadTeamHub, replyIsClosed, weekOf, type ChTeamHub } from '../data/hub';
import { ClubhouseHubRoute } from '../routes/hub';
import { HubSkeleton } from '../screens/hub/HubSkeleton';
import { parseHubTab, TeamHub, type ChHubTab } from '../screens/hub/TeamHub';
import { createEnrichedAnnouncement, updateAnnouncement } from '@/app/golf/actions/announcements';
import { getTravelerClassConflicts } from '@/app/golf/actions/travel';
import { ANNOUNCEMENT_CHANGED, announcementVersion } from '@/lib/golf/announcement-version';
import { CLASH_LINES, checkKey, clashSummary, tripWindow } from '../data/hub-shape';
import { LIVE_HUB_WRITES, type ChHubWrites } from '../screens/hub/writes';
import { ClubhouseMarker } from '../shell/context';
import { PhoneChromeProvider, usePhoneChromeState } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';
import { PREVIEW_HUB_COACH, PREVIEW_HUB_COACH_EMPTY, PREVIEW_HUB_COACH_FAILED, PREVIEW_HUB_PLAYER, PREVIEW_HUB_PLAYER_EMPTY, PREVIEW_HUB_PLAYER_FAILED } from '../preview/fixtures-hub';
import { crashReported } from './_crash-report';

// A swap's leaving copy (ui/Swap.tsx) is hidden from assistive tech while it fades; jsdom never finishes the fade, so
// read the live copy only.
const LEAVING = '.ch-swap__body[aria-hidden]';
const code = (c: string) => [...document.querySelectorAll<HTMLElement>(`[data-ch-code="${c}"]`)].find((e) => !e.closest(LEAVING)) ?? null;
const liveText = (t: string) => screen.queryAllByText(t).filter((e) => !e.closest(LEAVING));
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}
const ok = () => Promise.resolve({ success: true });
function writes(over: Partial<ChHubWrites> = {}): ChHubWrites {
  return {
    reply: vi.fn(ok),
    acknowledge: vi.fn(ok),
    completeTask: vi.fn(ok),
    setTravelers: vi.fn(ok),
    travelerClasses: vi.fn(() => Promise.resolve({ success: true, data: { classes: [], partial: false } })),
    uncompleteTask: vi.fn(ok),
    openDocument: vi.fn(() => Promise.resolve({ success: true, data: { url: 'https://files.example/d1' } })),
    postAnnouncement: vi.fn(() => Promise.resolve({ success: true, data: { announcementId: 'n' } })),
    editAnnouncement: vi.fn(ok),
    deleteAnnouncement: vi.fn(ok),
    assignTask: vi.fn(ok),
    deleteTask: vi.fn(ok),
    planTrip: vi.fn(ok),
    editTrip: vi.fn(ok),
    deleteTrip: vi.fn(ok),
    uploadDocument: vi.fn(ok),
    editDocument: vi.fn(ok),
    replaceDocument: vi.fn(ok),
    deleteDocument: vi.fn(ok),
    ...over,
  };
}
const refuse = () => vi.fn(() => Promise.resolve({ success: false, error: 'refused' }));
/** The shell's phone top bar, where the page's PhoneTop renders (it renders nothing without one). */
function SlotHost() {
  const { setSlot } = usePhoneChromeState();
  return <div ref={setSlot} data-testid="phone-top" />;
}
function show(data: ChTeamHub, w: ChHubWrites = writes(), tab?: ChHubTab) {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <SlotHost />
            <TeamHub data={data} writes={w} initialTab={tab} viewerName="Maya Reyes" />
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
  return w;
}
/** A tab by its word: a tab with a figure says it after its word, as drawn ("Tasks 2"; "Next up" has no strip to say it). */
const tabName = (name: string) => new RegExp(`^${name}( \\d+)?$`);
const tab = (name: string) => userEvent.setup().click(screen.getByRole('tab', { name: tabName(name) }));

describe('Team Hub · a new address on the same page (Simulator, 2026-10-14)', () => {
  it('a new ?tab= while Team Hub is open moves to that tab; it stood on its first tab', () => {
    const tree = (t: ChHubTab) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamHub data={PREVIEW_HUB_COACH} writes={writes()} initialTab={t} viewerName="Maya Reyes" />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
    const { rerender } = render(tree('ann'));
    expect(screen.getByRole('tab', { name: tabName('Announcements') }).getAttribute('aria-selected')).toBe('true');
    rerender(tree('tasks'));
    expect(screen.getByRole('tab', { name: tabName('Tasks') }).getAttribute('aria-selected')).toBe('true');
  });
});
const dialogOpen = () => document.querySelector('dialog[open]') !== null;

beforeEach(() => {
  hapticSpy.mockClear();
  track.chReport.mockClear();
  track.chTrail.mockClear();
  logServer.mockClear();
  router.refresh.mockClear();
  tables.current = {};
  for (const f of Object.values(actions)) f.mockReset();
});

/** A player's Accept key for an event, or null when it is accepted or in flight. */
const accept = (title: string) => screen.queryByRole('button', { name: `Accept ${title}` });
/** An event's row in the player's queue. */
const queueRow = (title: string) => [...screen.getByRole('region', { name: 'Your queue' }).querySelectorAll('li')].find((li) => li.textContent?.includes(title))!;

describe('Team Hub · player', () => {
  it('CH-10408 a pending accept is explicit, locks only its event, and brings Accept back on refusal', async () => {
    const user = userEvent.setup();
    const settle = new Map<string, (result: { success: boolean; error?: string }) => void>();
    const reply = vi.fn((id: string) => new Promise<{ success: boolean; error?: string }>((resolve) => settle.set(id, resolve)));
    show(PREVIEW_HUB_PLAYER, writes({ reply }));
    await user.click(accept('Team dinner')!);
    expect(code('CH-10408')!.textContent).toContain('Accepting Team dinner');
    // In flight there is nothing to press twice.
    expect(accept('Team dinner')).toBeNull();
    expect(reply).toHaveBeenCalledTimes(1);
    expect(accept('Recovery nine')).not.toBeNull();
    await user.click(accept('Recovery nine')!);
    expect(reply).toHaveBeenCalledTimes(2);
    settle.get('r2')!({ success: false, error: 'refused' });
    await expectCode('CH-10001', /Couldn’t accept Team dinner/);
    await waitFor(() => expect(accept('Team dinner')).not.toBeNull());
    settle.get('r3')!({ success: true });
    await waitFor(() => expect(queueRow('Recovery nine').textContent).toContain('Accepted'));
    expect(accept('Recovery nine')).toBeNull();
  });

  it('CH-10410 completing a task cannot be undone while pending, and another task can save independently', async () => {
    const user = userEvent.setup();
    const settle = new Map<string, (result: { success: boolean; error?: string }) => void>();
    const completeTask = vi.fn((id: string) => new Promise<{ success: boolean; error?: string }>((resolve) => settle.set(id, resolve)));
    const w = show(PREVIEW_HUB_PLAYER, writes({ completeTask }), 'tasks');
    const waiver = () => screen.getByRole('button', { name: /^Sign travel waiver/ });
    await user.click(waiver());
    expect(waiver()).toBeDisabled();
    expect(code('CH-10410')).toHaveAttribute('aria-label', 'Saving Sign travel waiver');
    await user.click(waiver());
    expect(w.uncompleteTask).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Post two practice rounds' }));
    expect(completeTask).toHaveBeenCalledTimes(2);
    settle.get('t1')!({ success: false, error: 'refused' });
    await expectCode('CH-10003', /Couldn’t mark Sign travel waiver done/);
    await waitFor(() => expect(waiver()).not.toBeDisabled());
    expect(waiver()).toHaveAttribute('aria-pressed', 'false');
    settle.get('t2')!({ success: true });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Post two practice rounds, done' })).not.toBeDisabled());
  });

  it('CH-10410 a failed completion restores a loaded completed task that was already reopened this visit', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_PLAYER, writes({ completeTask: refuse() }), 'tasks');
    // A loaded completed task sits in the Done section (GAP-H-16, SPEC 7).
    const schedule = () => screen.getByRole('button', { name: /^Upload class schedule/ });
    await user.click(schedule());
    await waitFor(() => expect(schedule()).toHaveAttribute('aria-pressed', 'false'));
    expect(w.uncompleteTask).toHaveBeenCalledWith('t3');
    await user.click(schedule());
    await expectCode('CH-10003', /Couldn’t mark Upload class schedule done/);
    await waitFor(() => expect(schedule()).not.toBeDisabled());
    expect(schedule()).toHaveAttribute('aria-pressed', 'false');
  });

  it('CH-10409 an acknowledgment stays on its post until confirmed; failure restores Got it and Retry', async () => {
    const user = userEvent.setup();
    let settle!: (result: { success: boolean; error?: string }) => void;
    const acknowledge = vi.fn(() => new Promise<{ success: boolean; error?: string }>((resolve) => { settle = resolve; }));
    show(PREVIEW_HUB_PLAYER, writes({ acknowledge }));
    // Home's post tile carries the Got it; the queue does not ask for the same post twice.
    const post = screen.getByRole('region', { name: 'Latest post' });
    expect(screen.getAllByRole('button', { name: 'Got it' })).toHaveLength(1);
    await user.click(within(post).getByRole('button', { name: 'Got it' }));
    expect(code('CH-10409')!.textContent).toContain('Acknowledging Pairings and tee times for Thursday');
    expect(within(post).getByText('Pairings and tee times for Thursday')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
    expect(screen.queryByText('Acknowledged')).toBeNull();
    settle({ success: false, error: 'refused' });
    await expectCode('CH-10002', /Couldn’t acknowledge/);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Got it' })).toBeTruthy());
    await user.click(within(code('CH-10002')!).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(acknowledge).toHaveBeenCalledTimes(2));
    expect(code('CH-10409')).not.toBeNull();
    settle({ success: true });
    // The post stays where it was, now acknowledged: nothing swaps in under the pointer.
    await waitFor(() => expect(within(post).getByText('Acknowledged')).toBeTruthy());
    expect(within(post).getByText('Pairings and tee times for Thursday')).toBeTruthy();
    expect(code('CH-10409')).toBeNull();
  });

  it('CH-10410 a task stays locked after leaving Home and returning while its completion is pending', async () => {
    const user = userEvent.setup();
    let settle!: (result: { success: boolean }) => void;
    const completeTask = vi.fn(() => new Promise<{ success: boolean }>((resolve) => { settle = resolve; }));
    const w = show(PREVIEW_HUB_PLAYER, writes({ completeTask }));
    const waiver = () => screen.getByRole('button', { name: /^Post two practice rounds/ });
    await user.click(waiver());
    await tab('Announcements');
    await tab('Home');
    expect(waiver()).toBeDisabled();
    expect(waiver()).toHaveAttribute('aria-busy', 'true');
    expect(code('CH-10410')).toHaveAttribute('aria-label', 'Saving Post two practice rounds');
    await user.click(waiver());
    expect(completeTask).toHaveBeenCalledTimes(1);
    expect(w.uncompleteTask).not.toHaveBeenCalled();
    settle({ success: true });
    await waitFor(() => expect(waiver()).not.toBeDisabled());
    expect(waiver()).toHaveAttribute('aria-pressed', 'true');
  });

  it('CH-10408 an accept stays locked across tab remount while a different event can still save', async () => {
    const user = userEvent.setup();
    const settle = new Map<string, (result: { success: boolean }) => void>();
    const reply = vi.fn((id: string) => new Promise<{ success: boolean }>((resolve) => settle.set(id, resolve)));
    show(PREVIEW_HUB_PLAYER, writes({ reply }));
    await user.click(accept('Team dinner')!);
    await tab('Travel');
    await tab('Home');
    expect(code('CH-10408')!.textContent).toContain('Accepting Team dinner');
    expect(accept('Team dinner')).toBeNull();
    expect(reply).toHaveBeenCalledTimes(1);
    await user.click(accept('Recovery nine')!);
    expect(reply).toHaveBeenCalledTimes(2);
    settle.get('r2')!({ success: true });
    settle.get('r3')!({ success: true });
    await waitFor(() => expect(queueRow('Team dinner').textContent).toContain('Accepted'));
    expect(accept('Team dinner')).toBeNull();
  });

  it('CH-10409 Home and Announcements share the pending acknowledgment until it confirms', async () => {
    const user = userEvent.setup();
    let settle!: (result: { success: boolean }) => void;
    const acknowledge = vi.fn(() => new Promise<{ success: boolean }>((resolve) => { settle = resolve; }));
    show(PREVIEW_HUB_PLAYER, writes({ acknowledge }));
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    await tab('Announcements');
    expect(code('CH-10409')!.textContent).toContain('Acknowledging Pairings and tee times for Thursday');
    expect(liveText('Acknowledged')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
    await tab('Home');
    expect(code('CH-10409')).not.toBeNull();
    expect(acknowledge).toHaveBeenCalledTimes(1);
    settle({ success: true });
    await waitFor(() => expect(liveText('Acknowledged')).toHaveLength(1));
    expect(code('CH-10409')).toBeNull();
  });

  it('CH-10409 a post a coach asks about again takes a new acknowledgment from a player who gave one this visit', async () => {
    const user = userEvent.setup();
    const acknowledge = vi.fn().mockResolvedValueOnce({ success: true }).mockResolvedValue({ success: false, error: 'refused' });
    const w = writes({ acknowledge });
    const tree = (data: ChTeamHub) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamHub data={data} viewerName="You" writes={w} />
            </div>
          </PhoneChromeProvider>
        </ToastProvider>
      </LazyMotion>
    );
    const { rerender } = render(tree(PREVIEW_HUB_PLAYER));
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(liveText('Acknowledged')).toHaveLength(1));
    // The coach's edit cleared the sign offs, so the page's next read says this player owes one again.
    rerender(tree({ ...PREVIEW_HUB_PLAYER }));
    expect(liveText('Acknowledged')).toHaveLength(0);
    // A refusal now goes back to owing it, not to the earlier sign off.
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    await expectCode('CH-10002', /Couldn’t acknowledge/);
    expect(acknowledge).toHaveBeenCalledTimes(2);
    expect(liveText('Acknowledged')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Got it' })).toBeTruthy();
  });

  it('CH-10002 a tap on words the coach has since changed says to read the post again, and brings the new words', async () => {
    const user = userEvent.setup();
    const acknowledge = vi.fn(async () => ({ success: false, error: ANNOUNCEMENT_CHANGED }));
    show(PREVIEW_HUB_PLAYER, writes({ acknowledge }));
    const post = PREVIEW_HUB_PLAYER.announcements.rows.find((a) => a.needAck && !a.acked)!;
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    // The tap says which words were on screen, so the server can tell.
    expect(acknowledge).toHaveBeenCalledExactlyOnceWith(post.id, announcementVersion(post));
    await expectCode('CH-10002', /This post changed/);
    expect(code('CH-10002')!.textContent).toContain('Read it again, then tap Got it.');
    // Trying again would send the same old words.
    expect(within(code('CH-10002')!).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(liveText('Acknowledged')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Got it' })).toBeTruthy();
  });

  it('CH-10408 an old toast Retry cannot bypass a remounted event lock or emit a false failure', async () => {
    const user = userEvent.setup();
    let settle!: (result: { success: boolean }) => void;
    const reply = vi.fn().mockResolvedValueOnce({ success: false, error: 'refused' })
      .mockImplementationOnce(() => new Promise<{ success: boolean }>((resolve) => { settle = resolve; }))
      .mockResolvedValue({ success: true });
    show(PREVIEW_HUB_PLAYER, writes({ reply }));
    await user.click(accept('Team dinner')!);
    await expectCode('CH-10001');
    const retry = within(code('CH-10001')!).getByRole('button', { name: 'Try again' });
    await tab('Travel');
    await tab('Home');
    await user.click(accept('Team dinner')!);
    hapticSpy.mockClear();
    track.chReport.mockClear();
    await user.click(retry);
    expect(reply).toHaveBeenCalledTimes(2);
    expect(code('CH-10408')!.textContent).toContain('Accepting Team dinner');
    // Retry dismisses its original toast, whose DOM stays until AnimatePresence finishes its exit.
    // Waiting for zero also rejects a replacement failure toast from the busy attempt.
    await waitFor(() => expect(document.querySelectorAll('[data-ch-code="CH-10001"]')).toHaveLength(0));
    expect(hapticSpy).not.toHaveBeenCalledWith('error');
    expect(track.chReport).not.toHaveBeenCalled();
    settle({ success: true });
    await waitFor(() => expect(queueRow('Team dinner').textContent).toContain('Accepted'));
  });

  it('CH-10409 a stale acknowledgment Retry failure preserves a later confirmed acknowledgment', async () => {
    const user = userEvent.setup();
    const acknowledge = vi.fn().mockResolvedValueOnce({ success: false, error: 'refused' })
      .mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false, error: 'refused' });
    show(PREVIEW_HUB_PLAYER, writes({ acknowledge }));
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    await expectCode('CH-10002');
    const retry = within(code('CH-10002')!).getByRole('button', { name: 'Try again' });
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(liveText('Acknowledged')).toHaveLength(1));
    await tab('Announcements');
    await user.click(retry);
    await waitFor(() => expect(acknowledge).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(code('CH-10409')).toBeNull());
    expect(liveText('Acknowledged')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
  });

  it('100101 Home: the trip counting down, the queue of what is asked, the week, the latest post with its updates and newest file', () => {
    show(PREVIEW_HUB_PLAYER);
    expect(screen.getByRole('heading', { level: 1, name: 'Team Hub' })).toBeTruthy();
    // A player is never shown their own role (wave 7); since W20 neither is the coach (100101 below).
    expect(screen.queryByText('Player view')).toBeNull();
    expect(document.querySelector('.ch-hb-role')).toBeNull();
    // A tab that asks for something carries its figure, drawn aria-hidden and said in the tab's name.
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Home', 'Announcements 1', 'Travel', 'Documents', 'Tasks 3']);
    expect(screen.getByRole('tab', { name: 'Announcements 1' })).toBeTruthy();
    const trip = screen.getByRole('region', { name: 'Carolina Fall Invitational' });
    expect(within(trip).getByText('Next trip')).toBeTruthy();
    expect(within(trip).getByRole('img', { name: '20' })).toBeTruthy();
    expect(within(trip).getByText('days to go')).toBeTruthy();
    expect(within(trip).getByText('You’re traveling')).toBeTruthy();
    // Two events to accept and three open tasks; the post waiting on them is in its own card.
    const queue = screen.getByRole('region', { name: 'Your queue' });
    expect(within(queue).getByText('6 to do')).toBeTruthy();
    expect(within(queue).getByRole('button', { name: 'Accept Team dinner' })).toBeTruthy();
    const post = screen.getByRole('region', { name: 'Latest post' });
    expect(within(post).getByRole('button', { name: 'Got it' })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Next 7 days' })).getByText('Short-game block')).toBeTruthy();
    // SPEC 3.4: the newest three updates and a player's newest file are folded into Latest post.
    expect(post.querySelectorAll('.ch-hn-upd li')).toHaveLength(3);
    expect(within(post).getByText('Files').closest('button')!.textContent).toContain('Pairings and tee times');
    // RSVPs are no longer Home's centre: no RSVP section, no band.
    expect(screen.queryByRole('heading', { name: 'Your RSVPs' })).toBeNull();
  });

  it('101301 an accept is optimistic; CH-10001 a refused accept puts Accept back', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_PLAYER, writes({ reply: refuse() }));
    await user.click(accept('Team dinner')!);
    expect(hapticSpy).not.toHaveBeenCalledWith('select');
    expect(w.reply).toHaveBeenCalledWith('r2', 'accepted');
    await expectCode('CH-10001', /Couldn’t accept Team dinner/);
    await waitFor(() => expect(accept('Team dinner')).not.toBeNull());
    expect(queueRow('Team dinner').textContent).not.toContain('Accepted');
  });

  it('101301 Got it acknowledges; CH-10002 a refusal brings the button back', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_PLAYER, writes({ acknowledge: refuse() }));
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    expect(w.acknowledge).toHaveBeenCalledWith('a1', expect.any(String));
    await expectCode('CH-10002', /Couldn’t acknowledge/);
    expect(await screen.findByRole('button', { name: 'Got it' })).toBeTruthy();
  });

  it('101301 checking off a task is optimistic; CH-10003 a refusal unchecks it', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_PLAYER, writes({ completeTask: refuse() }), 'tasks');
    const box = screen.getByRole('button', { name: 'Sign travel waiver' });
    await user.click(box);
    await expectCode('CH-10003', /Couldn’t mark Sign travel waiver done/);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign travel waiver' }).getAttribute('aria-pressed')).toBe('false'));
  });

  it('a tick on a done task opens it again (an accidental tick), with its own write; CH-10011 a refusal leaves it done', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_PLAYER, writes(), 'tasks');
    const box = () => screen.getByRole('button', { name: /^Sign travel waiver/ });
    await user.click(box());
    await waitFor(() => expect(box().getAttribute('aria-pressed')).toBe('true'));
    await user.click(box());
    await waitFor(() => expect(w.uncompleteTask).toHaveBeenCalledTimes(1));
    expect(vi.mocked(w.uncompleteTask).mock.calls[0]![0]).toBe(vi.mocked(w.completeTask).mock.calls[0]![0]);
    await waitFor(() => expect(box().getAttribute('aria-pressed')).toBe('false'));
    cleanup();
    const refused = show(PREVIEW_HUB_PLAYER, writes({ uncompleteTask: refuse() }), 'tasks');
    await user.click(box());
    await waitFor(() => expect(box().getAttribute('aria-pressed')).toBe('true'));
    await user.click(box());
    await expectCode('CH-10011', /Couldn’t reopen Sign travel waiver/);
    await waitFor(() => expect(box().getAttribute('aria-pressed')).toBe('true'));
    expect(refused.completeTask).toHaveBeenCalledTimes(1);
  });

  it('a file opens its signed link in a new tab; CH-10004 one that fails says so and closes the tab', async () => {
    const user = userEvent.setup();
    const win = { location: { href: '' }, close: vi.fn() };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    show(PREVIEW_HUB_PLAYER, writes(), 'docs');
    await user.click(screen.getByRole('button', { name: 'Open Pairings and tee times, PDF · Oct 14' }));
    await waitFor(() => expect(win.location.href).toBe('https://files.example/d1'));
    openSpy.mockRestore();
  });

  it('CH-10004 a file that won’t open', async () => {
    const user = userEvent.setup();
    const win = { location: { href: '' }, close: vi.fn() };
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    show(PREVIEW_HUB_PLAYER, writes({ openDocument: refuse() }), 'docs');
    await user.click(screen.getByRole('button', { name: 'Open Travel waiver, PDF · Oct 10' }));
    await expectCode('CH-10004', /Couldn’t open Travel waiver/);
    expect(win.close).toHaveBeenCalled();
    openSpy.mockRestore();
  });

  it('100801 a player never sees coach controls', async () => {
    show(PREVIEW_HUB_PLAYER);
    expect(screen.queryByRole('button', { name: 'New announcement' })).toBeNull();
    await tab('Documents');
    expect(screen.queryByText('Drop files to share with the team')).toBeNull();
    expect(screen.queryByRole('button', { name: /More for/ })).toBeNull();
  });

  it('CH-10201 CH-10202 CH-10203 CH-10204 CH-10206 CH-10207 every failed read says so, never an empty panel', async () => {
    show(PREVIEW_HUB_PLAYER_FAILED);
    for (const c of ['CH-10201', 'CH-10202', 'CH-10203', 'CH-10206', 'CH-10207']) expect(code(c)).not.toBeNull();
    expect(code('CH-10301')).toBeNull();
    expect(code('CH-10306')).toBeNull();
    await tab('Documents');
    expect(code('CH-10204')).not.toBeNull();
  });

  it('CH-10306 CH-10301 a player with nothing yet', () => {
    show(PREVIEW_HUB_PLAYER_EMPTY);
    expect(code('CH-10306')!.textContent).toMatch(/No team updates yet/);
    cleanup();
    // A week with nothing on it says so in its tile.
    show({ ...PREVIEW_HUB_PLAYER, week: PREVIEW_HUB_PLAYER_EMPTY.week });
    expect(code('CH-10301')!.textContent).toMatch(/No events in the next 7 days/);
  });

  it('CH-10303 CH-10304 CH-10307 CH-10308 each empty tab says what fills it', async () => {
    // An event this week keeps Home from being the empty page, so each card's own empty shows. ("Next up" folds the
    // updates into Latest post, SPEC 3.4: no updates means no updates list, so CH-10302's "Nothing new" is gone.)
    const d = { ...PREVIEW_HUB_PLAYER_EMPTY, week: PREVIEW_HUB_PLAYER.week };
    show(d);
    // Nothing asked of the player: the queue says so.
    expect(code('CH-10303')!.textContent).toMatch(/Nothing is asked of you/);
    await tab('Tasks');
    expect(code('CH-10303')!.textContent).toMatch(/No tasks right now/);
    // W19 B (owner, 12 Nov): a tab whose list is empty is the page's content, so it is the page's card with its glyph.
    await tab('Announcements');
    expect(code('CH-10307')!.classList.contains('ch-es--page')).toBe(true);
    await tab('Travel');
    expect(code('CH-10308')!.classList.contains('ch-es--page')).toBe(true);
    await tab('Documents');
    expect(code('CH-10304')!.classList.contains('ch-es--page')).toBe(true);
    for (const c of ['CH-10304']) expect(code(c)!.querySelector('.ch-es__tile svg'), c).not.toBeNull();
  });

  it('CH-10205 102301 a section that crashes stays inside its section, and is reported under its own surface', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    show({ ...PREVIEW_HUB_PLAYER, updates: { rows: null as never, error: false } });
    expect(code('CH-10205')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Next 7 days' })).toBeTruthy();
    await crashReported();
    expect(track.chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ surface: 'hub.updates', severity: 'high' }));
    spy.mockRestore();
  });
});

describe('Team Hub · coach', () => {
  it('the read margin names who hasn’t acknowledged yet; without the names it stays a count', () => {
    show(PREVIEW_HUB_COACH, writes(), 'ann');
    let margin = screen.getByRole('complementary', { name: 'Who has acknowledged it' });
    expect(within(margin).getByRole('img', { name: '5 of 6' })).toBeTruthy();
    expect(within(margin).getByText('1 player hasn’t yet')).toBeTruthy();
    expect([...margin.querySelectorAll('.ch-hn-names li')].map((li) => li.textContent)).toEqual(['Jonah Okafor']);
    cleanup();
    const rows = PREVIEW_HUB_COACH.announcements.rows.map((a) => ({ ...a, notAcked: null }));
    show({ ...PREVIEW_HUB_COACH, announcements: { ...PREVIEW_HUB_COACH.announcements, rows } }, writes(), 'ann');
    margin = screen.getByRole('complementary', { name: 'Who has acknowledged it' });
    expect(margin.querySelector('.ch-hn-names')).toBeNull();
    expect(within(margin).getByRole('img', { name: '5 of 6' })).toBeTruthy();
    expect(within(margin).getByText('1 player hasn’t yet')).toBeTruthy();
  });

  it('CH-10008 several files dropped at once land with one toast that counts them; one file keeps its own name', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH, writes(), 'docs');
    const input = document.querySelector('.ch-hn input[type="file"]') as HTMLInputElement;
    await user.upload(input, [new File(['x'], 'A.pdf', { type: 'application/pdf' }), new File(['x'], 'B.pdf', { type: 'application/pdf' }), new File(['x'], 'C.pdf', { type: 'application/pdf' })]);
    await user.click(await screen.findByRole('button', { name: 'Upload' }));
    await screen.findByText('3 files shared with the team');
    expect(screen.queryByText('A shared with the team')).toBeNull();
    expect(screen.queryByText('B shared with the team')).toBeNull();
  });

  it('100101 Home: the trip, the week with replies as counts, who owes what, and the newest post’s receipts', async () => {
    show(PREVIEW_HUB_COACH);
    // W20 (12 Nov): no "Coach view" chip over the title; the coach knows whose page it is.
    expect(screen.queryByText('Coach view')).toBeNull();
    expect(document.querySelector('.ch-hb-role')).toBeNull();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Home', 'Announcements 1', 'Travel', 'Documents', 'Tasks 1']);
    expect(within(screen.getByRole('region', { name: 'Carolina Fall Invitational' })).getByText('5 players traveling')).toBeTruthy();
    // A day with an event that asks players to accept shows who hasn't (owner, 2026-12-03), never going/maybe/can't.
    const week = screen.getByRole('region', { name: 'Next 7 days' });
    const prep = [...week.querySelectorAll('.ch-hn-ev')].find((e) => e.textContent?.includes('Course prep'))!;
    expect(prep.querySelector('.ch-hn-meter')!.textContent).toBe('1 not accepted');
    expect(week.textContent).not.toMatch(/going|maybe|can’t/);
    const post = screen.getByRole('region', { name: 'Latest post' });
    expect(within(post).getByText('5 of 6 acknowledged')).toBeTruthy();
    // The faces of who hasn't yet are drawn beside the count, hidden from a screen reader (the count says it).
    expect(post.querySelector('.ch-hn-faces')?.getAttribute('aria-hidden')).toBe('true');
    expect(post.querySelector('.ch-hn-faces')?.textContent).toBe('JO');
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
    // Tasks are the Tasks tab's (SPEC 9.2: TasksTile retires); each row says its done count.
    expect(screen.queryByRole('region', { name: 'Tasks' })).toBeNull();
    await tab('Tasks');
    const waiver = screen.getAllByText('Sign travel waiver').map((e) => e.closest('.ch-hn-trow')).find(Boolean)!;
    expect(waiver.querySelector('.ch-hn-meter')!.textContent).toBe('3 of 5');
  });

  it('100101 Waiting on: whoever owes the most first, and a name opens what they owe', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    const owe = screen.getByRole('region', { name: 'Waiting on' });
    // W22 (12 Nov): "6 of 6 owe something" flagged everyone, because replies due count and they are not late. The
    // heading counts who has a late task.
    expect(within(owe).getByText('6 players with a late task')).toBeTruthy();
    expect(within(owe).queryByText(/owe something/)).toBeNull();
    const names = [...owe.querySelectorAll('li.ch-hn-owe .ch-hn-row__b > b')].map((b) => b.textContent);
    expect(names[0]).toBe('Jonah Okafor');
    const jonah = within(owe).getByRole('button', { name: /^Jonah Okafor/ });
    expect(jonah.textContent).toContain('2 to accept · 1 post · 3 tasks · 1 late');
    expect(jonah.getAttribute('aria-expanded')).toBe('false');
    await user.click(jonah);
    expect(jonah.getAttribute('aria-expanded')).toBe('true');
    const owed = [...owe.querySelectorAll('.ch-hn-owed li')].map((li) => li.textContent);
    expect(owed).toContain('To accept: Recovery nine');
    expect(owed).toContain('Post: Pairings and tee times for Thursday');
    // A late task is said in words and drawn in the warn tone, never red.
    const late = owe.querySelector('.ch-hn-owed li.is-warn')!;
    expect(late.textContent).toMatch(/ · late$/);
  });

  // W22 (12 Nov): "late" is its own fact; nobody is flagged when nothing is late.
  it('W22 Waiting on flags no one as late when nothing is', () => {
    show({ ...PREVIEW_HUB_COACH, ledger: PREVIEW_HUB_COACH.ledger!.map((r) => ({ ...r, tasks: r.tasks?.map((t) => ({ ...t, late: false })) ?? null })) });
    const owe = screen.getByRole('region', { name: 'Waiting on' });
    expect(within(owe).queryByText(/with a late task/)).toBeNull();
    expect(owe.querySelector('.ch-hn-row__b .is-warn')).toBeNull();
    expect(owe.textContent).not.toMatch(/\blate\b/);
  });

  it('CH-10101 CH-10109 CH-10102 CH-10402 101201 posting: a headline, a message (the server requires one), an audience; the post keeps its text when it fails (CH-10005)', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean }) => void = () => {};
    const post = vi.fn(() => new Promise<{ success: boolean }>((r) => (release = r)));
    show(PREVIEW_HUB_COACH, writes({ postAnnouncement: post }));
    await user.click(screen.getByRole('button', { name: 'New announcement' }));
    const dialog = await screen.findByRole('dialog', { name: 'New announcement' });
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    await expectCode('CH-10101', /at least three characters/);
    await expectCode('CH-10109', /Add a message/);
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    await user.type(within(dialog).getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    expect(post).not.toHaveBeenCalled();
    await user.type(within(dialog).getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(within(dialog).getByRole('radio', { name: 'Choose players' }));
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    await expectCode('CH-10102', /Choose at least one player/);
    await user.click(within(dialog).getByRole('button', { name: 'Eli Brandt' }));
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    await expectCode('CH-10402', /Posting…/);
    expect(post).toHaveBeenCalledWith({ title: 'Bus leaves at 6', body: 'Details in the app.', requiresAck: true, playerIds: ['eli'], documentIds: [] });
    release({ success: false });
    await expectCode('CH-10005', /Couldn’t post the announcement/);
    expect((within(dialog).getByRole('textbox', { name: 'Headline' }) as HTMLInputElement).value).toBe('Bus leaves at 6');
  });

  it('CH-10208 a roster that didn’t load: the whole team still gets a post, choosing players says why it can’t, and Try again reads the page again', async () => {
    const user = userEvent.setup();
    const post = vi.fn(ok);
    show({ ...PREVIEW_HUB_COACH, players: [], playersError: true }, writes({ postAnnouncement: post }));
    await user.click(screen.getByRole('button', { name: 'New announcement' }));
    const dialog = await screen.findByRole('dialog', { name: 'New announcement' });
    // No "Whole team · 0": the count is unknown, not zero.
    expect(within(dialog).getByRole('radio', { name: 'Whole team' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: 'Choose players' }));
    // The page's own notice (CH-10208) is outside the sheet: this is the picker's, inside it.
    await waitFor(() => expect(dialog.querySelector('[data-ch-code="CH-10208"]')).not.toBeNull());
    expect(dialog.querySelector('[data-ch-code="CH-10208"]')!.textContent).toMatch(/team list didn’t load/);
    expect(within(dialog).queryByRole('group', { name: 'Players who get it' })).toBeNull();
    expect(code('CH-10310')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
    await user.click(within(dialog).getByRole('radio', { name: 'Whole team' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.type(within(dialog).getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    expect(post).toHaveBeenCalledWith({ title: 'Bus leaves at 6', body: 'Details in the app.', requiresAck: true, playerIds: null, documentIds: [] });
  });

  it('CH-10208 CH-10310 a task with no roster to choose from: never "For 0 of 0", and Assign stops with the reason, not "Choose at least one player"', async () => {
    const user = userEvent.setup();
    const assign = vi.fn(ok);
    show({ ...PREVIEW_HUB_COACH, players: [], playersError: true }, writes({ assignTask: assign }), 'tasks');
    await user.click(screen.getByRole('button', { name: 'Assign a task' }));
    let dialog = await screen.findByRole('dialog', { name: 'Assign a task' });
    await waitFor(() => expect(dialog.querySelector('[data-ch-code="CH-10208"]')).not.toBeNull());
    expect(within(dialog).queryByRole('group', { name: 'Players the task is for' })).toBeNull();
    expect(dialog.textContent).not.toMatch(/For \d+ of \d+/);
    await user.type(within(dialog).getByRole('textbox', { name: 'Task' }), 'Book physicals');
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));
    expect(assign).not.toHaveBeenCalled();
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    expect(code('CH-10108')).toBeNull();
    cleanup();
    show({ ...PREVIEW_HUB_COACH, players: [], playersError: false }, writes({ assignTask: assign }), 'tasks');
    await user.click(screen.getByRole('button', { name: 'Assign a task' }));
    dialog = await screen.findByRole('dialog', { name: 'Assign a task' });
    await expectCode('CH-10310', /No players on the roster yet/);
    expect(dialog.textContent).not.toMatch(/For \d+ of \d+/);
    expect(code('CH-10208')).toBeNull();
  });

  it('CH-10208 101402 a roster that didn’t load is told on the page, not first inside an empty picker: one notice with Try again', async () => {
    const user = userEvent.setup();
    show({ ...PREVIEW_HUB_COACH, players: [], playersError: true });
    const notice = code('CH-10208') as HTMLElement;
    expect(notice).not.toBeNull();
    expect(notice.closest('dialog')).toBeNull();
    expect(notice.getAttribute('role')).toBe('alert');
    expect(notice.textContent).toMatch(/The team list didn’t load/);
    expect(notice.textContent).toMatch(/Players can’t be chosen for a post, a trip or a task/);
    // One failure keeps its own notice: no page-level summary.
    expect(code('CH-1209')).toBeNull();
    await user.click(within(notice).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('CH-10208 CH-1209 the team list beside another failed read: the page notice names both and no second notice is drawn', () => {
    // A roster that failed leaves the ledger empty too (loadTeamHub).
    show({ ...PREVIEW_HUB_COACH, players: [], playersError: true, ledger: [], updates: { rows: [], error: true } });
    expect(code('CH-1209')!.textContent).toMatch(/Updates and the team list didn’t load/);
    // Waiting on keeps its heading and says the team list didn't load (SPEC 8), without a Try again of its own; the page
    // draws no second team-list notice under its head.
    const owe = screen.getByRole('region', { name: 'Waiting on' });
    expect(owe.textContent).toMatch(/The team list didn’t load/);
    expect(within(owe).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect([...document.querySelectorAll('[data-ch-code="CH-10208"]')].filter((e) => !owe.contains(e))).toHaveLength(0);
  });

  it('CH-10208 a player never gets the team-list notice, and a coach whose roster loaded does not either', () => {
    show({ ...PREVIEW_HUB_PLAYER, players: [], playersError: true });
    expect(code('CH-10208')).toBeNull();
    cleanup();
    show(PREVIEW_HUB_COACH);
    expect(code('CH-10208')).toBeNull();
  });

  it('CH-10208 Plan a trip with no roster says who is traveling without "0 of 0"', async () => {
    const user = userEvent.setup();
    show({ ...PREVIEW_HUB_COACH, players: [], playersError: true }, writes(), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const dialog = await screen.findByRole('dialog', { name: 'Plan a trip' });
    expect(dialog.textContent).not.toMatch(/0 of 0/);
  });

  it('CH-10208 a roster that arrives after Try again starts fully chosen, like the first one', async () => {
    const user = userEvent.setup();
    const assign = vi.fn(ok);
    const tree = (data: ChTeamHub) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamHub data={data} writes={writes({ assignTask: assign })} initialTab="tasks" viewerName="Maya Reyes" />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
    const { rerender } = render(tree({ ...PREVIEW_HUB_COACH, players: [], playersError: true }));
    await user.click(screen.getByRole('button', { name: 'Assign a task' }));
    rerender(tree(PREVIEW_HUB_COACH));
    const dialog = await screen.findByRole('dialog', { name: 'Assign a task' });
    for (const p of PREVIEW_HUB_COACH.players) expect(within(dialog).getByRole('button', { name: p.name }).getAttribute('aria-pressed')).toBe('true');
    await user.type(within(dialog).getByRole('textbox', { name: 'Task' }), 'Book physicals');
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));
    expect(assign).toHaveBeenCalledWith(expect.objectContaining({ playerIds: PREVIEW_HUB_COACH.players.map((p) => p.id) }));
  });

  it('100901 101501 a post that lands closes the sheet and refreshes the page', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    await user.click(screen.getByRole('button', { name: 'New announcement' }));
    const dialog = await screen.findByRole('dialog', { name: 'New announcement' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.type(within(dialog).getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('CH-10103 CH-10104 CH-10105 CH-10106 CH-10403 CH-10006 101201 planning a trip in steps: with no event the whole team travels until players are chosen; Logistics checks the name, place and dates before Next, says so out loud and goes to the first; a failed save keeps them', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean }) => void = () => {};
    const plan = vi.fn(() => new Promise<{ success: boolean }>((r) => (release = r)));
    show(PREVIEW_HUB_COACH, writes({ planTrip: plan }), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const dialog = await screen.findByRole('dialog', { name: 'Plan a trip' });
    const d = within(dialog);
    // Event (none), then Travelers: a trip of its own is the whole team's to start with (team-hub-01).
    await user.click(d.getByRole('radio', { name: /No calendar event/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    expect(d.getByRole('radio', { name: 'Whole team' }).getAttribute('aria-checked')).toBe('true');
    expect(code('CH-10313')).toBeNull();
    // Back goes to the event, one step at a time.
    await user.click(d.getByRole('button', { name: 'Back' }));
    expect(d.getByRole('radio', { name: /No calendar event/ })).toBeTruthy();
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    // Logistics checks before it lets you on: each refusal is read out (role=alert) and focus goes to the first.
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    await expectCode('CH-10103');
    await expectCode('CH-10104');
    await expectCode('CH-10105');
    expect(code('CH-10103')?.getAttribute('role')).toBe('alert');
    await waitFor(() => expect(document.activeElement).toBe(d.getByRole('textbox', { name: 'Trip' })));
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    await user.type(d.getByRole('textbox', { name: 'Trip' }), 'Seahawk');
    await user.type(d.getByRole('textbox', { name: 'Where' }), 'Wilmington');
    fireEvent.change(d.getByLabelText('Departs'), { target: { value: '2026-11-14' } });
    fireEvent.change(d.getByLabelText('Returns'), { target: { value: '2026-11-12' } });
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    await expectCode('CH-10106', /can’t be before the departure/);
    fireEvent.change(d.getByLabelText('Returns'), { target: { value: '2026-11-16' } });
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    await user.click(d.getByRole('button', { name: 'Publish' }));
    await expectCode('CH-10403', /Saving…/);
    expect(plan).toHaveBeenCalledWith(expect.objectContaining({ eventId: null, name: 'Seahawk', destination: 'Wilmington', departDate: '2026-11-14', returnDate: '2026-11-16', transport: 'bus', teamId: 't1' }), { playerIds: null });
    release({ success: false });
    await expectCode('CH-10006', /Couldn’t save Seahawk/);
    // Back returns to Logistics with everything kept.
    await user.click(d.getByRole('button', { name: 'Back' }));
    expect((d.getByRole('textbox', { name: 'Trip' }) as HTMLInputElement).value).toBe('Seahawk');
  });

  it('CH-10313 the Travelers step whose event left the list while the sheet was open (cancelled, re-read) says so, and who travels is chosen there', async () => {
    const user = userEvent.setup();
    const w = writes();
    const tree = (data: ChTeamHub) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamHub data={data} writes={w} initialTab="travel" viewerName="Maya Reyes" />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
    const { rerender } = render(tree(PREVIEW_HUB_COACH));
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /ECU Intercollegiate/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    rerender(tree({ ...PREVIEW_HUB_COACH, tripEvents: { ...PREVIEW_HUB_COACH.tripEvents, rows: PREVIEW_HUB_COACH.tripEvents.rows.filter((e) => e.id !== 'e-ecu') } }));
    await expectCode('CH-10313', /calendar event is no longer on the list/);
    expect(d.getByRole('radio', { name: 'Choose players' })).toBeTruthy();
  });

  it('Enter is Next on the trip’s steps and Publish only on the last; Assign a task assigns on Enter', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_COACH, writes({ planTrip: vi.fn(async () => ({ success: true, data: { id: 't' } })) }), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /No calendar event/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    await user.type(d.getByRole('textbox', { name: 'Trip' }), 'Seahawk');
    await user.type(d.getByRole('textbox', { name: 'Where' }), 'Wilmington');
    fireEvent.change(d.getByLabelText('Departs'), { target: { value: '2026-11-14' } });
    await user.type(d.getByRole('textbox', { name: 'Where' }), '{Enter}');
    expect(d.getByRole('button', { name: 'Publish' })).toBeTruthy();
    expect(w.planTrip).not.toHaveBeenCalled();
    cleanup();
    const a = show(PREVIEW_HUB_COACH, writes(), 'tasks');
    await user.click(screen.getByRole('button', { name: 'Assign a task' }));
    const t = within(await screen.findByRole('dialog', { name: 'Assign a task' }));
    await user.type(t.getByRole('textbox', { name: 'Task' }), 'Book physicals{Enter}');
    await waitFor(() => expect(a.assignTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Book physicals' })));
  });

  it('Assign a task: Clear all and Select all over the roster, a due date from today, and a refused save goes to its field', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_COACH, writes(), 'tasks');
    await user.click(screen.getByRole('button', { name: 'Assign a task' }));
    const t = within(await screen.findByRole('dialog', { name: 'Assign a task' }));
    expect(t.getByText(/of/, { selector: '.ch-field__label' }).textContent).toBe('For 6 of 6');
    await user.click(t.getByRole('button', { name: 'Clear all' }));
    expect(t.getByText(/of/, { selector: '.ch-field__label' }).textContent).toBe('For 0 of 6');
    await user.click(t.getByRole('button', { name: 'Select all' }));
    expect(t.getByText(/of/, { selector: '.ch-field__label' }).textContent).toBe('For 6 of 6');
    expect((t.getByLabelText('Due Optional') as HTMLInputElement).dataset.min).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await user.click(t.getByRole('button', { name: 'Clear all' }));
    await user.type(t.getByRole('textbox', { name: 'Task' }), 'Book physicals');
    await user.click(t.getByRole('button', { name: 'Assign' }));
    await expectCode('CH-10108');
    expect(code('CH-10108')?.getAttribute('role')).toBe('alert');
    expect(document.activeElement).toBe(t.getByRole('button', { name: /Theo Marchetti/ }));
    expect(w.assignTask).not.toHaveBeenCalled();
  });

  it("a trip for a calendar event: the event fills the trip, its invitees are the travelers, and Publish saves the trip once, then who travels", async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_COACH, writes({ planTrip: vi.fn(async () => ({ success: true, data: { id: 'trip-new' } })) }), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /ECU Intercollegiate/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    expect(d.getByText('Who’s traveling · 0 of 6')).toBeTruthy();
    await user.click(d.getByRole('button', { name: /Theo Marchetti/ }));
    await user.click(d.getByRole('button', { name: /Eli Brandt/ }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    expect((d.getByRole('textbox', { name: 'Trip' }) as HTMLInputElement).value).toBe('ECU Intercollegiate');
    expect((d.getByRole('textbox', { name: 'Where' }) as HTMLInputElement).value).toBe('Greenville CC');
    expect((d.getByLabelText('Departs') as HTMLInputElement).value).toBe('2026-11-17');
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    expect(d.getByText('2 from ECU Intercollegiate')).toBeTruthy();
    await user.click(d.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(w.setTravelers).toHaveBeenCalledWith('e-ecu', { add: ['theo', 'eli'], remove: [] }));
    // The travelers save after the trip, so the notice names the ones chosen here.
    expect(w.planTrip).toHaveBeenCalledWith(expect.objectContaining({ eventId: 'e-ecu', name: 'ECU Intercollegiate' }), { playerIds: ['theo', 'eli'] });
  });

  it('the event fills both dates, and dates that miss part of it say so without stopping the trip (HUB-C32)', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH, writes(), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /Carolina Fall Invitational/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    expect((d.getByLabelText('Departs') as HTMLInputElement).value).toBe('2026-11-03');
    expect((d.getByLabelText('Returns') as HTMLInputElement).value).toBe('2026-11-05');
    expect(d.queryByText(/don’t cover all of it/)).toBeNull();
    fireEvent.change(d.getByLabelText('Returns'), { target: { value: '2026-11-13' } });
    fireEvent.change(d.getByLabelText('Departs'), { target: { value: '2026-11-12' } });
    expect(d.getByText('Carolina Fall Invitational is Mon Nov 3. These dates don’t cover all of it.')).toBeTruthy();
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    expect(d.getByRole('button', { name: 'Publish' })).toBeTruthy();
  });

  it('a trip published again after a lost answer is the same trip; a changed one is its own (HUB-C32)', async () => {
    const user = userEvent.setup();
    const planTrip = vi.fn(async (_trip: { requestId?: string }) => ({ success: false }));
    show(PREVIEW_HUB_COACH, writes({ planTrip: planTrip as never }), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /ECU Intercollegiate/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await user.click(d.getByRole('button', { name: /Theo Marchetti/ }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    const publish = async (n: number) => {
      await user.click(d.getByRole('button', { name: 'Publish' }));
      await waitFor(() => expect(planTrip).toHaveBeenCalledTimes(n));
      await waitFor(() => expect(d.getByRole('button', { name: 'Publish' })).toBeEnabled());
      return planTrip.mock.calls[n - 1]![0].requestId;
    };
    const first = await publish(1);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(await publish(2)).toBe(first);
    await user.click(d.getByRole('button', { name: 'Back' }));
    await user.type(d.getByRole('textbox', { name: 'Trip' }), ' II');
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    expect(await publish(3)).not.toBe(first);
  });

  it("CH-10006 a travelers write that fails after the trip saved says so, and Retry writes only the travelers, never a second trip", async () => {
    const user = userEvent.setup();
    const setTravelers = vi.fn().mockResolvedValueOnce({ success: false, error: 'nope' }).mockResolvedValue({ success: true });
    const w = show(PREVIEW_HUB_COACH, writes({ planTrip: vi.fn(async () => ({ success: true, data: { id: 'trip-new' } })), setTravelers }), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /Carolina Fall Invitational/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    // The event's invitees come chosen; taking one off removes them.
    expect(d.getByText('Who’s traveling · 5 of 6')).toBeTruthy();
    await user.click(d.getByRole('button', { name: /Priya Natarajan/ }));
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    await user.click(d.getByRole('button', { name: 'Publish' }));
    await expectCode('CH-10006', /Couldn’t save Carolina Fall Invitational/);
    expect(screen.getByText(/The trip is saved; its travelers didn’t update/)).toBeTruthy();
    expect(d.getByRole('button', { name: 'Update travelers' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(setTravelers).toHaveBeenCalledTimes(2));
    expect(setTravelers).toHaveBeenLastCalledWith('e-cfi', { add: [], remove: ['priya'] });
    expect(w.planTrip).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(dialogOpen()).toBe(false));
  });

  it("CH-10210 CH-10312 the Event step: events that didn’t load say so, and a team with none says where to add one; the trip can still go without one", async () => {
    const user = userEvent.setup();
    show({ ...PREVIEW_HUB_COACH, tripEvents: { rows: [], error: true } }, writes(), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    await expectCode('CH-10210', /Upcoming events didn’t load/);
    cleanup();
    show({ ...PREVIEW_HUB_COACH, tripEvents: { rows: [], error: false } }, writes(), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    await expectCode('CH-10312', /Add the tournament in Calendar/);
    expect(screen.getByRole('radio', { name: /No calendar event/ }).getAttribute('aria-checked')).toBe('true');
  });

  it("CH-10211 an event whose invitees didn’t load: travelers can’t be chosen, and Publish leaves the event’s invitees alone", async () => {
    const user = userEvent.setup();
    const data = { ...PREVIEW_HUB_COACH, tripEvents: { rows: PREVIEW_HUB_COACH.tripEvents.rows.map((e) => ({ ...e, invited: null })), error: false } };
    const w = show(data, writes({ planTrip: vi.fn(async () => ({ success: true, data: { id: 'x' } })) }), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /ECU Intercollegiate/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await expectCode('CH-10211', /can’t be chosen now/);
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    await user.click(d.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(w.planTrip).toHaveBeenCalledTimes(1));
    expect(w.setTravelers).not.toHaveBeenCalled();
  });

  it("New announcement offers the next trip’s travelers as an audience, and sends to exactly them", async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_COACH, writes());
    await user.click(screen.getByRole('button', { name: 'New announcement' }));
    const d = within(await screen.findByRole('dialog', { name: 'New announcement' }));
    await user.type(d.getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.type(d.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(d.getByRole('radio', { name: /travelers · 5$/ }));
    await user.click(d.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(w.postAnnouncement).toHaveBeenCalledWith(expect.objectContaining({ playerIds: ['theo', 'sofia', 'ava', 'eli', 'priya'] })));
  });

  it('CH-10107 CH-10108 CH-10404 CH-10007 101201 assigning a task: a name, at least one player; the whole team by default', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean }) => void = () => {};
    const assign = vi.fn(() => new Promise<{ success: boolean }>((r) => (release = r)));
    show(PREVIEW_HUB_COACH, writes({ assignTask: assign }), 'tasks');
    await user.click(screen.getByRole('button', { name: 'Assign a task' }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign a task' });
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));
    await expectCode('CH-10107');
    await user.type(within(dialog).getByRole('textbox', { name: 'Task' }), 'Book physicals');
    for (const p of PREVIEW_HUB_COACH.players) await user.click(within(dialog).getByRole('button', { name: p.name }));
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));
    await expectCode('CH-10108');
    await user.click(within(dialog).getByRole('button', { name: 'Ava Lindqvist' }));
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));
    await expectCode('CH-10404', /Assigning…/);
    expect(assign).toHaveBeenCalledWith({ teamId: 't1', title: 'Book physicals', detail: '', dueDate: null, playerIds: ['ava'] });
    release({ success: false });
    await expectCode('CH-10007', /Couldn’t assign Book physicals/);
    // The sheet stays open with everything as typed.
    expect(dialogOpen()).toBe(true);
    expect((within(dialog).getByRole('textbox', { name: 'Task' }) as HTMLInputElement).value).toBe('Book physicals');
    expect(within(dialog).getByRole('button', { name: 'Ava Lindqvist' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(dialog).getByRole('button', { name: 'Eli Brandt' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('CH-10401 CH-10008 uploading a file shows its progress; a failed upload says which file', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean }) => void = () => {};
    const up = vi.fn(() => new Promise<{ success: boolean }>((r) => (release = r)));
    show(PREVIEW_HUB_COACH, writes({ uploadDocument: up }), 'docs');
    const input = document.querySelector('.ch-hn input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(['x'], 'Local rules.pdf', { type: 'application/pdf' }));
    await user.click(await screen.findByRole('button', { name: 'Upload' }));
    await expectCode('CH-10401', /Uploading/);
    expect(up).toHaveBeenCalledWith(expect.objectContaining({ teamId: 't1', folder: null }));
    release({ success: false });
    await expectCode('CH-10008', /Couldn’t upload Local rules\.pdf/);
  });

  it('CH-10501 CH-10502 CH-10503 CH-10009 deleting asks first, silently (the warning plays as the confirmed delete lands); a refusal keeps the item', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_COACH, writes({ deleteDocument: refuse() }), 'ann');
    await user.click(screen.getAllByRole('button', { name: /More for Short-game block/ })[0]!);
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    await expectCode('CH-10501', /acknowledgements go with it\. This can’t be undone\./);
    // NP-05: an alert that names the item, its focus on Cancel so Enter never deletes.
    const ask = screen.getByRole('alertdialog', { name: 'Delete “Short-game block moves to Green 2”?' });
    await waitFor(() => expect(document.activeElement).toBe(within(ask).getByRole('button', { name: 'Cancel' })));
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }));
    await tab('Tasks');
    await deleteTaskRow(user, 'Sign travel waiver');
    await expectCode('CH-10502', /players’ lists, done or not\. This can’t be undone\./);
    await user.click(await confirmButton('Delete task'));
    expect(w.deleteTask).toHaveBeenCalledWith('t1');
    await waitFor(() => expect(screen.queryByText('Sign travel waiver')).toBeNull());
    await tab('Documents');
    await user.click(screen.getByRole('button', { name: 'More for NCAA hours log' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete file' }));
    await expectCode('CH-10503', /can’t be undone/);
    await user.click(screen.getByRole('button', { name: 'Delete file' }));
    await expectCode('CH-10009', /Couldn’t delete NCAA hours log/);
    expect(screen.getByText('NCAA hours log')).toBeTruthy();
  });

  // The trip's own checks (the payload, the dates and times, what the loader gives Edit) are in hub-trip-manage.test.tsx.
  it('CH-10504 CH-10009 CH-10013 deleting a trip asks first; a refusal keeps it; a refused edit keeps the sheet', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_COACH, writes({ deleteTrip: refuse(), editTrip: refuse() }), 'travel');
    // A later trip carries its own Delete; Edit trip is on the trip Travel shows (SPEC 5).
    await user.click(screen.getByRole('button', { name: 'Delete Seahawk Intercollegiate' }));
    await expectCode('CH-10504', /expenses and budgets are deleted with it/);
    expect(w.deleteTrip).not.toHaveBeenCalled();
    await user.click(await confirmButton('Delete trip'));
    await expectCode('CH-10009', /Couldn’t delete Seahawk Intercollegiate/);
    expect(screen.getByText('Seahawk Intercollegiate')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: /^Seahawk Intercollegiate/ }));
    await user.click(within(document.querySelector<HTMLElement>('.ch-hn-focal')!).getByRole('button', { name: 'Edit trip' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Edit trip' })).getByRole('button', { name: 'Save changes' }));
    await expectCode('CH-10013', /Couldn’t update Seahawk Intercollegiate/);
    expect(w.editTrip).toHaveBeenCalledWith(expect.objectContaining({ id: 'sea', departDate: '2026-11-14', departTime: '11:00', returnDate: '2026-11-16' }), true);
    expect(screen.getByRole('dialog', { name: 'Edit trip' })).toBeTruthy();
  });

  it('CH-10305 a coach with nothing posted: New announcement and Plan a trip', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH_EMPTY);
    expect(code('CH-10305')!.textContent).toMatch(/Nothing posted yet/);
    await user.click(within(code('CH-10305') as HTMLElement).getByRole('button', { name: 'Plan a trip' }));
    expect(await screen.findByRole('dialog', { name: 'Plan a trip' })).toBeTruthy();
    cleanup();
    // The sentence asks for an announcement, and its button opens one (EAR-C16).
    show(PREVIEW_HUB_COACH_EMPTY);
    await user.click(within(code('CH-10305') as HTMLElement).getByRole('button', { name: 'Post an announcement' }));
    expect(await screen.findByRole('dialog', { name: 'New announcement' })).toBeTruthy();
  });

  it('CH-10201 the coach’s failed reads', () => {
    show(PREVIEW_HUB_COACH_FAILED);
    // SPEC 8's words: "Couldn't load {what}."
    expect(code('CH-10201')!.textContent).toMatch(/The next 7 days didn’t load/);
  });

  it('CH-10309 no team: coach and player each get their own words', async () => {
    teamOf.current = null;
    session.current = { userId: 'u1', coach: { id: 'c1', full_name: 'Maya Reyes' }, player: null };
    render(await ClubhouseHubRoute({}));
    expect(code('CH-10309')!.textContent).toMatch(/Once your team is set up/);
    expect(within(code('CH-10309') as HTMLElement).getByRole('link', { name: 'Open team settings' }).getAttribute('href')).toBe('/golf/dashboard/settings?section=team');
    document.body.innerHTML = '';
    session.current = { userId: 'u2', coach: null, player: { id: 'p1', first_name: 'Theo', last_name: 'Marchetti' } };
    render(await ClubhouseHubRoute({}));
    expect(code('CH-10309')!.textContent).toMatch(/Ask your coach for your team’s code/);
    // A player joins a team from Golf profile (CH-8302).
    expect(within(code('CH-10309') as HTMLElement).getByRole('link', { name: 'Open team settings' }).getAttribute('href')).toBe('/golf/dashboard/settings?section=golf');
  });

  it('100102 ?tab= opens a tab the role has, else Home', () => {
    expect(parseHubTab('tasks', 'coach')).toBe('tasks');
    expect(parseHubTab('tasks', 'player')).toBe('tasks');
    expect(parseHubTab('nonsense', 'player')).toBe('home');
    expect(parseHubTab(undefined, 'coach')).toBe('home');
  });
});

describe('Team Hub · the loader', () => {
  const team = { data: { name: 'Varsity', season: 'Fall 2026' } };
  const base = () => {
    actions.docs.mockResolvedValue({ data: [], error: null });
    actions.notifs.mockResolvedValue({ success: true, data: { items: [] } });
  };

  it('102101 102301 a player: their own summary; a failed summary marks RSVPs, trips and tasks failed, never empty', async () => {
    base();
    tables.current = { golf_teams: team, golf_team_members: { data: [] } };
    actions.summary.mockRejectedValue(new Error('events read failed'));
    actions.playerAnns.mockResolvedValue({ success: true, data: [] });
    const data = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect(actions.summary).toHaveBeenCalledWith('t1', 'p1');
    expect(data.rsvps.error && data.trips.error && data.tasks.error).toBe(true);
    expect(data.announcements.error).toBe(false);
    expect(data.players).toEqual([]);
    expect(logServer).toHaveBeenCalledWith('hub', 'playerSummary', expect.anything());
  });

  // Player audit 13 Dec 2026: the aggregate lists the newest five posts of the last 30 days, so a July post still owed
  // was in Messages' card and nowhere on Team Hub ("Nothing is asked of you"). The owed read (owed-acks.ts) adds it.
  it('a player: a post owed from months ago is listed asking for its Got it; a failed owed read fails the posts', async () => {
    base();
    const owedPosts = (answer: { data?: unknown; error?: unknown }) => (filters: Array<[string, unknown[]]>) =>
      filters.some(([k, a]) => k === 'eq' && a[0] === 'requires_acknowledgement') ? answer : { data: [] };
    const july = { id: 'jul7', title: 'Tournament Conduct & Uniform Policy Reminder', body: 'Read it.', urgency: 'normal', created_by: null, created_at: '2026-07-07T10:00:00Z', published_at: '2026-07-07T10:00:00Z', is_test: false, requires_acknowledgement: true, golf_announcement_documents: [{ count: 0 }] };
    tables.current = { golf_teams: team, golf_team_members: { data: [] }, golf_announcements: owedPosts({ data: [july] }), golf_announcement_acknowledgements: { data: [] } };
    actions.summary.mockResolvedValue({ events: [], trips: [], tasks: [], announcements: [], announcementsLoadError: false });
    const data = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect(data.announcements.error).toBe(false);
    expect(data.announcements.rows.map((a) => [a.id, a.needAck, a.acked])).toEqual([['jul7', true, false]]);

    tables.current = { ...tables.current, golf_announcements: owedPosts({ error: { message: 'timeout' } }) };
    const failed = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect(failed.announcements.error).toBe(true);
    expect(logServer).toHaveBeenCalledWith('hub', 'owedAcks', expect.anything());
  });

  it('C-19 a player’s failed invite read leaves a trip unknown (—), never “Not traveling”', async () => {
    base();
    const soon = new Date(Date.now() + 2 * 86400000).toISOString();
    // The aggregate's trips carry no event_id (its select leaves it out); the itinerary read supplies it.
    tables.current = { golf_teams: team, golf_team_members: { data: [] }, golf_events: { data: [] }, golf_travel_itineraries: { data: [{ id: 'tr1', event_id: 'e2' }] }, golf_event_attendance: { error: { message: 'attendance down' } } };
    actions.summary.mockResolvedValue({
      events: [],
      trips: [{ id: 'tr1', event_name: 'Seahawk', destination: 'Wilmington', departure_date: soon.slice(0, 10), return_date: soon.slice(0, 10), transportation_type: 'bus' }],
      tasks: [],
      announcements: [],
      announcementsLoadError: false,
    });
    const data = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect(data.trips.rows[0]!.mine).toBeNull();
    expect(logServer).toHaveBeenCalledWith('hub', 'tripInvites', expect.anything());
  });

  it('C-20 capped reads: tasks keep the latest due and show soonest first, trip events leave out practices and meetings, and each says how many there are', async () => {
    base();
    actions.coachAnns.mockResolvedValue({ success: true, data: [] });
    const asked: Record<string, Array<[string, unknown[]]>> = {};
    tables.current = {
      golf_teams: team,
      golf_team_members: { data: [] },
      golf_events: (filters) => {
        asked[filters.some(([k]) => k === 'not') ? 'tripEvents' : 'events'] = filters;
        return { data: [], count: 0 };
      },
      golf_travel_itineraries: { data: [] },
      golf_event_attendance: { data: [] },
      golf_tasks: (filters) => {
        asked.tasks = filters;
        return {
          data: [
            { id: 'k3', title: 'Undated', description: null, due_date: null, category: null, status: 'pending' },
            { id: 'k2', title: 'Later', description: null, due_date: '2026-10-20', category: null, status: 'pending' },
            { id: 'k1', title: 'Sooner', description: null, due_date: '2026-10-02', category: null, status: 'pending' },
          ],
          count: 140,
        };
      },
      golf_task_assignments: { data: [] },
    };
    const data = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    expect(data.tasks.rows.map((t) => t.id)).toEqual(['k1', 'k2', 'k3']);
    expect(data.tasks.total).toBe(140);
    expect(asked.tasks).toContainEqual(['order', ['due_date', { ascending: false, nullsFirst: true }]]);
    expect(asked.tripEvents).toContainEqual(['not', ['event_type', 'in', '(class,practice,meeting)']]);
    expect(data.tripEvents.total).toBe(0);
  });

  it('QA rows a team flagged is_test never reach a coach: the test post, task, trip and file are left out, the real ones stay, and the task count drops with them', async () => {
    base();
    const post = (id: string) => ({ id, title: id, body: 'x', created_by: null, published_at: '2026-10-14T17:00:00Z', created_at: '2026-10-14T17:00:00Z', urgency: null, requires_acknowledgement: false, acknowledged_count: 0, recipient_count: 0, total_recipients: 0, task_count: 0, completed_task_count: 0, document_count: 0 });
    actions.coachAnns.mockResolvedValue({ success: true, data: [post('real-post'), post('qa-post')] });
    const doc = (id: string) => ({ id, title: id, folder: null, file_type: 'pdf', file_url: `x/${id}.pdf`, file_size: 10, updated_at: '2026-10-10T12:00:00Z', created_at: null, is_public: true });
    actions.docs.mockResolvedValue({ data: [doc('real-doc'), doc('qa-doc')], error: null });
    const soon = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const trip = (id: string) => ({ id, event_name: id, destination: 'Wilmington', departure_date: soon, return_date: soon, transportation_type: 'bus', event_id: null });
    const task = (id: string) => ({ id, title: id, description: null, due_date: '2026-10-20', category: null, status: 'pending' });
    // The flag read is by id for this team: it answers with the test rows only, and the main reads answer with everything.
    const flagged = (ids: string[], all: unknown[], count?: number) => (filters: Array<[string, unknown[]]>) =>
      filters.some(([k, a]) => k === 'eq' && a[0] === 'is_test' && a[1] === true)
        ? { data: ids.map((id) => ({ id, is_test: true })) }
        : { data: all, ...(count != null ? { count } : {}) };
    tables.current = {
      golf_teams: team,
      golf_team_members: { data: [] },
      golf_events: { data: [], count: 0 },
      golf_event_attendance: { data: [] },
      golf_task_assignments: { data: [] },
      golf_announcements: flagged(['qa-post'], []),
      golf_documents: flagged(['qa-doc'], []),
      golf_travel_itineraries: flagged(['qa-trip'], [trip('real-trip'), trip('qa-trip')]),
      golf_tasks: flagged(['qa-task'], [task('real-task'), task('qa-task')], 2),
    };
    const data = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    expect(data.announcements.rows.map((a) => a.id)).toEqual(['real-post']);
    expect(data.documents.folders.flatMap((f) => f.files.map((d) => d.id))).toEqual(['real-doc']);
    expect(data.trips.rows.map((t) => t.id)).toEqual(['real-trip']);
    expect(data.tasks.rows.map((t) => t.id)).toEqual(['real-task']);
    expect(data.tasks.total).toBe(1);
  });

  it('a failed test-row read hides nothing and is logged, and an answer that ignores the filter never hides a real row', async () => {
    base();
    actions.coachAnns.mockResolvedValue({ success: true, data: [] });
    const task = (id: string) => ({ id, title: id, description: null, due_date: '2026-10-20', category: null, status: 'pending' });
    tables.current = {
      golf_teams: team,
      golf_team_members: { data: [] },
      golf_events: { data: [], count: 0 },
      golf_event_attendance: { data: [] },
      golf_task_assignments: { data: [] },
      golf_announcements: { error: { message: 'down' } },
      golf_documents: { data: [] },
      golf_travel_itineraries: { data: [] },
      // No is_test on the rows: the flag read sees the same rows as the main read, and none of them is flagged.
      golf_tasks: { data: [task('t1'), task('t2')], count: 2 },
    };
    const data = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    expect(data.tasks.rows.map((t) => t.id).sort()).toEqual(['t1', 't2']);
    expect(logServer).toHaveBeenCalledWith('hub', 'testRows:golf_announcements', expect.anything());
  });

  it('C-20 a capped task list says so', () => {
    const rows = PREVIEW_HUB_COACH.tasks.rows;
    show({ ...PREVIEW_HUB_COACH, tasks: { rows, error: false, total: rows.length + 40 } }, writes(), 'tasks');
    // The list's heading says how many of how many it shows.
    expect(within(screen.getByRole('region', { name: 'Tasks' })).getByText(`${rows.length} of ${rows.length + 40}`)).toBeTruthy();
  });

  it('a coach’s RSVPs section lists only this week’s events that require an RSVP; the trip builder still sees every event (owner, 2026-10-08)', async () => {
    base();
    actions.coachAnns.mockResolvedValue({ success: true, data: [] });
    const soon = new Date(Date.now() + 2 * 86400000).toISOString();
    const events = [
      { id: 'e1', title: 'Team dinner', event_type: 'meeting', start_time: soon, all_day: false, location: 'Carolina Inn', requires_rsvp: true },
      { id: 'e3', title: 'Range work', event_type: 'tournament', start_time: soon, all_day: false, location: 'Range', requires_rsvp: false },
    ];
    tables.current = {
      golf_teams: team,
      golf_team_members: { data: [] },
      // The fake answers every chain; this one honours the RSVP filter the way PostgREST would.
      golf_events: (filters) => ({
        data: filters.some(([k, args]) => k === 'eq' && args[0] === 'requires_rsvp' && args[1] === true) ? events.filter((e) => e.requires_rsvp === true) : events,
      }),
      golf_event_attendance: { data: [] },
    };
    const data = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    expect(data.rsvps.rows.map((r) => r.eventId)).toEqual(['e1']);
    expect(data.tripEvents.rows.map((r) => r.id)).toEqual(['e1', 'e3']);
  });

  it('102101 a coach: reply counts, travelers from the trip’s event, task completion, each read once for every event and task together', async () => {
    base();
    actions.coachAnns.mockResolvedValue({ success: true, data: [] });
    const soon = new Date(Date.now() + 2 * 86400000).toISOString();
    const inAWeek = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const reads = { attendance: 0, assignments: 0 };
    tables.current = {
      golf_teams: team,
      golf_team_members: { data: [{ player: { id: 'p1', first_name: 'Eli', last_name: 'Brandt' } }, { player: { id: 'p2', first_name: 'Ava', last_name: 'Lindqvist' } }] },
      golf_events: { data: [{ id: 'e1', title: 'Team dinner', event_type: 'meeting', start_time: soon, location: 'Carolina Inn' }] },
      golf_travel_itineraries: { data: [{ id: 'tr1', event_id: 'e2', event_name: 'Seahawk', destination: 'Wilmington', departure_date: inAWeek, return_date: inAWeek, transportation_type: 'bus' }] },
      golf_event_attendance: () => {
        reads.attendance += 1;
        return {
          data: [
            { event_id: 'e1', player_id: 'p1', status: 'accepted' },
            { event_id: 'e1', player_id: 'p2', status: 'pending' },
            { event_id: 'e2', player_id: 'p2', status: 'accepted' },
          ],
        };
      },
      golf_tasks: {
        data: [
          { id: 'k1', title: 'Waiver', description: null, due_date: null, category: null, status: 'pending' },
          { id: 'k2', title: 'Physicals', description: null, due_date: null, category: null, status: 'pending' },
        ],
      },
      golf_task_assignments: () => {
        reads.assignments += 1;
        // Each assignment is a roster player's, as every real row is (the counts are the active roster's, §7 #4).
        return { data: [{ task_id: 'k1', player_id: 'p1', status: 'completed' }, { task_id: 'k1', player_id: 'p2', status: 'pending' }] };
      },
    };
    const data = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    // Two events (one is the trip's) and two tasks, and still one read of each: never a request per row.
    expect(reads).toEqual({ attendance: 1, assignments: 1 });
    expect(data.rsvps.rows[0]!.counts).toEqual({ going: 1, maybe: 0, no: 0, none: 1 });
    expect(data.trips.rows[0]!.travelers).toEqual(['Ava Lindqvist']);
    expect(data.trips.rows[0]!.travelerIds).toEqual(['p2']);
    expect(data.trips.rows[0]!.upcoming).toBe(true);
    // The trip builder's events come with who is invited, from the same one attendance read.
    expect(data.tripEvents.rows[0]).toMatchObject({ id: 'e1', title: 'Team dinner', location: 'Carolina Inn', invited: ['p1', 'p2'] });
    expect(data.tasks.rows[0]!.done).toEqual([1, 2]);
    expect(data.players.map((p) => p.name)).toEqual(['Ava Lindqvist', 'Eli Brandt']);
  });

  it('102101 102301 every failed read is flagged on its own section and logged by name, and a section that read fine still shows', async () => {
    actions.docs.mockResolvedValue({ data: null, error: 'documents failed' });
    actions.notifs.mockRejectedValue(new Error('bell down'));
    actions.coachAnns.mockResolvedValue({ success: true, data: [] });
    tables.current = {
      golf_teams: team,
      golf_team_members: { data: [] },
      golf_travel_itineraries: { error: { message: 'trips down' } },
      golf_tasks: { error: { message: 'tasks down' } },
      golf_events: { error: { message: 'events down' } },
    };
    const data = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    expect([data.documents.error, data.updates.error, data.trips.error, data.tasks.error, data.rsvps.error, data.tripEvents.error]).toEqual([true, true, true, true, true, true]);
    expect(data.announcements.error).toBe(false);
    for (const read of ['documents', 'updates', 'trips', 'tasks', 'events', 'tripEvents']) expect(logServer).toHaveBeenCalledWith('hub', read, expect.anything());
  });

  it('102101 CH-10208 a failed roster read is flagged for a coach, not passed off as an empty team, and logged', async () => {
    base();
    actions.coachAnns.mockResolvedValue({ success: true, data: [] });
    tables.current = { golf_teams: team, golf_team_members: { error: { message: 'roster down' } } };
    const coach = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    expect([coach.players, coach.playersError]).toEqual([[], true]);
    expect(logServer).toHaveBeenCalledWith('hub', 'roster', expect.anything());
    // Without the roster a trip's travelers are unknown (null), never "0 travelers".
    const inAWeek = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    tables.current = {
      golf_teams: team,
      golf_team_members: { error: { message: 'roster down' } },
      golf_travel_itineraries: { data: [{ id: 'tr1', event_id: 'e2', event_name: 'Seahawk', destination: 'Wilmington', departure_date: inAWeek, return_date: inAWeek, transportation_type: 'bus' }] },
      golf_event_attendance: { data: [{ event_id: 'e2', player_id: 'p2', status: 'accepted' }] },
    };
    const trip = (await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null })).trips.rows[0]!;
    expect([trip.travelers, trip.travelerIds, trip.travelerCount]).toEqual([null, null, null]);
    tables.current = { golf_teams: team, golf_team_members: { data: [] } };
    expect((await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null })).playersError).toBe(false);
  });

  it('101501 the posts a coach reads carry the urgency they were posted with, and one the server does not know reads as normal, so an edit sends it back as it was', async () => {
    base();
    const post = (id: string, urgency: string | null) => ({
      id,
      title: id,
      body: 'x',
      created_by: null,
      published_at: '2026-10-14T17:00:00Z',
      created_at: '2026-10-14T17:00:00Z',
      urgency,
      requires_acknowledgement: false,
      acknowledged_count: 0,
      recipient_count: 0,
      total_recipients: 0,
      task_count: 0,
      completed_task_count: 0,
      document_count: 0,
    });
    actions.coachAnns.mockResolvedValue({ success: true, data: [post('a', 'urgent'), post('b', 'low'), post('c', 'high'), post('d', null), post('e', 'panic')] });
    tables.current = { golf_teams: team, golf_team_members: { data: [] } };
    const coach = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    expect(coach.announcements.rows.map((r) => r.urgency)).toEqual(['urgent', 'low', 'high', 'normal', 'normal']);
  });

  it('files group into folders ("Team" for none), newest first, with a type and a size', () => {
    const f = formatters('America/New_York', new Date('2026-10-14T18:00:00Z'));
    const out = folders(
      [
        { id: 'a', title: 'Old', folder: null, file_type: 'pdf', file_url: 'x/a.pdf', file_size: 2048, updated_at: '2026-08-01T12:00:00Z', created_at: null },
        { id: 'b', title: 'New', folder: '', file_type: null, file_url: 'x/b.xlsx?sig=1', file_size: 3 * 1024 * 1024, updated_at: '2026-10-10T12:00:00Z', created_at: null },
        { id: 'c', title: 'Waiver', folder: 'Trips', file_type: 'application/msword', file_url: 'x/c', file_size: null, updated_at: null, created_at: '2026-10-01T12:00:00Z' },
      ],
      f,
    );
    expect(out.map((x) => x.name)).toEqual(['Team', 'Trips']);
    expect(out[0]!.files.map((x) => [x.title, x.type, x.size])).toEqual([
      ['New', 'XLS', '3.0 MB'],
      ['Old', 'PDF', '2 KB'],
    ]);
  });

  it('labels in the team’s timezone: today, yesterday, a weekday, a date', () => {
    const f = formatters('America/New_York', new Date('2026-10-14T18:00:00Z'));
    expect(f.ago('2026-10-14T13:05:00Z')).toBe('Today 9:05 AM');
    expect(f.ago('2026-10-13T13:05:00Z')).toBe('Yesterday');
    expect(f.due('2026-10-15', '2026-10-14')).toBe('Tomorrow');
    expect(f.range('2026-11-03', '2026-11-05')).toBe('Tue, Nov 3 – Thu 5');
    expect(f.clock('15:30:00')).toBe('3:30 PM');
  });
});

type User = ReturnType<typeof userEvent.setup>;

/** A tab the page opened for a file: what `window.open('', '_blank')` gives back. */
const fileTab = () => ({ location: { href: '' }, close: vi.fn() });
let fileTabs: Array<ReturnType<typeof fileTab>> = [];

const openRowMenu = async (user: User, name: RegExp | string, item: string) => {
  await user.click(screen.getAllByRole('button', { name })[0]!);
  await user.click(await screen.findByRole('menuitem', { name: item }));
};
/** A coach's task row opens to its Delete task ("Next up" Tasks, SPEC 7); the question that follows asks with its own. */
const deleteTaskRow = async (user: User, title: string) => {
  const row = screen.getAllByText(title).map((e) => e.closest<HTMLElement>('.ch-hn-trow')).find(Boolean)!;
  if (row.querySelector(':scope > button')!.getAttribute('aria-expanded') !== 'true') await user.click(row.querySelector<HTMLElement>(':scope > button')!);
  await user.click(within(row).getByRole('button', { name: 'Delete task' }));
};
/** A post's title on Announcements: the lead post's heading or an earlier post's title line ("Next up", SPEC 4). */
const postTitle = (name: string) => screen.queryAllByText(name).find((e) => e.matches('.ch-hn-post__t, .ch-hn-op__t') && !e.closest('[data-leaving]')) ?? null;
const confirmButton = async (name: string) => within(await screen.findByRole('alertdialog')).getByRole('button', { name });
const reopen = async (user: User, opener: string, dialogName: string, field: string) => {
  await user.click(screen.getByRole('button', { name: opener }));
  return (within(await screen.findByRole('dialog', { name: dialogName })).getByRole('textbox', { name: field }) as HTMLInputElement).value;
};
const refreshed = () => waitFor(() => expect(router.refresh).toHaveBeenCalled());

/** Every write on the page, driven the way a person drives it, with what must not have happened after a refusal and what must have after it lands. */
interface Scenario {
  name: string;
  code: string;
  key: keyof ChHubWrites;
  data: ChTeamHub;
  tab?: ChHubTab;
  failed: RegExp;
  /** The success toast; empty when the change lands without one (Got it, opening a file). */
  done: string;
  drive: (user: User) => Promise<void>;
  /** After a refused write: nothing that follows a landed write has happened. */
  notYet: () => void;
  /** After it lands, by the first press or by Retry: everything the button does has happened. */
  landed: (user: User) => Promise<void>;
  /** After a press while offline, when that differs from notYet. */
  stays?: () => void;
}

const acceptDinner = () => screen.getByRole('button', { name: 'Accept Team dinner' });
const SHORT_GAME = 'Short-game block moves to Green 2';
const SHORT_GAME_EDITED = 'Short-game block moves to Green 3';
const scenarios: Scenario[] = [
  {
    name: 'an accept',
    code: 'CH-10001',
    key: 'reply',
    data: PREVIEW_HUB_PLAYER,
    failed: /Couldn’t accept Team dinner/,
    done: '',
    drive: (user) => user.click(acceptDinner()),
    notYet: () => expect(acceptDinner()).toBeTruthy(),
    landed: () => waitFor(() => expect(queueRow('Team dinner').textContent).toContain('Accepted')),
  },
  {
    name: 'Got it',
    code: 'CH-10002',
    key: 'acknowledge',
    data: PREVIEW_HUB_PLAYER,
    failed: /Couldn’t acknowledge “Pairings and tee times for Thursday”/,
    done: '',
    drive: (user) => user.click(screen.getByRole('button', { name: 'Got it' })),
    notYet: () => expect(screen.getByRole('button', { name: 'Got it' })).toBeTruthy(),
    landed: async () => {
      await screen.findByText('Acknowledged');
      expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
    },
  },
  {
    name: 'checking off a task',
    code: 'CH-10003',
    key: 'completeTask',
    data: PREVIEW_HUB_PLAYER,
    tab: 'tasks',
    failed: /Couldn’t mark Sign travel waiver done/,
    done: 'Sign travel waiver done',
    drive: (user) => user.click(screen.getByRole('button', { name: 'Sign travel waiver' })),
    notYet: () => expect(screen.getByRole('button', { name: 'Sign travel waiver' }).getAttribute('aria-pressed')).toBe('false'),
    landed: () => waitFor(() => expect(screen.getByRole('button', { name: 'Sign travel waiver, done' }).getAttribute('aria-pressed')).toBe('true')),
  },
  {
    name: 'opening a file',
    code: 'CH-10004',
    key: 'openDocument',
    data: PREVIEW_HUB_PLAYER,
    tab: 'docs',
    failed: /Couldn’t open Travel waiver/,
    done: '',
    drive: async (user) => {
      fileTabs = [fileTab(), fileTab()];
      const queue = [...fileTabs];
      vi.spyOn(window, 'open').mockImplementation(() => queue.shift() as unknown as Window);
      await user.click(screen.getByRole('button', { name: 'Open Travel waiver, PDF · Oct 10' }));
    },
    notYet: () => {
      expect(fileTabs[0]!.close).toHaveBeenCalled();
      expect(fileTabs[0]!.location.href).toBe('');
      // The file can be pressed again.
      expect(screen.getByRole('button', { name: 'Open Travel waiver, PDF · Oct 10' }).hasAttribute('disabled')).toBe(false);
    },
    // A Retry is a second tap, so it opens its own tab: the link lands in one of them.
    landed: () => waitFor(() => expect(fileTabs.some((t) => t.location.href === 'https://files.example/d1')).toBe(true)),
    // Offline nothing is sent, and no blank tab is opened and left behind.
    stays: () => expect(window.open).not.toHaveBeenCalled(),
  },
  {
    name: 'posting an announcement',
    code: 'CH-10005',
    key: 'postAnnouncement',
    data: PREVIEW_HUB_COACH,
    failed: /Couldn’t post the announcement/,
    done: 'Posted “Bus leaves at 6”',
    drive: async (user) => {
      await user.click(screen.getByRole('button', { name: 'New announcement' }));
      const d = within(await screen.findByRole('dialog', { name: 'New announcement' }));
      await user.type(d.getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
      await user.type(d.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
      await user.click(d.getByRole('button', { name: 'Post' }));
    },
    notYet: () => {
      expect(dialogOpen()).toBe(true);
      expect((screen.getByRole('textbox', { name: 'Headline' }) as HTMLInputElement).value).toBe('Bus leaves at 6');
      expect(router.refresh).not.toHaveBeenCalled();
    },
    landed: async (user) => {
      await waitFor(() => expect(dialogOpen()).toBe(false));
      await refreshed();
      // The form is clear for the next post.
      expect(await reopen(user, 'New announcement', 'New announcement', 'Headline')).toBe('');
    },
  },
  {
    name: 'saving a trip',
    code: 'CH-10006',
    key: 'planTrip',
    data: PREVIEW_HUB_COACH,
    tab: 'travel',
    failed: /Couldn’t save Seahawk/,
    done: 'Seahawk is on Travel',
    drive: async (user) => {
      await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
      const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
      await user.click(d.getByRole('radio', { name: /No calendar event/ }));
      await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
      await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
      await user.type(d.getByRole('textbox', { name: 'Trip' }), 'Seahawk');
      await user.type(d.getByRole('textbox', { name: 'Where' }), 'Wilmington');
      fireEvent.change(d.getByLabelText('Departs'), { target: { value: '2026-11-14' } });
      await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
      await user.click(d.getByRole('button', { name: 'Publish' }));
    },
    notYet: () => {
      expect(dialogOpen()).toBe(true);
      // Still on the last step, with the trip in its summary.
      expect(screen.getByText('Seahawk · Wilmington')).toBeTruthy();
      expect(router.refresh).not.toHaveBeenCalled();
    },
    landed: async (user) => {
      await waitFor(() => expect(dialogOpen()).toBe(false));
      await refreshed();
      // Reopened, the builder starts over at its first step.
      await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
      const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
      expect(d.getByText('Event').getAttribute('aria-current')).toBe('step');
    },
  },
  {
    name: 'assigning a task',
    code: 'CH-10007',
    key: 'assignTask',
    data: PREVIEW_HUB_COACH,
    tab: 'tasks',
    failed: /Couldn’t assign Book physicals/,
    done: 'Book physicals assigned to the team',
    drive: async (user) => {
      await user.click(screen.getByRole('button', { name: 'Assign a task' }));
      const d = within(await screen.findByRole('dialog', { name: 'Assign a task' }));
      await user.type(d.getByRole('textbox', { name: 'Task' }), 'Book physicals');
      await user.click(d.getByRole('button', { name: 'Assign' }));
    },
    notYet: () => {
      expect(dialogOpen()).toBe(true);
      expect((screen.getByRole('textbox', { name: 'Task' }) as HTMLInputElement).value).toBe('Book physicals');
      expect(router.refresh).not.toHaveBeenCalled();
    },
    landed: async (user) => {
      await waitFor(() => expect(dialogOpen()).toBe(false));
      await refreshed();
      expect(await reopen(user, 'Assign a task', 'Assign a task', 'Task')).toBe('');
    },
  },
  {
    name: 'uploading a file',
    code: 'CH-10008',
    key: 'uploadDocument',
    data: PREVIEW_HUB_COACH,
    tab: 'docs',
    failed: /Couldn’t upload Local rules\.pdf/,
    done: 'Local rules shared with the team',
    drive: async (user) => {
      await user.upload(document.querySelector('.ch-hn input[type="file"]') as HTMLInputElement, new File(['x'], 'Local rules.pdf', { type: 'application/pdf' }));
      await user.click(await screen.findByRole('button', { name: 'Upload' }));
    },
    notYet: () => expect(router.refresh).not.toHaveBeenCalled(),
    landed: async () => {
      await refreshed();
      // The drop zone is free again.
      await waitFor(() => expect(code('CH-10401')).toBeNull());
    },
  },
  {
    name: 'editing an announcement',
    code: 'CH-10010',
    key: 'editAnnouncement',
    data: PREVIEW_HUB_COACH,
    tab: 'ann',
    failed: /Couldn’t save the announcement/,
    done: `Saved “${SHORT_GAME_EDITED}”`,
    drive: async (user) => {
      await openRowMenu(user, new RegExp(`More for ${SHORT_GAME}`), 'Edit');
      const d = within(await screen.findByRole('dialog', { name: 'Edit announcement' }));
      await user.clear(d.getByRole('textbox', { name: 'Headline' }));
      await user.type(d.getByRole('textbox', { name: 'Headline' }), SHORT_GAME_EDITED);
      await user.click(d.getByRole('button', { name: 'Save changes' }));
    },
    notYet: () => {
      // The words stay in the sheet, and the card still says what was posted.
      expect(dialogOpen()).toBe(true);
      expect((screen.getByRole('textbox', { name: 'Headline' }) as HTMLInputElement).value).toBe(SHORT_GAME_EDITED);
      expect(postTitle(SHORT_GAME_EDITED)).toBeNull();
      expect(router.refresh).not.toHaveBeenCalled();
    },
    landed: async () => {
      await waitFor(() => expect(dialogOpen()).toBe(false));
      expect(postTitle(SHORT_GAME_EDITED)).not.toBeNull();
      expect(postTitle(SHORT_GAME)).toBeNull();
      await refreshed();
    },
  },
  {
    name: 'deleting an announcement',
    code: 'CH-10009',
    key: 'deleteAnnouncement',
    data: PREVIEW_HUB_COACH,
    tab: 'ann',
    failed: new RegExp(`Couldn’t delete “${SHORT_GAME}”`),
    done: `Deleted “${SHORT_GAME}”`,
    drive: async (user) => {
      await openRowMenu(user, new RegExp(`More for ${SHORT_GAME}`), 'Delete');
      await user.click(screen.getByRole('button', { name: 'Delete announcement' }));
    },
    notYet: () => {
      expect(dialogOpen()).toBe(true);
      expect(postTitle(SHORT_GAME)).not.toBeNull();
      expect(router.refresh).not.toHaveBeenCalled();
    },
    landed: async () => {
      await waitFor(() => expect(dialogOpen()).toBe(false));
      expect(postTitle(SHORT_GAME)).toBeNull();
      await refreshed();
    },
  },
  {
    name: 'deleting a task',
    code: 'CH-10009',
    key: 'deleteTask',
    data: PREVIEW_HUB_COACH,
    tab: 'tasks',
    failed: /Couldn’t delete Sign travel waiver/,
    done: 'Deleted Sign travel waiver',
    drive: async (user) => {
      await deleteTaskRow(user, 'Sign travel waiver');
      await user.click(await confirmButton('Delete task'));
    },
    notYet: () => {
      expect(dialogOpen()).toBe(true);
      expect(screen.getByText('Sign travel waiver')).toBeTruthy();
      expect(router.refresh).not.toHaveBeenCalled();
    },
    landed: async () => {
      await waitFor(() => expect(dialogOpen()).toBe(false));
      // The row fades and shrinks before it unmounts (B7, S3.10, ui/ListPresence); meanwhile it is hidden and inert.
      await waitFor(() => expect(screen.queryByText('Sign travel waiver')).toBeNull());
      await refreshed();
    },
  },
  {
    name: 'deleting a file',
    code: 'CH-10009',
    key: 'deleteDocument',
    data: PREVIEW_HUB_COACH,
    tab: 'docs',
    failed: /Couldn’t delete NCAA hours log/,
    done: 'Deleted NCAA hours log',
    drive: async (user) => {
      await openRowMenu(user, 'More for NCAA hours log', 'Delete file');
      await user.click(screen.getByRole('button', { name: 'Delete file' }));
    },
    notYet: () => {
      expect(dialogOpen()).toBe(true);
      expect(screen.getByText('NCAA hours log')).toBeTruthy();
      expect(router.refresh).not.toHaveBeenCalled();
    },
    landed: async () => {
      await waitFor(() => expect(dialogOpen()).toBe(false));
      expect(screen.queryByText('NCAA hours log')).toBeNull();
      await refreshed();
    },
  },
];

describe('Team Hub · every write, by the button and by the failure toast’s Retry', () => {
  /** A confirmed delete lands with the warning, every other write with the success (Article XX). */
  const landsWith = (name: string) => (name.startsWith('deleting') ? 'warning' : 'success');
  for (const sc of scenarios) {
    it(`100901 ${sc.data.role === 'coach' ? '101501 ' : ''}${sc.name}: a change that lands names itself in a toast with the success haptic, and everything the button does follows`, async () => {
      const user = userEvent.setup();
      const w = show(sc.data, writes(), sc.tab);
      await sc.drive(user);
      if (sc.done) await screen.findByText(sc.done);
      expect(w[sc.key]).toHaveBeenCalledTimes(1);
      expect(hapticSpy).toHaveBeenCalledWith(landsWith(sc.name));
      await sc.landed(user);
    });

    it(`101401 100901 ${sc.name}: the toast’s Retry sends the same write again, and everything a landed write does follows this time too`, async () => {
      const user = userEvent.setup();
      const w = writes();
      const write = w[sc.key] as Mock;
      write.mockImplementationOnce(() => Promise.resolve({ success: false, error: 'nope' }));
      show(sc.data, w, sc.tab);
      await sc.drive(user);
      await expectCode(sc.code, sc.failed);
      expect(write).toHaveBeenCalledTimes(1);
      sc.notYet();
      hapticSpy.mockClear();
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
      expect(write.mock.calls[1]).toEqual(write.mock.calls[0]);
      if (sc.done) await screen.findByText(sc.done);
      expect(hapticSpy).toHaveBeenCalledWith(landsWith(sc.name));
      await sc.landed(user);
    });

    it(`10703 100701 ${sc.name}: offline it is not sent, the shell’s toast names what did not happen, the warning haptic fires, and nothing moves on`, async () => {
      vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
      const user = userEvent.setup();
      const w = show(sc.data, writes(), sc.tab);
      await sc.drive(user);
      await expectCode('CH-1903', sc.failed);
      expect(w[sc.key]).not.toHaveBeenCalled();
      expect(hapticSpy).toHaveBeenCalledWith('warning');
      (sc.stays ?? sc.notYet)();
    });
  }

  it('101401 CH-10401 a Retry of an upload shows the drop zone as uploading, and it cannot be pressed again until that upload is done', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean }) => void = () => {};
    const up = vi
      .fn()
      .mockResolvedValueOnce({ success: false, error: 'nope' })
      .mockImplementationOnce(() => new Promise<{ success: boolean }>((r) => (release = r)));
    show(PREVIEW_HUB_COACH, writes({ uploadDocument: up }), 'docs');
    await user.upload(document.querySelector('.ch-hn input[type="file"]') as HTMLInputElement, new File(['x'], 'Local rules.pdf', { type: 'application/pdf' }));
    await user.click(await screen.findByRole('button', { name: 'Upload' }));
    await expectCode('CH-10008');
    expect(code('CH-10401')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await expectCode('CH-10401', /Uploading/);
    expect((code('CH-10401') as HTMLButtonElement).disabled).toBe(true);
    release({ success: true });
    await waitFor(() => expect(code('CH-10401')).toBeNull());
  });

  it('CH-10004 a signed link that throws closes the blank tab too, says so, and leaves the file pressable', async () => {
    const user = userEvent.setup();
    const win = fileTab();
    vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window);
    show(PREVIEW_HUB_PLAYER, writes({ openDocument: vi.fn(() => Promise.reject(new Error('signed link failed'))) }), 'docs');
    await user.click(screen.getByRole('button', { name: 'Open Travel waiver, PDF · Oct 10' }));
    await expectCode('CH-10004', /Couldn’t open Travel waiver/);
    expect(win.close).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Open Travel waiver, PDF · Oct 10' }).hasAttribute('disabled')).toBe(false);
  });

  it('101301 an accept whose write throws (not only one that is refused) puts Accept back, says so, and is reported', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_PLAYER, writes({ reply: vi.fn(() => Promise.reject(new Error('socket closed'))) }));
    await user.click(acceptDinner());
    await expectCode('CH-10001', /Couldn’t accept Team dinner/);
    await waitFor(() => expect(accept('Team dinner')).not.toBeNull());
    expect(track.chReport).toHaveBeenCalledWith(expect.objectContaining({ message: 'socket closed' }), { surface: 'hub', action: 'hub.reply' });
  });

  it('101301 once the server has taken an accept it reads Accepted, with nothing to press again', async () => {
    const user = userEvent.setup();
    const reply = vi.fn().mockResolvedValue({ success: true });
    show(PREVIEW_HUB_PLAYER, writes({ reply }));
    await user.click(acceptDinner());
    await waitFor(() => expect(queueRow('Team dinner').textContent).toContain('Accepted'));
    expect(accept('Team dinner')).toBeNull();
    expect(reply).toHaveBeenCalledTimes(1);
  });
});

describe('Team Hub · what is sent to a player', () => {
  const team = { data: { name: 'Varsity', season: 'Fall 2026' } };
  const H = 3600 * 1000;
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const base = () => {
    actions.docs.mockResolvedValue({ data: [], error: null });
    actions.notifs.mockResolvedValue({ success: true, data: { items: [] } });
  };

  it('HUB-C05 a post carries its removed files and its edit time for both roles, and neither read stops the posts while the columns are not in the database yet', async () => {
    base();
    const post = { id: 'a1', title: 'Pairings', body: 'x', created_by: null, published_at: at(-H), created_at: at(-H), requires_acknowledgement: false, document_count: 0 };
    actions.coachAnns.mockResolvedValue({ success: true, data: [post] });
    actions.summary.mockResolvedValue({ events: [], trips: [], tasks: [], announcements: [post], announcementsLoadError: false });
    const read = async (role: 'coach' | 'player') => (await loadTeamHub({ role, teamId: 't1', userId: 'u1', playerId: role === 'player' ? 'p1' : null })).announcements;
    const rest = { golf_teams: team, golf_team_members: { data: [] } };
    for (const role of ['coach', 'player'] as const) {
      tables.current = { ...rest, golf_announcements: { data: [{ id: 'a1', edited_at: new Date().toISOString(), removed_attachments: 1 }] } };
      expect((await read(role)).rows[0]).toMatchObject({ removedFiles: 1, edited: expect.stringMatching(/^Today /) });
      // Only the read that names the new columns fails; every other read of the table is as it was.
      tables.current = { ...rest, golf_announcements: (filters) => (filters.some(([k, a]) => k === 'select' && String(a[0]).includes('edited_at')) ? { data: null, error: { code: '42703', message: 'column does not exist' } } : { data: [] }) };
      const before = await read(role);
      expect(before.error).toBe(false);
      expect(before.rows[0]).toMatchObject({ title: 'Pairings', removedFiles: 0, edited: null });
    }
  });

  it('100802 a player’s data carries none of their teammates’ read receipts, replies, completions or names, and the same post reads out in full for the coach', async () => {
    base();
    const soon = at(48 * H);
    const post = {
      id: 'a1',
      title: 'Pairings',
      body: 'Thursday',
      created_by: 'c1',
      published_at: at(-H),
      created_at: at(-H),
      requires_acknowledgement: true,
      has_player_acknowledged: false,
      acknowledged_count: 5,
      recipient_count: 6,
      total_recipients: 6,
      document_count: 0,
      acknowledged_players: [{ player_id: 'p2', first_name: 'Ava', last_name: 'Lindqvist', avatar_url: null }],
    };
    tables.current = {
      golf_teams: team,
      golf_team_members: { data: [{ player: { id: 'p2', first_name: 'Ava', last_name: 'Lindqvist' } }] },
      golf_coaches: { data: [{ id: 'c1', user_id: 'login-1', full_name: 'Maya Reyes', title: 'Head coach' }] },
      golf_events: { data: [{ id: 'e1', status: null, cancelled_at: null, all_day: false, start_time: soon, rsvp_deadline: null, requires_rsvp: true }] },
      golf_event_attendance: { data: [{ event_id: 'e2', player_id: 'p1', status: 'accepted' }] },
      golf_travel_itineraries: { data: [{ id: 'tr1', event_id: 'e2' }] },
    };
    actions.summary.mockResolvedValue({
      events: [{ id: 'e1', event_id: 'e1', title: 'Team dinner', event_type: 'meeting', start_time: soon, end_time: null, location: 'Carolina Inn', is_mandatory: false, rsvp_status: 'pending', going_count: 4, maybe_count: 1 }],
      trips: [{ id: 'tr1', event_name: 'Seahawk', destination: 'Wilmington', departure_date: soon.slice(0, 10), return_date: soon.slice(0, 10), transportation_type: 'bus' }],
      tasks: [{ id: 'k1', title: 'Waiver', description: null, due_date: null, category: null, status: 'pending' }],
      announcements: [post],
      announcementsLoadError: false,
    });
    const player = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect(player.announcements.rows[0]).toMatchObject({ needAck: true, acked: false, ackCount: 0, recipients: 0, by: 'Maya Reyes', byRole: 'Head coach' });
    expect(player.rsvps.rows[0]).toMatchObject({ eventId: 'e1', mine: 'pending', counts: null });
    // F-53: the summary has no all_day; the event read supplies it, so an all-day event never reads "12:00 AM".
    expect(player.rsvps.rows[0]?.meta).not.toMatch(/All day/);
    tables.current = { ...tables.current, golf_events: { data: [{ id: 'e1', status: null, cancelled_at: null, all_day: true, start_time: soon, rsvp_deadline: null, requires_rsvp: true }] } };
    const allDay = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect(allDay.rsvps.rows[0]?.meta).toBe('All day · Carolina Inn');
    expect(player.trips.rows[0]).toMatchObject({ mine: true, travelers: null, travelerCount: null });
    expect(player.tasks.rows[0]).toMatchObject({ done: null });
    expect(player.players).toEqual([]);
    expect(JSON.stringify(player)).not.toMatch(/Ava|Lindqvist|p2/);

    actions.coachAnns.mockResolvedValue({ success: true, data: [post] });
    const coach = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'c1', playerId: null });
    expect(coach.announcements.rows[0]).toMatchObject({ ackCount: 5, recipients: 6 });
  });

  it('the coach learns who hasn’t acknowledged, by name, for a targeted post and an all-team one; a failed read leaves the count alone; a player gets no names', async () => {
    base();
    const post = (id: string) => ({ id, title: id, body: '', created_by: null, published_at: at(-H), created_at: at(-H), requires_acknowledgement: true, acknowledged_count: 1, total_recipients: 3, document_count: 0 });
    const roster = [
      { player: { id: 'p1', first_name: 'Theo', last_name: 'Marchetti' } },
      { player: { id: 'p2', first_name: 'Ava', last_name: 'Lindqvist' } },
      { player: { id: 'p3', first_name: 'Eli', last_name: 'Brandt' } },
    ];
    const answers = (over: Partial<import('./supabase-fake').ChFakeTables> = {}) => {
      tables.current = {
        golf_teams: team,
        golf_team_members: { data: roster },
        // 'targeted' went to p1 and p2 (and a player since gone, p9); 'all' has no recipient rows, so it went to the roster.
        golf_announcement_recipients: { data: [{ announcement_id: 'targeted', player_id: 'p1' }, { announcement_id: 'targeted', player_id: 'p2' }, { announcement_id: 'targeted', player_id: 'p9' }] },
        golf_announcement_acknowledgements: { data: [{ announcement_id: 'targeted', player_id: 'p1' }, { announcement_id: 'all', player_id: 'p2' }] },
        ...over,
      };
    };
    actions.coachAnns.mockResolvedValue({ success: true, data: [post('targeted'), post('all'), { ...post('plain'), requires_acknowledgement: false }] });
    answers();
    const coach = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'c1', playerId: null });
    const byId = new Map(coach.announcements.rows.map((a) => [a.id, a]));
    expect(byId.get('targeted')?.notAcked).toEqual(['Ava Lindqvist']);
    expect(byId.get('all')?.notAcked).toEqual(['Eli Brandt', 'Theo Marchetti']);
    expect(byId.get('plain')?.notAcked).toBeUndefined();
    for (const table of ['golf_announcement_recipients', 'golf_announcement_acknowledgements']) {
      logServer.mockClear();
      answers({ [table]: { data: null, error: { message: 'permission denied' } } });
      const failed = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'c1', playerId: null });
      expect(failed.announcements.rows.find((a) => a.id === 'all')).toMatchObject({ ackCount: 1, recipients: 3, notAcked: null });
      expect(logServer).toHaveBeenCalledWith('hub', 'announcementAcks', expect.anything());
    }
    answers({ golf_team_members: { data: null, error: { message: 'down' } } });
    const noRoster = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'c1', playerId: null });
    expect(noRoster.announcements.rows.find((a) => a.id === 'all')?.notAcked).toBeNull();
    answers();
    actions.summary.mockResolvedValue({ events: [], trips: [], tasks: [], announcements: [post('all')], announcementsLoadError: false });
    const player = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect(player.announcements.rows[0]?.notAcked).toBeUndefined();
    expect(JSON.stringify(player)).not.toMatch(/Brandt|Lindqvist/);
  });

  it('100803 a player is offered a reply only on an event they are invited to that still takes one: not one that started, was cancelled, is past its deadline, or began an all-day more than a day ago', async () => {
    base();
    const rows = [
      { id: 'open', status: 'scheduled', cancelled_at: null, all_day: false, start_time: at(2 * H), rsvp_deadline: null, requires_rsvp: true },
      { id: 'not-invited', status: 'scheduled', cancelled_at: null, all_day: false, start_time: at(2 * H), rsvp_deadline: null, requires_rsvp: true },
      { id: 'started', status: 'scheduled', cancelled_at: null, all_day: false, start_time: at(-H), rsvp_deadline: null, requires_rsvp: true },
      { id: 'cancelled-status', status: 'cancelled', cancelled_at: null, all_day: false, start_time: at(2 * H), rsvp_deadline: null, requires_rsvp: true },
      { id: 'cancelled-at', status: null, cancelled_at: at(-H), all_day: false, start_time: at(2 * H), rsvp_deadline: null, requires_rsvp: true },
      { id: 'late', status: 'scheduled', cancelled_at: null, all_day: false, start_time: at(2 * H), rsvp_deadline: at(-1000), requires_rsvp: true },
      { id: 'all-day-today', status: 'scheduled', cancelled_at: null, all_day: true, start_time: at(-3 * H), rsvp_deadline: null, requires_rsvp: true },
      { id: 'all-day-old', status: 'scheduled', cancelled_at: null, all_day: true, start_time: at(-30 * H), rsvp_deadline: null, requires_rsvp: true },
      // Owner, 2026-10-08: an event the coach didn't ask replies for takes none, off or (older rows) null.
      { id: 'no-rsvp', status: 'scheduled', cancelled_at: null, all_day: false, start_time: at(2 * H), rsvp_deadline: null, requires_rsvp: false },
      { id: 'null-rsvp', status: 'scheduled', cancelled_at: null, all_day: false, start_time: at(2 * H), rsvp_deadline: null, requires_rsvp: null },
    ];
    let ruleReads = 0;
    tables.current = {
      golf_teams: team,
      golf_team_members: { data: [] },
      golf_events: () => {
        ruleReads += 1;
        return { data: rows };
      },
    };
    actions.summary.mockResolvedValue({
      // The aggregate gives no reply status (null) for an event the player has no place on the invite list of.
      events: rows.map((r) => ({ id: r.id, event_id: r.id, title: r.id, event_type: 'meeting', start_time: r.start_time, end_time: null, location: null, is_mandatory: false, rsvp_status: r.id === 'not-invited' ? null : 'pending', going_count: 0, maybe_count: 0 })),
      trips: [],
      tasks: [],
      announcements: [],
      announcementsLoadError: false,
    });
    const data = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect(data.rsvps.rows.map((r) => r.eventId)).toEqual(['open', 'all-day-today']);
    expect(data.rsvps.error).toBe(false);
    // The rules of every event they are invited to are read together, once.
    expect(ruleReads).toBe(1);

    // A rules read that fails no longer keeps the rows (owner, 2026-10-08): whether an event asks for replies at all is
    // unknown then, so no reply is offered and the section says it didn't load, never "all caught up".
    tables.current = { ...tables.current, golf_events: { error: { message: 'boom' } } };
    const failed = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect(failed.rsvps.rows).toEqual([]);
    expect(failed.rsvps.error).toBe(true);
    expect(logServer).toHaveBeenCalledWith('hub', 'eventReplyRules', expect.anything());
  });

  it('100803 the reply rules are the server’s: an event exactly at its start, or a deadline that has just passed, is closed', () => {
    const now = Date.parse('2026-10-14T18:00:00Z');
    const open = { status: null, cancelled_at: null, all_day: false, start_time: '2026-10-14T18:00:01Z', rsvp_deadline: null, requires_rsvp: true };
    expect(replyIsClosed(open, now)).toBe(false);
    // An event that doesn't ask for replies takes none: off, null, or not read at all (owner, 2026-10-08).
    expect(replyIsClosed({ ...open, requires_rsvp: false }, now)).toBe(true);
    expect(replyIsClosed({ ...open, requires_rsvp: null }, now)).toBe(true);
    expect(replyIsClosed({ ...open, requires_rsvp: undefined }, now)).toBe(true);
    expect(replyIsClosed({ ...open, start_time: '2026-10-14T18:00:00Z' }, now)).toBe(true);
    expect(replyIsClosed({ ...open, rsvp_deadline: '2026-10-14T17:59:59Z' }, now)).toBe(true);
    expect(replyIsClosed({ ...open, rsvp_deadline: '2026-10-14T18:00:00Z' }, now)).toBe(false);
    expect(replyIsClosed({ ...open, all_day: true, start_time: '2026-10-13T18:00:01Z' }, now)).toBe(false);
    expect(replyIsClosed({ ...open, all_day: true, start_time: '2026-10-13T18:00:00Z' }, now)).toBe(true);
  });
});

describe('Team Hub · roles, states and layout', () => {
  it('100801 a coach never sees a player’s controls: no Accept, no Got it, no task boxes', async () => {
    show(PREVIEW_HUB_COACH);
    expect(screen.queryByRole('button', { name: /^Accept / })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
    await tab('Tasks');
    expect(screen.getByText('3 of 5')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sign travel waiver' })).toBeNull();
    expect(screen.queryByRole('button', { pressed: false })).toBeNull();
  });

  it('CH-10202 CH-10306 CH-10305 100410 the page is empty only when every read answered and was empty: a failed Updates read still says so, and an update to read is shown', () => {
    show({ ...PREVIEW_HUB_PLAYER_EMPTY, updates: { rows: [], error: true } });
    expect(code('CH-10202')).not.toBeNull();
    expect(code('CH-10306')).toBeNull();
    cleanup();
    show({ ...PREVIEW_HUB_COACH_EMPTY, updates: { rows: [], error: true } });
    expect(code('CH-10202')).not.toBeNull();
    expect(code('CH-10305')).toBeNull();
    cleanup();
    show({ ...PREVIEW_HUB_PLAYER_EMPTY, updates: PREVIEW_HUB_PLAYER.updates });
    expect(code('CH-10306')).toBeNull();
    expect(screen.getByText('Coach Reyes posted')).toBeTruthy();
    cleanup();
    // With every read empty and answered, it is still the empty page.
    show(PREVIEW_HUB_PLAYER_EMPTY);
    expect(code('CH-10306')).not.toBeNull();
  });

  it('101402 CH-10201 CH-10202 Try again on a failed read has the server read the page again', async () => {
    const user = userEvent.setup();
    // One section failed: its own notice carries Try again.
    show({ ...PREVIEW_HUB_COACH, week: { days: [], error: true } });
    expect(router.refresh).not.toHaveBeenCalled();
    expect(code('CH-1209')).toBeNull();
    await user.click(within(code('CH-10201') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await refreshed();
    router.refresh.mockClear();
    cleanup();
    show({ ...PREVIEW_HUB_COACH, updates: { rows: [], error: true } });
    await user.click(within(code('CH-10202') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await refreshed();
  });

  it('CH-1209 101402 several sections failed: the page says so once with one Try again, and each section keeps only its title', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH_FAILED);
    const page = code('CH-1209') as HTMLElement;
    expect(page.textContent).toMatch(/The next 7 days, announcements, travel, updates, tasks, documents and the team list didn’t load/);
    expect(within(page).getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    for (const c of ['CH-10201', 'CH-10202', 'CH-10206', 'CH-10207']) {
      expect(code(c)).not.toBeNull();
      expect(within(code(c) as HTMLElement).queryByRole('button', { name: 'Try again' })).toBeNull();
    }
    expect(router.refresh).not.toHaveBeenCalled();
    await user.click(within(page).getByRole('button', { name: 'Try again' }));
    await refreshed();
  });

  it('101201 Cancel keeps a half-written announcement: opening the sheet again finds it as it was', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    await user.click(screen.getByRole('button', { name: 'New announcement' }));
    const dialog = await screen.findByRole('dialog', { name: 'New announcement' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.type(within(dialog).getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(dialogOpen()).toBe(false));
    expect(await reopen(user, 'New announcement', 'New announcement', 'Headline')).toBe('Bus leaves at 6');
  });

  it('CH-10405 the route shows the Team Hub skeleton', () => {
    render(
      <ClubhouseMarker>
        <Loading />
      </ClubhouseMarker>,
    );
    expect(code('CH-10405')!.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByLabelText('Loading Team Hub')).toBeTruthy();
    cleanup();
    render(<HubSkeleton />);
    expect(code('CH-10405')).not.toBeNull();
  });

  it('102001 the tabs are one stop: arrows, Home and End move and select, Tab goes on to the panel; Enter and Space press the reply buttons', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_PLAYER);
    const tabs = screen.getAllByRole('tab');
    const selected = () => screen.getByRole('tab', { selected: true });
    expect(tabs.map((t) => t.tabIndex)).toEqual(tabs.map((_, i) => (i === 0 ? 0 : -1)));
    tabs[0]!.focus();
    await user.keyboard('{ArrowRight}');
    expect(selected()).toBe(screen.getByRole('tab', { name: tabName('Announcements') }));
    expect(document.activeElement).toBe(selected());
    expect(hapticSpy).toHaveBeenCalledWith('select');
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(tabs[tabs.length - 1]);
    await user.keyboard('{ArrowRight}');
    expect(selected()).toBe(tabs[0]);
    await user.keyboard('{ArrowLeft}');
    expect(selected()).toBe(tabs[tabs.length - 1]);
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(tabs[0]);
    await user.keyboard('{Tab}');
    expect(document.activeElement?.getAttribute('role')).not.toBe('tab');
    acceptDinner().focus();
    await user.keyboard(' ');
    expect(w.reply).toHaveBeenCalledWith('r2', 'accepted');
  });

  it('102001 Esc closes a sheet and focus goes back to the button that opened it', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    const opener = screen.getByRole('button', { name: 'New announcement' });
    await user.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'New announcement' });
    // What Esc does to a modal <dialog>: it asks to cancel.
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(dialogOpen()).toBe(false));
    expect(document.activeElement).toBe(opener);
  });

  it('102301 a tab change and a write leave breadcrumbs, and a refused write is reported under the page’s surface with its action', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_PLAYER, writes({ reply: refuse() }));
    await tab('Travel');
    expect(track.chTrail).toHaveBeenCalledWith('hub tab travel');
    await tab('Home');
    await user.click(acceptDinner());
    await expectCode('CH-10001');
    expect(track.chTrail).toHaveBeenCalledWith('action hub.reply');
    expect(track.chReport).toHaveBeenCalledWith(expect.objectContaining({ message: 'refused' }), { surface: 'hub', action: 'hub.reply', severity: 'low' });
  });
});

describe('Team Hub · premium pass (P010)', () => {
  it('D2 the tab is kept in the URL; Home drops it', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/golf/dashboard/team-hub');
    show(PREVIEW_HUB_COACH);
    await user.click(screen.getByRole('tab', { name: tabName('Travel') }));
    await waitFor(() => expect(window.location.search).toBe('?tab=travel'));
    await user.click(screen.getByRole('tab', { name: tabName('Home') }));
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('D6 the head’s one primary follows the tab, and a tab whose read failed offers none', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    expect(screen.getByRole('button', { name: 'New announcement' })).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: tabName('Travel') }));
    expect(screen.getAllByRole('button', { name: 'Plan a trip' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'New announcement' })).toBeNull();
    await user.click(screen.getByRole('tab', { name: tabName('Tasks') }));
    expect(screen.getByRole('button', { name: 'Assign a task' })).toBeTruthy();
    cleanup();
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [], error: true } }, writes(), 'travel');
    expect(screen.queryByRole('button', { name: 'Plan a trip' })).toBeNull();
  });

  it('D7 Accept is one key, a single Tab stop with its event in its name (the RSVP radio group is gone)', () => {
    show(PREVIEW_HUB_PLAYER);
    expect(screen.queryByRole('radiogroup', { name: /Your reply for/ })).toBeNull();
    const key = acceptDinner();
    expect(key.tagName).toBe('BUTTON');
    expect(key.tabIndex).toBe(0);
  });

  it('A1 A3 the next trip is the forest card; announcements read as an edited page with the coach’s read margin', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH, writes(), 'travel');
    // One forest card, the trip Travel opens on (the next, or the one opened last this visit, SPEC 5); the other trip
    // is a plain row under Later trips.
    const focal = document.querySelectorAll('.ch-hn-focal');
    expect(focal).toHaveLength(1);
    const shown = focal[0]!.querySelector('[id^="ch-hn-trip-"]')!.textContent!;
    expect(['Carolina Fall Invitational', 'Seahawk Intercollegiate']).toContain(shown);
    const other = shown === 'Carolina Fall Invitational' ? 'Seahawk Intercollegiate' : 'Carolina Fall Invitational';
    expect(within(screen.getByRole('region', { name: 'Later trips' })).getByText(other)).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Later trips' })).queryByText(shown)).toBeNull();
    await user.click(screen.getByRole('tab', { name: tabName('Announcements') }));
    // The lead post, then the earlier posts as a list; the coach's read margin beside the lead.
    const lead = document.querySelector('.ch-hn-post')!;
    expect(lead.classList.contains('has-margin')).toBe(true);
    expect(document.querySelectorAll('.ch-hn-op')).toHaveLength(2);
    expect(lead.compareDocumentPosition(document.querySelector('.ch-hn-op')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Who has acknowledged it' }).textContent).toMatch(/of/);
  });
});

describe('Team Hub · phone', () => {
  const real = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = real;
  });

  it('101901 at 820px and below Team Hub is the phone build: the phone frame class, and the page title drawn as the one large title (owner decision 4)', () => {
    show(PREVIEW_HUB_PLAYER);
    expect(screen.getByRole('main').classList.contains('is-phone')).toBe(true);
    const title = screen.getByRole('heading', { level: 1, name: 'Team Hub' });
    expect(title.classList.contains('ch-sr-only')).toBe(false);
    expect(title.classList.contains('ch-large-title')).toBe(true);
    expect(title.hasAttribute('data-ch-large-title')).toBe(true);
    cleanup();
    show(PREVIEW_HUB_COACH);
    expect(screen.getByRole('main').classList.contains('is-phone')).toBe(true);
    // The tabs, their panel and the coach's one primary action are all there: the primary is the top bar's plus
    // (B10.1), and the head no longer repeats it.
    expect(screen.getAllByRole('tab')).toHaveLength(5);
    const top = screen.getByTestId('phone-top');
    expect(within(top).getByRole('button', { name: 'New announcement' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'New announcement' })).toHaveLength(1);
  });

  it('101901 B10.1: the top bar plus follows the tab, as the desktop head does, and opens what it names', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    const top = screen.getByTestId('phone-top');
    await user.click(screen.getByRole('tab', { name: /^Travel/ }));
    expect(within(top).getByRole('button', { name: 'Plan a trip' })).toBeTruthy();
    // Visual pass 2026-10-28: Documents keeps the bar's plus too; it opens the drop zone's file chooser.
    await user.click(screen.getByRole('tab', { name: /^Docs/ }));
    expect(within(top).getByRole('button', { name: 'Upload a document' })).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: /^Tasks/ }));
    await user.click(within(top).getByRole('button', { name: 'Assign a task' }));
    expect(await screen.findByRole('dialog', { name: 'Assign a task' })).toBeTruthy();
    cleanup();
    // A player has no create action: the bar keeps its title alone.
    show(PREVIEW_HUB_PLAYER);
    expect(within(screen.getByTestId('phone-top')).queryAllByRole('button').filter((b) => b.getAttribute('aria-label'))).toHaveLength(0);
  });

  it('101901 on a phone the widgets stack, and Waiting on is a list whose rows open', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    const owe = screen.getByRole('region', { name: 'Waiting on' });
    expect(within(owe).queryByRole('table')).toBeNull();
    const jonah = within(owe).getByRole('button', { name: /^Jonah Okafor/ });
    expect(jonah.textContent).toMatch(/2 to accept · 1 post · 3 tasks · 1 late/);
    await user.click(jonah);
    expect(within(owe).getByText('To accept: Recovery nine')).toBeTruthy();
    // The cards stack in Home's order: the focal card, Waiting on, the next 7 days, the latest post (SPEC 3).
    const panel = screen.getByRole('tabpanel');
    expect(panel.querySelector('.ch-hn-cols')).toBeNull();
    expect([...panel.querySelectorAll('.ch-hn-stack > *')].map((c) => c.querySelector('h2, .ch-hn-kick')?.textContent)).toEqual(['Next trip', 'Waiting on', 'Next 7 days', 'Latest post']);
  });

  it('F-53 an event no one is invited to draws no empty reply bar', () => {
    show({ ...PREVIEW_HUB_COACH, rsvps: { ...PREVIEW_HUB_COACH.rsvps, rows: PREVIEW_HUB_COACH.rsvps.rows.map((r) => ({ ...r, counts: { going: 0, maybe: 0, no: 0, none: 0 } })) } });
    expect(screen.getByRole('region', { name: 'Next 7 days' }).querySelectorAll('.ch-hn-meter')).toHaveLength(0);
  });
});

const tree = (data: ChTeamHub, w: ChHubWrites, tab?: ChHubTab) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        <TeamHub data={data} writes={w} initialTab={tab} viewerName="Maya Reyes" />
      </div>
    </ToastProvider>
  </LazyMotion>
);
const openCompose = async (user: User) => {
  await user.click(screen.getByRole('button', { name: 'New announcement' }));
  return within(await screen.findByRole('dialog', { name: 'New announcement' }));
};
const attached = (d: Pick<typeof screen, 'queryAllByRole'>) => d.queryAllByRole('button', { name: /^Remove / }).map((b) => b.getAttribute('aria-label'));
const withDocuments = (documents: ChTeamHub['documents']): ChTeamHub => ({ ...PREVIEW_HUB_COACH, documents });

describe('Team Hub · Attach from Documents in New announcement', () => {
  it('CH-10005 101201 a post carries the files chosen from Documents, in the order chosen, as chips that come off; a refused post keeps them, Retry sends the same ones, and a landed post starts clear', async () => {
    const user = userEvent.setup();
    const post = vi.fn().mockResolvedValueOnce({ success: false, error: 'nope' }).mockResolvedValue({ success: true, data: { announcementId: 'n' } });
    show(PREVIEW_HUB_COACH, writes({ postAnnouncement: post }), 'ann');
    const dialog = await openCompose(user);
    expect(attached(dialog)).toEqual([]);
    const attach = dialog.getByRole('button', { name: 'Attach from Documents' });
    expect(attach.getAttribute('aria-expanded')).toBe('false');
    await user.click(attach);
    expect(attach.getAttribute('aria-expanded')).toBe('true');
    // The team's files, by folder, as they are in Documents.
    expect(dialog.getByRole('group', { name: 'Carolina Fall Invitational' })).toBeTruthy();
    expect(dialog.getByRole('group', { name: 'Compliance' })).toBeTruthy();
    hapticSpy.mockClear();
    await user.click(dialog.getByRole('button', { name: 'Travel waiver, PDF' }));
    await user.click(dialog.getByRole('button', { name: 'Pairings and tee times, PDF' }));
    await user.click(dialog.getByRole('button', { name: 'Hotel confirmation, PDF' }));
    expect(hapticSpy).toHaveBeenCalledWith('select');
    expect(dialog.getByRole('button', { name: 'Travel waiver, PDF' }).getAttribute('aria-pressed')).toBe('true');
    expect(attached(dialog)).toEqual(['Remove Travel waiver', 'Remove Pairings and tee times', 'Remove Hotel confirmation']);
    await user.click(dialog.getByRole('button', { name: 'Remove Pairings and tee times' }));
    expect(attached(dialog)).toEqual(['Remove Travel waiver', 'Remove Hotel confirmation']);
    expect(dialog.getByRole('button', { name: 'Pairings and tee times, PDF' }).getAttribute('aria-pressed')).toBe('false');

    await user.type(dialog.getByRole('textbox', { name: 'Headline' }), 'Waiver and hotel');

    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(dialog.getByRole('button', { name: 'Post' }));
    await expectCode('CH-10005');
    expect(post).toHaveBeenCalledWith({ title: 'Waiver and hotel', body: 'Details in the app.', requiresAck: true, playerIds: null, documentIds: ['d3', 'd2'] });
    // Refused: the sheet and its files are still there.
    expect(dialogOpen()).toBe(true);
    expect(attached(dialog)).toEqual(['Remove Travel waiver', 'Remove Hotel confirmation']);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(post.mock.calls[1]).toEqual(post.mock.calls[0]);
    await waitFor(() => expect(dialogOpen()).toBe(false));
    // The next post starts with nothing attached.
    expect(attached(await openCompose(user))).toEqual([]);
  });

  it('CH-10311 a team with no documents yet: the sheet says where they are added, offers nothing to attach, and the post still goes with none', async () => {
    const user = userEvent.setup();
    const post = vi.fn(ok);
    show(withDocuments({ folders: [], error: false }), writes({ postAnnouncement: post }), 'ann');
    const dialog = await openCompose(user);
    await expectCode('CH-10311', /No documents yet\. Add files in the Documents tab/);
    expect(code('CH-10209')).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Attach from Documents' })).toBeNull();
    await user.type(dialog.getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(dialog.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ title: 'Bus leaves at 6', body: 'Details in the app.', requiresAck: true, playerIds: null, documentIds: [] }));
  });

  it('CH-10209 documents that did not load: the sheet says so and is not passed off as empty; Try again reads the page again, and the files that arrive can be attached with the words kept', async () => {
    const user = userEvent.setup();
    const post = vi.fn(ok);
    const w = writes({ postAnnouncement: post });
    const { rerender } = render(tree(withDocuments({ folders: [], error: true }), w, 'ann'));
    const dialog = await openCompose(user);
    await expectCode('CH-10209', /Documents didn’t load/);
    expect(code('CH-10311')).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Attach from Documents' })).toBeNull();
    await user.type(dialog.getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(within(code('CH-10209') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    // The read that follows gives the files.
    rerender(tree(PREVIEW_HUB_COACH, w, 'ann'));
    expect(code('CH-10209')).toBeNull();
    expect((dialog.getByRole('textbox', { name: 'Headline' }) as HTMLInputElement).value).toBe('Bus leaves at 6');
    await user.click(dialog.getByRole('button', { name: 'Attach from Documents' }));
    await user.click(dialog.getByRole('button', { name: 'Team handbook, PDF' }));
    await user.click(dialog.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ title: 'Bus leaves at 6', body: 'Details in the app.', requiresAck: true, playerIds: null, documentIds: ['d5'] }));
  });

  it('a failed read with the post still possible: the failure does not stop a post with no files', async () => {
    const user = userEvent.setup();
    const post = vi.fn(ok);
    show(withDocuments({ folders: [], error: true }), writes({ postAnnouncement: post }), 'ann');
    const dialog = await openCompose(user);
    await user.type(dialog.getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(dialog.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ title: 'Bus leaves at 6', body: 'Details in the app.', requiresAck: true, playerIds: null, documentIds: [] }));
  });

  it('a file deleted from Documents while the post is being written comes off its chips and is not sent', async () => {
    const user = userEvent.setup();
    const post = vi.fn(ok);
    const w = writes({ postAnnouncement: post });
    const { rerender } = render(tree(PREVIEW_HUB_COACH, w, 'ann'));
    const dialog = await openCompose(user);
    await user.click(dialog.getByRole('button', { name: 'Attach from Documents' }));
    await user.click(dialog.getByRole('button', { name: 'Travel waiver, PDF' }));
    await user.click(dialog.getByRole('button', { name: 'Hotel confirmation, PDF' }));
    const without = { ...PREVIEW_HUB_COACH.documents, folders: PREVIEW_HUB_COACH.documents.folders.map((f) => ({ ...f, files: f.files.filter((d) => d.id !== 'd3') })) };
    rerender(tree(withDocuments(without), w, 'ann'));
    expect(attached(dialog)).toEqual(['Remove Hotel confirmation']);
    await user.type(dialog.getByRole('textbox', { name: 'Headline' }), 'Hotel is booked');
    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(dialog.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ title: 'Hotel is booked', body: 'Details in the app.', requiresAck: true, playerIds: null, documentIds: ['d2'] }));
  });
});

describe('Team Hub · Edit an announcement', () => {
  it('CH-8509 I-79 closing an edit with changes asks first: Keep editing brings the words back, Discard lets them go, and an untouched edit just closes', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_COACH, writes(), 'ann');
    const openIt = async () => {
      await openRowMenu(user, /More for Pairings and tee times for Thursday/, 'Edit');
      return within(await screen.findByRole('dialog', { name: 'Edit announcement' }));
    };
    const ask = () => screen.findByRole('dialog', { name: 'Discard your changes?' });
    let form = await openIt();
    await user.click(form.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(dialogOpen()).toBe(false));

    form = await openIt();
    await user.type(form.getByRole('textbox', { name: 'Headline' }), ' at 8:50');
    for (const way of ['Close', 'Cancel']) {
      await user.click(within(screen.getByRole('dialog', { name: 'Edit announcement' })).getByRole('button', { name: way }));
      await user.click(within(await ask()).getByRole('button', { name: 'Keep editing' }));
      form = within(await screen.findByRole('dialog', { name: 'Edit announcement' }));
      expect((form.getByRole('textbox', { name: 'Headline' }) as HTMLInputElement).value).toBe('Pairings and tee times for Thursday at 8:50');
    }
    await user.click(form.getByRole('button', { name: 'Cancel' }));
    await user.click(within(await ask()).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(dialogOpen()).toBe(false));
    expect(w.editAnnouncement).not.toHaveBeenCalled();
    form = await openIt();
    expect((form.getByRole('textbox', { name: 'Headline' }) as HTMLInputElement).value).toBe('Pairings and tee times for Thursday');
  });

  it('101501 an edit starts from the post, offers only headline, message and acknowledgement, and sends the post’s id, the new words and its urgency as posted; the card shows it at once', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_HUB_COACH, writes(), 'ann');
    const margin = () => screen.getByRole('complementary', { name: 'Who has acknowledged it' });
    expect(within(margin()).getByText('Acknowledged')).toBeTruthy();
    expect(within(margin()).getByRole('img', { name: '5 of 6' })).toBeTruthy();
    await openRowMenu(user, /More for Pairings and tee times for Thursday/, 'Edit');
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit announcement' }));
    const headline = () => dialog.getByRole('textbox', { name: 'Headline' }) as HTMLInputElement;
    const message = () => dialog.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
    expect(headline().value).toBe('Pairings and tee times for Thursday');
    expect(message().value).toMatch(/^First group off at 8:42\./);
    expect((dialog.getByRole('switch', { name: 'Ask players to acknowledge' }) as HTMLInputElement).checked).toBe(true);
    // Who it went to and what is attached stay as posted: nothing to change, so nothing offered.
    expect(dialog.queryByRole('radiogroup', { name: 'Send to' })).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Attach from Documents' })).toBeNull();
    // A headline under three characters is stopped, as in a new post.
    await user.clear(headline());
    await user.type(headline(), 'Hi');
    await user.click(dialog.getByRole('button', { name: 'Save changes' }));
    await expectCode('CH-10101', /at least three characters/);
    expect(w.editAnnouncement).not.toHaveBeenCalled();
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');

    await user.clear(headline());
    await user.type(headline(), 'Tee times moved to 8:50');
    await user.clear(message());
    await user.type(message(), 'Warm-up at 7:40.');
    await user.click(dialog.getByRole('switch', { name: 'Ask players to acknowledge' }));
    await user.click(dialog.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.editAnnouncement).toHaveBeenCalledTimes(1));
    expect(w.editAnnouncement).toHaveBeenCalledWith('a1', { title: 'Tee times moved to 8:50', body: 'Warm-up at 7:40.', urgency: 'high', requiresAck: false });
    await screen.findByText('Saved “Tee times moved to 8:50”');
    await waitFor(() => expect(dialogOpen()).toBe(false));
    // The card says what was saved: the headline, the message, and only how many it went to (nothing records reading, HUB-C08).
    expect(screen.getByRole('heading', { level: 3, name: 'Tee times moved to 8:50' })).toBeTruthy();
    expect(screen.getByText('Warm-up at 7:40.')).toBeTruthy();
    const sent = screen.getByRole('complementary', { name: 'Who it went to' });
    expect(within(sent).getByText('6 players')).toBeTruthy();
    expect(within(sent).queryByRole('img')).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'Who has acknowledged it' })).toBeNull();
    expect(router.refresh).toHaveBeenCalled();
  });

  it('the sheet starts from the post once per opening: a page read that lands while it is open or a refused save leaves what was typed, reopening starts from the post again, and a draft of a new post survives an edit', async () => {
    const user = userEvent.setup();
    const w = writes({ editAnnouncement: refuse() });
    const { rerender } = render(tree(PREVIEW_HUB_COACH, w, 'ann'));
    let dialog = await openCompose(user);
    await user.type(dialog.getByRole('textbox', { name: 'Headline' }), 'Draft post');
    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(dialogOpen()).toBe(false));

    await openRowMenu(user, /More for Pairings and tee times for Thursday/, 'Edit');
    dialog = within(await screen.findByRole('dialog', { name: 'Edit announcement' }));
    const headline = () => dialog.getByRole('textbox', { name: 'Headline' }) as HTMLInputElement;
    await user.type(headline(), ' (moved)');
    // A read lands while it is open: the same rows, new objects.
    rerender(tree({ ...PREVIEW_HUB_COACH, announcements: { rows: PREVIEW_HUB_COACH.announcements.rows.map((a) => ({ ...a })), error: false } }, w, 'ann'));
    expect(headline().value).toBe('Pairings and tee times for Thursday (moved)');
    await user.click(dialog.getByRole('button', { name: 'Save changes' }));
    await expectCode('CH-10010');
    expect(headline().value).toBe('Pairings and tee times for Thursday (moved)');
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    // The edit is only let go once the coach says so (CH-8509).
    await user.click(within(await screen.findByRole('dialog', { name: 'Discard your changes?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(dialogOpen()).toBe(false));

    await openRowMenu(user, /More for Pairings and tee times for Thursday/, 'Edit');
    dialog = within(await screen.findByRole('dialog', { name: 'Edit announcement' }));
    expect(headline().value).toBe('Pairings and tee times for Thursday');
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(dialogOpen()).toBe(false));
    dialog = await openCompose(user);
    expect((dialog.getByRole('textbox', { name: 'Headline' }) as HTMLInputElement).value).toBe('Draft post');
  });

  it('HUB-C09 an edit to a post players sign off offers Ask again; Just fix it leaves the sign offs alone', async () => {
    const user = userEvent.setup();
    const w = writes();
    show(PREVIEW_HUB_COACH, w, 'ann');
    const title = PREVIEW_HUB_COACH.announcements.rows.find((a) => a.id === 'a1')!.title;
    await openRowMenu(user, new RegExp(`More for ${title}`), 'Edit');
    let dialog = within(await screen.findByRole('dialog', { name: 'Edit announcement' }));
    // Fixing a typo is the usual edit, so nothing is asked of players until the coach says so.
    expect(dialog.getByRole('radio', { name: 'Just fix it' }).getAttribute('aria-checked')).toBe('true');
    await user.click(dialog.getByRole('radio', { name: 'Ask again' }));
    expect(dialog.getByText('Clears the acknowledgements so far and tells everyone it went to.')).toBeTruthy();
    // Choosing Ask again is a change like any other, so closing asks before letting it go (CH-8509).
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Discard your changes?' })).getByRole('button', { name: 'Keep editing' }));
    dialog = within(await screen.findByRole('dialog', { name: 'Edit announcement' }));
    expect(dialog.getByRole('radio', { name: 'Ask again' }).getAttribute('aria-checked')).toBe('true');
    // With no sign off asked for there is nothing to ask again.
    await user.click(dialog.getByRole('switch', { name: 'Ask players to acknowledge' }));
    expect(dialog.queryByRole('radio', { name: 'Ask again' })).toBeNull();
    await user.click(dialog.getByRole('switch', { name: 'Ask players to acknowledge' }));
    await user.click(dialog.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.editAnnouncement).toHaveBeenCalledTimes(1));
    expect(w.editAnnouncement).toHaveBeenCalledWith('a1', expect.objectContaining({ requiresAck: true, askAgain: true }));
    await screen.findByText(/^Saved “.*” and asked again$/);
  });

  it('CH-10406 an edit being saved says Saving on its button, which cannot be pressed twice', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean }) => void = () => {};
    const save = vi.fn(() => new Promise<{ success: boolean }>((r) => (release = r)));
    show(PREVIEW_HUB_COACH, writes({ editAnnouncement: save }), 'ann');
    await openRowMenu(user, new RegExp(`More for ${SHORT_GAME}`), 'Edit');
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit announcement' }));
    // A post that asks for no acknowledgement opens with the switch off, and is saved as it was.
    expect((dialog.getByRole('switch', { name: 'Ask players to acknowledge' }) as HTMLInputElement).checked).toBe(false);
    await user.click(dialog.getByRole('button', { name: 'Save changes' }));
    await expectCode('CH-10406', /Saving…/);
    // A busy key stays focusable: aria-disabled, not the disabled attribute (component behaviour audit 2026-12-03, B1).
    expect((code('CH-10406')!.closest('button') as HTMLButtonElement).getAttribute('aria-disabled')).toBe('true');
    expect(code('CH-10402')).toBeNull();
    release({ success: true });
    await waitFor(() => expect(dialogOpen()).toBe(false));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith('a2', { title: SHORT_GAME, body: 'Maintenance on the practice green through Friday. Same time, 3:30.', urgency: 'normal', requiresAck: false });
  });

  it('a player has no menu on a post, so nothing to edit or delete', () => {
    show(PREVIEW_HUB_PLAYER, writes(), 'ann');
    expect(screen.getAllByRole('heading', { level: 3 }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^More for / })).toBeNull();
  });
});

describe('Team Hub · the live writes', () => {
  it('101501 a post hands the files chosen to createEnrichedAnnouncement, and an edit hands the post’s id, its words, urgency and acknowledgement to updateAnnouncement', async () => {
    vi.mocked(createEnrichedAnnouncement).mockResolvedValue({ success: true, data: { announcementId: 'n' } });
    vi.mocked(updateAnnouncement).mockResolvedValue({ success: true });
    await LIVE_HUB_WRITES.postAnnouncement({ title: ' Waiver ', body: ' Sign it ', requiresAck: true, playerIds: ['p1'], documentIds: ['d3', 'd2'] });
    expect(createEnrichedAnnouncement).toHaveBeenCalledWith({ title: 'Waiver', body: 'Sign it', urgency: 'normal', requiresAcknowledgement: true, recipientPlayerIds: ['p1'], documentIds: ['d3', 'd2'], inlineTasks: [] });
    await LIVE_HUB_WRITES.editAnnouncement('a1', { title: ' Tee times ', body: ' Warm-up ', urgency: 'urgent', requiresAck: false });
    expect(updateAnnouncement).toHaveBeenCalledWith('a1', { title: 'Tee times', body: 'Warm-up', urgency: 'urgent', requiresAcknowledgement: false });
  });
});

describe('Team Hub · a post’s attachments while they are read', () => {
  it('CH-10411 while the files are read they wait as their tiles, never a line of text (placeholders #25)', async () => {
    let land!: (r: { success: true; data: { files: Array<{ id: string; title: string; type: string }> } }) => void;
    const announcementFiles = vi.fn().mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          land = resolve;
        }),
    );
    const twoFiles: ChTeamHub = {
      ...PREVIEW_HUB_PLAYER,
      announcements: { ...PREVIEW_HUB_PLAYER.announcements, rows: PREVIEW_HUB_PLAYER.announcements.rows.map((a, i) => ({ ...a, documentCount: i === 0 ? 2 : 0 })) },
    };
    show(twoFiles, writes({ announcementFiles }), 'ann');
    const u = userEvent.setup();
    await u.click(screen.getAllByRole('button', { name: /2 attachments/ })[0]!);
    const waiting = await screen.findByRole('status', { name: 'Loading attachments' });
    expect(waiting.getAttribute('data-ch-code')).toBe('CH-10411');
    expect(waiting.getAttribute('aria-busy')).toBe('true');
    // One tile per file the count names, each a name bar and a type tag.
    expect(waiting.querySelectorAll('.ch-hb-ann__fskel-t')).toHaveLength(2);
    expect(waiting.querySelectorAll('.ch-hb-ann__fskel-t .ch-skel')).toHaveLength(4);
    expect(screen.queryByText('Loading attachments…')).toBeNull();
    await act(async () => {
      land({ success: true, data: { files: [{ id: 'd1', title: 'Waiver', type: 'application/pdf' }, { id: 'd2', title: 'Itinerary', type: 'application/pdf' }] } });
    });
    expect(await screen.findByRole('button', { name: 'Open Waiver, PDF' })).toBeTruthy();
    expect(screen.queryByRole('status', { name: 'Loading attachments' })).toBeNull();
  });
});

describe('Team Hub · a post whose files did not attach (Q-82)', () => {
  const attachFail = { success: true, data: { announcementId: 'n', attachmentsError: 'The announcement was posted, but its files didn’t attach.' } };
  const compose = async (user: User, post: ChHubWrites['postAnnouncement'], withFile: boolean) => {
    show(PREVIEW_HUB_COACH, writes({ postAnnouncement: post }), 'ann');
    const dialog = await openCompose(user);
    if (withFile) {
      await user.click(dialog.getByRole('button', { name: 'Attach from Documents' }));
      await user.click(dialog.getByRole('button', { name: 'Travel waiver, PDF' }));
    }
    await user.type(dialog.getByRole('textbox', { name: 'Headline' }), 'Waiver');
    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Sign it.');
    hapticSpy.mockClear();
    await user.click(dialog.getByRole('button', { name: 'Post' }));
  };

  it('CH-10012 a post whose files did not attach says so once, in an error toast that names the post: it stands (the sheet closes, the page reads again), it is not offered a Retry, and it is never sent twice', async () => {
    const user = userEvent.setup();
    const post = vi.fn().mockResolvedValue(attachFail);
    await compose(user, post, true);
    await expectCode('CH-10012', /Posted “Waiver” without its files/);
    const toast = code('CH-10012') as HTMLElement;
    expect(toast.textContent).toMatch(/The files didn’t attach, so players see the post with no files\. They can still open them in Documents\./);
    expect(toast.getAttribute('role')).toBe('alert');
    // A Retry would post it again: there is none (its only button is the mouse's Dismiss). And the usual "Posted" is not said beside it.
    expect(within(toast).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Dismiss notification']);
    expect(screen.queryByText('Posted “Waiver”')).toBeNull();
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(hapticSpy).not.toHaveBeenCalledWith('success');
    await waitFor(() => expect(dialogOpen()).toBe(false));
    expect(router.refresh).toHaveBeenCalled();
    expect(post).toHaveBeenCalledTimes(1);
    // The post went; nothing failed to be reported.
    expect(track.chReport).not.toHaveBeenCalled();
  });

  it('a post whose files attached, and one with none, still says Posted, with no CH-10012 and the success haptic', async () => {
    const user = userEvent.setup();
    await compose(user, vi.fn().mockResolvedValue({ success: true, data: { announcementId: 'n' } }), true);
    await screen.findByText('Posted “Waiver”');
    expect(code('CH-10012')).toBeNull();
    expect(hapticSpy).toHaveBeenCalledWith('success');
    expect(hapticSpy).not.toHaveBeenCalledWith('error');
  });

  it('CH-10005 a post that fails outright still keeps its sheet and offers Retry, and a Retry that lands with files missing says CH-10012', async () => {
    const user = userEvent.setup();
    const post = vi.fn().mockResolvedValueOnce({ success: false, error: 'nope' }).mockResolvedValue(attachFail);
    await compose(user, post, true);
    await expectCode('CH-10005');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await expectCode('CH-10012', /without its files/);
    expect(post).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Posted “Waiver”')).toBeNull();
  });

  it('the live write hands the action’s attachmentsError through, so the sheet can say it', async () => {
    vi.mocked(createEnrichedAnnouncement).mockResolvedValue({ success: true, data: { announcementId: 'n', attachmentsError: 'x' } });
    const res = await LIVE_HUB_WRITES.postAnnouncement({ title: 'Waiver', body: 'Sign it', requiresAck: true, playerIds: null, documentIds: ['d3'] });
    expect(res.data).toEqual({ announcementId: 'n', attachmentsError: 'x' });
  });
});

describe('Team Hub · New announcement offers only files players can open (Q-83)', () => {
  const COACH_ONLY = 'Practice plan · week 9, DOC';

  it('CH-10314 a coach-only file is not in the list, a line says how many were left out, and the files players can open are all still there', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH, writes(), 'ann');
    const dialog = await openCompose(user);
    await user.click(dialog.getByRole('button', { name: 'Attach from Documents' }));
    expect(dialog.queryByRole('button', { name: COACH_ONLY })).toBeNull();
    expect(dialog.getAllByRole('button', { name: /, (PDF|XLS)$/ })).toHaveLength(6);
    await expectCode('CH-10314', /1 coach-only file isn’t offered: players couldn’t open it\./);
    // The Documents tab is the coach's own: it still lists every file, this one included.
    cleanup();
    show(PREVIEW_HUB_COACH, writes(), 'docs');
    expect(screen.getByText('Practice plan · week 9')).toBeTruthy();
  });

  it('CH-10314 a team whose files are all coach-only: nothing to attach, the line says why, and the post still goes with none', async () => {
    const user = userEvent.setup();
    const post = vi.fn(ok);
    const only = { error: false, folders: [{ name: 'Team', files: [{ id: 'd6', title: 'Practice plan · week 9', type: 'DOC', size: '32 KB', date: 'Oct 12', isPublic: false }] }] };
    show(withDocuments(only), writes({ postAnnouncement: post }), 'ann');
    const dialog = await openCompose(user);
    await expectCode('CH-10314', /Your file is coach-only, so none can be attached: players couldn’t open it\./);
    expect(code('CH-10311')).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Attach from Documents' })).toBeNull();
    await user.type(dialog.getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(dialog.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ title: 'Bus leaves at 6', body: 'Details in the app.', requiresAck: true, playerIds: null, documentIds: [] }));
  });

  it('no line when every file can be opened, and plural wording for several coach-only files', async () => {
    const user = userEvent.setup();
    const allOpen = { ...PREVIEW_HUB_COACH.documents, folders: PREVIEW_HUB_COACH.documents.folders.map((f) => ({ ...f, files: f.files.map((x) => ({ ...x, isPublic: true })) })) };
    show(withDocuments(allOpen), writes(), 'ann');
    await openCompose(user);
    expect(code('CH-10314')).toBeNull();
    cleanup();
    const several = { ...PREVIEW_HUB_COACH.documents, folders: PREVIEW_HUB_COACH.documents.folders.map((f) => ({ ...f, files: f.files.map((x) => ({ ...x, isPublic: x.id === 'd1' })) })) };
    show(withDocuments(several), writes(), 'ann');
    await openCompose(user);
    await expectCode('CH-10314', /6 coach-only files aren’t offered: players couldn’t open them\./);
  });

  it('a file chosen and then made coach-only while the sheet is open comes off its chips and is not sent', async () => {
    const user = userEvent.setup();
    const post = vi.fn(ok);
    const w = writes({ postAnnouncement: post });
    const { rerender } = render(tree(PREVIEW_HUB_COACH, w, 'ann'));
    const dialog = await openCompose(user);
    await user.click(dialog.getByRole('button', { name: 'Attach from Documents' }));
    await user.click(dialog.getByRole('button', { name: 'Travel waiver, PDF' }));
    await user.click(dialog.getByRole('button', { name: 'Hotel confirmation, PDF' }));
    const closed = { ...PREVIEW_HUB_COACH.documents, folders: PREVIEW_HUB_COACH.documents.folders.map((f) => ({ ...f, files: f.files.map((x) => (x.id === 'd3' ? { ...x, isPublic: false } : x)) })) };
    rerender(tree(withDocuments(closed), w, 'ann'));
    expect(attached(dialog)).toEqual(['Remove Hotel confirmation']);
    await user.type(dialog.getByRole('textbox', { name: 'Headline' }), 'Hotel is booked');
    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(dialog.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ title: 'Hotel is booked', body: 'Details in the app.', requiresAck: true, playerIds: null, documentIds: ['d2'] }));
  });

  it('N-10 a practice plan filed in Documents is not a file: never offered, never counted as coach-only, and only plans reads as no documents yet', async () => {
    const user = userEvent.setup();
    const f = formatters('America/New_York', new Date('2026-10-14T18:00:00Z'));
    // The loader's own output for a published plan's row (N-00 010400: practice_plan_id set, no file), shown to players.
    const [plans] = folders([{ practice_plan_id: 'pp1', id: 'p1', title: 'Tuesday practice', folder: 'Practice plans', file_type: null, file_url: null, file_size: null, updated_at: '2026-10-12T12:00:00Z', created_at: null, is_public: true }], f);
    expect(plans!.files[0]).toMatchObject({ id: 'p1', planId: 'pp1', isPublic: true });
    const post = vi.fn(ok);
    show(withDocuments({ ...PREVIEW_HUB_COACH.documents, folders: [plans!, ...PREVIEW_HUB_COACH.documents.folders] }), writes({ postAnnouncement: post }), 'ann');
    const dialog = await openCompose(user);
    await user.click(dialog.getByRole('button', { name: 'Attach from Documents' }));
    expect(dialog.queryByRole('group', { name: 'Practice plans' })).toBeNull();
    expect(dialog.queryByRole('button', { name: /^Tuesday practice/ })).toBeNull();
    expect(dialog.getAllByRole('button', { name: /, (PDF|XLS)$/ })).toHaveLength(6);
    // The coach-only line still counts the one coach-only file, not the plan.
    await expectCode('CH-10314', /1 coach-only file isn’t offered: players couldn’t open it\./);
    cleanup();
    // Only plans: nothing to attach, and the sheet says no documents yet rather than calling the plan coach-only.
    show(withDocuments({ error: false, folders: [plans!] }), writes({ postAnnouncement: post }), 'ann');
    const only = await openCompose(user);
    await expectCode('CH-10311', /No documents yet\./);
    expect(code('CH-10314')).toBeNull();
    expect(only.queryByRole('button', { name: 'Attach from Documents' })).toBeNull();
  });

  it('the loader marks a file players can open only when the document says is_public is true, and a player is never sent a coach-only one', async () => {
    const f = formatters('America/New_York', new Date('2026-10-14T18:00:00Z'));
    const row = (id: string, is_public?: boolean | null) => ({ id, title: id, folder: null, file_type: 'pdf', file_url: `x/${id}.pdf`, file_size: 10, updated_at: '2026-10-10T12:00:00Z', created_at: null, is_public });
    const out = folders([row('open', true), row('shut', false), row('unset', null), row('absent')], f);
    expect(out[0]!.files.map((x) => [x.id, x.isPublic])).toEqual([['open', true], ['shut', false], ['unset', false], ['absent', false]]);
    // The action a player's hub reads returns public files only; the loader passes what it is given through unchanged.
    actions.docs.mockResolvedValue({ data: [row('open', true)], error: null });
    actions.notifs.mockResolvedValue({ success: true, data: { items: [] } });
    actions.coachAnns.mockResolvedValue({ success: true, data: [] });
    tables.current = { golf_teams: { data: { name: 'Varsity', season: 'Fall 2026' } }, golf_team_members: { data: [] } };
    const data = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    expect(data.documents.folders[0]!.files[0]).toMatchObject({ id: 'open', isPublic: true });
  });
});

describe('Team Hub · Plan a trip warns when a traveler has a class during the trip (Q-84)', () => {
  const ELI = { playerId: 'eli', title: 'CHEM 102 lab', days: ['Mon'], time: '3:00–4:15 PM' };
  const answer = (classes: Array<{ playerId: string; title: string; days: string[]; time: string }>, partial = false) => ({ success: true, data: { classes, partial } });
  const travelersStep = async (user: User, w: ChHubWrites, event = /Carolina Fall Invitational/) => {
    show(PREVIEW_HUB_COACH, w, 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: event }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    return d;
  };

  it('CH-10110 a traveler with a class during the trip is named with the class, its day and hours, in the board’s words; only the event’s invitees are asked about, for the event’s days', async () => {
    const user = userEvent.setup();
    const read = vi.fn(async () => answer([ELI]));
    await travelersStep(user, writes({ travelerClasses: read }));
    await expectCode('CH-10110', /Eli has CHEM 102 lab Mon 3:00–4:15 PM\.\s*They’d miss it to travel\./);
    expect(read).toHaveBeenCalledTimes(1);
    // The Travelers step asks before Logistics is filled in: the event's own days, nobody but who is invited.
    expect(read).toHaveBeenCalledWith({ teamId: 't1', playerIds: ['theo', 'sofia', 'ava', 'eli', 'priya'], fromDate: '2026-11-03', toDate: '2026-11-05', fromTime: null, toTime: null });
    // A warning, not a stop: the way on is open.
    expect(screen.getByRole('button', { name: 'Next: Logistics' })).toBeTruthy();
    expect(code('CH-10315')).toBeNull();
    expect(code('CH-10212')).toBeNull();
  });

  it('taking a traveler off asks again for exactly who is left, and the answer on screen is always for the travelers on screen', async () => {
    const user = userEvent.setup();
    let releaseFirst: (v: ReturnType<typeof answer>) => void = () => {};
    const read = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (releaseFirst = r)))
      .mockResolvedValue(answer([]));
    const d = await travelersStep(user, writes({ travelerClasses: read }));
    await expectCode('CH-10407', /Checking their classes/);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await user.click(d.getByRole('button', { name: /Priya Natarajan/ }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(read.mock.calls[1]![0].playerIds).toEqual(['theo', 'sofia', 'ava', 'eli']);
    await expectCode('CH-10315', /No class meets during the trip for the travelers chosen\./);
    // The first question's answer arrives late: it is not the question on screen, so it is not shown.
    releaseFirst(answer([ELI]));
    await new Promise((r) => setTimeout(r, 20));
    expect(code('CH-10110')).toBeNull();
    expect(code('CH-10315')).not.toBeNull();
  });

  it('an invitee who has left the roster is not asked about: the server answers only for the team’s active players', async () => {
    const user = userEvent.setup();
    const read = vi.fn(async (_i: Parameters<ChHubWrites['travelerClasses']>[0]) => answer([]));
    const withGhost = { ...PREVIEW_HUB_COACH, tripEvents: { error: false, rows: PREVIEW_HUB_COACH.tripEvents.rows.map((e) => (e.id === 'e-cfi' ? { ...e, invited: [...e.invited!, 'ghost'] } : e)) } };
    show(withGhost, writes({ travelerClasses: read }), 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    const d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /Carolina Fall Invitational/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(read.mock.calls[0]![0].playerIds).toEqual(['theo', 'sofia', 'ava', 'eli', 'priya']);
  });

  it('CH-10110 names three travelers at most and counts the rest, and says how many more classes a named traveler has', async () => {
    const user = userEvent.setup();
    const class_ = (playerId: string, title = 'MATH 210') => ({ playerId, title, days: ['Tue', 'Thu'], time: '9:30–10:45 AM' });
    const read = vi.fn(async () => answer([class_('theo'), class_('sofia'), class_('sofia', 'ENG 101'), class_('ava'), class_('eli'), class_('priya')]));
    await travelersStep(user, writes({ travelerClasses: read }));
    await expectCode('CH-10110');
    const box = within(code('CH-10110') as HTMLElement);
    expect(box.getAllByText(/ has /)).toHaveLength(CLASH_LINES);
    expect(box.getByText(/Theo has MATH 210/).parentElement!.textContent).toBe('Theo has MATH 210 Tue, Thu 9:30–10:45 AM.');
    expect(box.getByText(/Sofia has MATH 210/).parentElement!.textContent).toBe('Sofia has MATH 210 Tue, Thu 9:30–10:45 AM and 1 more class.');
    expect(box.getByText('2 more travelers also have a class during the trip.')).toBeTruthy();
    expect(box.getByText('They’d miss these to travel.')).toBeTruthy();
  });

  it('CH-10407 while the check runs it says so, and Publish never waits for it', async () => {
    const user = userEvent.setup();
    const plan = vi.fn(async () => ({ success: true, data: { id: 'trip-new' } }));
    const read = vi.fn(() => new Promise<never>(() => {}));
    const w = writes({ travelerClasses: read, planTrip: plan });
    const d = await travelersStep(user, w);
    await expectCode('CH-10407', /Checking their classes…/);
    expect(code('CH-10315')).toBeNull();
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    await user.click(d.getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(plan).toHaveBeenCalledTimes(1));
  });

  it('CH-10212 a check that could not run says so, is not an all-clear, offers Try again, and never stops the trip', async () => {
    const user = userEvent.setup();
    const read = vi.fn().mockResolvedValueOnce({ success: false, error: 'down' }).mockResolvedValue(answer([]));
    const d = await travelersStep(user, writes({ travelerClasses: read }));
    await expectCode('CH-10212', /Couldn’t check the travelers’ classes, so one may clash\. Publishing still works\./);
    expect(code('CH-10315')).toBeNull();
    expect(code('CH-10110')).toBeNull();
    // A handled failure is reported, at low severity.
    expect(track.chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ surface: 'hub.travelerClasses', severity: 'low' }));
    expect(d.getByRole('button', { name: 'Next: Logistics' })).toBeTruthy();
    await user.click(within(code('CH-10212') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await expectCode('CH-10315');
    expect(code('CH-10212')).toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('CH-10212 a read that throws, and a browser that is offline, are a check that could not run, never an all-clear', async () => {
    const user = userEvent.setup();
    const read = vi.fn().mockRejectedValue(new Error('boom'));
    await travelersStep(user, writes({ travelerClasses: read }));
    await expectCode('CH-10212');
    expect(code('CH-10315')).toBeNull();
    expect(track.chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ action: 'hub.travelerClasses' }));
    cleanup();
    const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const offline = vi.fn(async () => answer([]));
    await travelersStep(user, writes({ travelerClasses: offline }));
    await expectCode('CH-10212');
    expect(offline).not.toHaveBeenCalled();
    onLine.mockRestore();
  });

  it('CH-10212 an answer that is partial still names the classes found, and says some could not be checked: never "no classes"', async () => {
    const user = userEvent.setup();
    const read = vi.fn(async () => answer([ELI], true));
    await travelersStep(user, writes({ travelerClasses: read }));
    await expectCode('CH-10110', /Eli has CHEM 102 lab/);
    await expectCode('CH-10212', /Some classes couldn’t be checked, so one more may clash\. Publishing still works\./);
    cleanup();
    await travelersStep(userEvent.setup(), writes({ travelerClasses: vi.fn(async () => answer([], true)) }));
    await expectCode('CH-10212', /Some classes couldn’t be checked/);
    expect(code('CH-10315')).toBeNull();
  });

  it('nothing is asked without travelers to ask about: no event, an event whose invitees did not load, or an event with nobody chosen yet', async () => {
    const user = userEvent.setup();
    const read = vi.fn(async () => answer([]));
    const w = writes({ travelerClasses: read });
    // No calendar event: the whole team, so there is no list of players to ask about.
    show(PREVIEW_HUB_COACH, w, 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    let d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /No calendar event/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await new Promise((r) => setTimeout(r, 450));
    expect(read).not.toHaveBeenCalled();
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    expect(d.getByRole('textbox', { name: 'Trip' })).toBeTruthy();
    cleanup();
    // Invitees that did not load (CH-10211).
    const unread = { ...PREVIEW_HUB_COACH, tripEvents: { rows: PREVIEW_HUB_COACH.tripEvents.rows.map((e) => ({ ...e, invited: null })), error: false } };
    show(unread, w, 'travel');
    await user.click(screen.getByRole('button', { name: 'Plan a trip' }));
    d = within(await screen.findByRole('dialog', { name: 'Plan a trip' }));
    await user.click(d.getByRole('radio', { name: /ECU Intercollegiate/ }));
    await user.click(d.getByRole('button', { name: 'Next: Travelers' }));
    await expectCode('CH-10211');
    cleanup();
    // An event with nobody invited yet: nothing to ask until a traveler is chosen, then the event's one day.
    d = await travelersStep(user, w, /ECU Intercollegiate/);
    await new Promise((r) => setTimeout(r, 450));
    expect(read).not.toHaveBeenCalled();
    await user.click(d.getByRole('button', { name: /Eli Brandt/ }));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    expect(read).toHaveBeenCalledWith({ teamId: 't1', playerIds: ['eli'], fromDate: '2026-11-17', toDate: '2026-11-17', fromTime: null, toTime: null });
  });

  it('the dates typed in Logistics decide the window from then on, and the last step shows the answer for them before Publish', async () => {
    const user = userEvent.setup();
    const read = vi.fn().mockResolvedValueOnce(answer([])).mockResolvedValue(answer([ELI]));
    const d = await travelersStep(user, writes({ travelerClasses: read }));
    await expectCode('CH-10315');
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    // Logistics is not a step that asks: it is where the dates are typed.
    fireEvent.change(d.getByLabelText('Departs'), { target: { value: '2026-11-02' } });
    fireEvent.change(d.getByLabelText('Departure time'), { target: { value: '12:00' } });
    fireEvent.change(d.getByLabelText('Returns'), { target: { value: '2026-11-04' } });
    fireEvent.change(d.getByLabelText('Return time'), { target: { value: '14:30' } });
    await new Promise((r) => setTimeout(r, 450));
    expect(read).toHaveBeenCalledTimes(1);
    await user.type(d.getByRole('textbox', { name: 'Trip' }), 'Carolina Fall Invitational');
    await user.type(d.getByRole('textbox', { name: 'Where' }), 'Pinehurst');
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    await expectCode('CH-10110', /Eli has CHEM 102 lab Mon 3:00–4:15 PM/);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read.mock.calls[1]![0]).toEqual({ teamId: 't1', playerIds: ['theo', 'sofia', 'ava', 'eli', 'priya'], fromDate: '2026-11-02', toDate: '2026-11-04', fromTime: '12:00', toTime: '14:30' });
  });

  it('going on to the next step where nothing changed shows the answer already had, and asks again only when who or when changes', async () => {
    const user = userEvent.setup();
    const read = vi.fn(async () => answer([ELI]));
    const d = await travelersStep(user, writes({ travelerClasses: read }));
    await expectCode('CH-10110', /Eli has CHEM 102 lab/);
    expect(read).toHaveBeenCalledTimes(1);
    await user.click(d.getByRole('button', { name: 'Next: Logistics' }));
    await user.click(d.getByRole('button', { name: 'Next: Itinerary' }));
    // The Itinerary summary is for the same travelers and days: the warning is there at once, and nothing is asked.
    expect(code('CH-10110')!.textContent).toMatch(/Eli has CHEM 102 lab/);
    await new Promise((r) => setTimeout(r, 450));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('the preview’s and the live write reach the action with the window as given', async () => {
    vi.mocked(getTravelerClassConflicts).mockResolvedValue({ success: true, data: { classes: [], partial: false } });
    const input = { teamId: 't1', playerIds: ['eli'], fromDate: '2026-11-03', toDate: '2026-11-05', fromTime: null, toTime: '14:00' };
    await LIVE_HUB_WRITES.travelerClasses(input);
    expect(getTravelerClassConflicts).toHaveBeenCalledWith(input);
  });
});

describe('Team Hub · the trip’s dates and the class lines (Q-84)', () => {
  const ev = { date: '2026-11-03', endDate: '2026-11-05' };
  const none = { departDate: '', departTime: '', returnDate: '', returnTime: '' };

  it('until dates are typed the trip is its event’s days, and a typed departure and return rule from then on', () => {
    expect(tripWindow(none, ev)).toEqual({ fromDate: '2026-11-03', toDate: '2026-11-05', fromTime: null, toTime: null });
    expect(tripWindow({ ...none, departDate: '2026-11-02' }, ev)).toEqual({ fromDate: '2026-11-02', toDate: '2026-11-05', fromTime: null, toTime: null });
    expect(tripWindow({ ...none, departDate: '2026-11-02', returnDate: '2026-11-04' }, ev)).toEqual({ fromDate: '2026-11-02', toDate: '2026-11-04', fromTime: null, toTime: null });
    expect(tripWindow(none, { date: '2026-11-17', endDate: '2026-11-17' })).toEqual({ fromDate: '2026-11-17', toDate: '2026-11-17', fromTime: null, toTime: null });
  });

  it('a return before the departure is ignored until it is fixed, and an event that ends before a later departure is one day', () => {
    expect(tripWindow({ ...none, departDate: '2026-11-04', returnDate: '2026-11-02' }, ev)).toMatchObject({ fromDate: '2026-11-04', toDate: '2026-11-05' });
    expect(tripWindow({ ...none, departDate: '2026-11-09' }, ev)).toMatchObject({ fromDate: '2026-11-09', toDate: '2026-11-09' });
  });

  it('a departure time narrows the first day; a return time narrows the last only when a return day was typed', () => {
    expect(tripWindow({ departDate: '2026-11-03', departTime: '12:00', returnDate: '2026-11-05', returnTime: '14:30' }, ev)).toEqual({ fromDate: '2026-11-03', toDate: '2026-11-05', fromTime: '12:00', toTime: '14:30' });
    expect(tripWindow({ departDate: '2026-11-03', departTime: '', returnDate: '', returnTime: '14:30' }, ev)?.toTime).toBeNull();
    // A time on a day the coach did not type is not the event's: the event has no time to narrow by.
    expect(tripWindow({ ...none, departTime: '12:00' }, ev)?.fromTime).toBeNull();
    expect(tripWindow({ ...none, departDate: 'soon' }, ev)?.fromDate).toBe('2026-11-03');
    expect(tripWindow(none, null)).toBeNull();
  });

  it('a check is asked again whenever who, the days or the times change, and not when only their order does', () => {
    const w = { fromDate: '2026-11-03', toDate: '2026-11-05', fromTime: null, toTime: null };
    const key = checkKey('t1', ['b', 'a'], w);
    expect(checkKey('t1', ['a', 'b'], w)).toBe(key);
    for (const other of [checkKey('t1', ['a'], w), checkKey('t2', ['a', 'b'], w), checkKey('t1', ['a', 'b'], { ...w, toDate: '2026-11-06' }), checkKey('t1', ['a', 'b'], { ...w, fromTime: '12:00' }), checkKey('t1', ['a', 'b'], { ...w, toTime: '12:00' })]) expect(other).not.toBe(key);
  });

  it('the lines follow the coach’s roster order, use first names, count extra classes, and leave out a traveler the roster does not know', () => {
    const names = new Map([['a', 'Ava Lindqvist'], ['b', 'Eli Brandt'], ['c', 'Theo Marchetti']]);
    const c = (playerId: string, title: string) => ({ playerId, title, days: ['Mon'], time: '3:00–4:15 PM' });
    const out = clashSummary([c('c', 'ART 1'), c('b', 'CHEM 102 lab'), c('b', 'MATH 210'), c('b', 'ENG 101'), c('zz', 'GHOST 1')], names);
    expect(out.lines.map((l) => [l.playerId, l.who, l.more])).toEqual([['b', 'Eli has CHEM 102 lab', 2], ['c', 'Theo has ART 1', 0]]);
    expect(out.moreTravelers).toBe(0);
    expect(out.total).toBe(4);
    expect(clashSummary([], names)).toEqual({ lines: [], moreTravelers: 0, total: 0 });
  });

  it('the trip builder’s events carry the days they run: an all-day event is read as written (never a day early), a timed one in the team’s zone, and a missing end is one day', () => {
    const f = formatters('America/New_York', new Date('2026-10-14T18:00:00Z'));
    expect(eventSpan({ start_time: '2026-11-03T00:00:00+00:00', end_time: '2026-11-05T00:00:00+00:00', all_day: true }, f)).toEqual({ from: '2026-11-03', to: '2026-11-05', weekday: 'Tue', short: 'Nov 3' });
    // 5 PM to 10 PM Eastern on Nov 3; and a late one that runs past local midnight.
    expect(eventSpan({ start_time: '2026-11-03T22:00:00Z', end_time: '2026-11-04T03:00:00Z', all_day: false }, f)).toMatchObject({ from: '2026-11-03', to: '2026-11-03' });
    expect(eventSpan({ start_time: '2026-11-03T23:00:00Z', end_time: '2026-11-04T06:00:00Z' }, f)).toMatchObject({ from: '2026-11-03', to: '2026-11-04' });
    expect(eventSpan({ start_time: '2026-11-03T22:00:00Z' }, f)).toMatchObject({ from: '2026-11-03', to: '2026-11-03' });
    expect(eventSpan({ start_time: '2026-11-05T00:00:00+00:00', end_time: '2026-11-03T00:00:00+00:00', all_day: true }, f)).toMatchObject({ from: '2026-11-05', to: '2026-11-05' });
  });

  it('Home’s week puts an all-day event on the date it was stored for, west of UTC too, and a timed one on its local day', () => {
    const f = formatters('America/Los_Angeles', new Date('2026-10-14T18:00:00Z'));
    const week = weekOf('2026-10-14', f, [
      { id: 'a', title: 'Fall break', start_time: '2026-10-16T00:00:00+00:00', all_day: true, location: null, event_type: 'other' },
      // 8 PM Pacific on the 15th is 3 AM UTC on the 16th.
      { id: 't', title: 'Team dinner', start_time: '2026-10-16T03:00:00Z', all_day: false, location: null, event_type: 'team' },
    ], []);
    const on = (date: string) => week.find((d) => d.date === date)!.events.map((e) => e.title);
    expect(on('2026-10-15')).toEqual(['Team dinner']);
    expect(on('2026-10-16')).toEqual(['Fall break']);
    expect(week.find((d) => d.date === '2026-10-16')!.events[0]!.time).toBe('All day');
  });

  it('the loader sends each event with the days it runs', async () => {
    const selects: string[] = [];
    actions.docs.mockResolvedValue({ data: [], error: null });
    actions.notifs.mockResolvedValue({ success: true, data: { items: [] } });
    actions.coachAnns.mockResolvedValue({ success: true, data: [] });
    tables.current = {
      golf_teams: { data: { name: 'Varsity', season: 'Fall 2026' } },
      golf_team_members: { data: [] },
      golf_events: (filters) => {
        selects.push(String(filters.find(([k]) => k === 'select')?.[1][0] ?? ''));
        return { data: [{ id: 'e1', title: 'Invitational', event_type: 'tournament', start_time: '2026-11-03T00:00:00+00:00', end_time: '2026-11-05T00:00:00+00:00', all_day: true, location: 'Pinehurst' }] };
      },
    };
    const data = await loadTeamHub({ role: 'coach', teamId: 't1', userId: 'u1', playerId: null });
    expect(data.tripEvents.rows[0]).toMatchObject({ id: 'e1', date: '2026-11-03', endDate: '2026-11-05', label: 'Tue Nov 3' });
    // The days only come from columns the read asks for: a fake answers the same whatever is selected, so the reads are
    // checked too, the trip picker's and the week's (which tells a finished event from one still on).
    expect(selects.filter((c) => /\bend_time\b/.test(c) && /\ball_day\b/.test(c))).toHaveLength(2);
  });
});

describe('Team Hub · Edit travelers', () => {
  it('CH-10113 an empty list is refused; CH-10015 100627 a failed save keeps the choices', async () => {
    const user = userEvent.setup();
    const setTripTravelers = refuse();
    const trip = { ...PREVIEW_HUB_COACH.trips.rows[0]!, wholeTeam: true };
    show({ ...PREVIEW_HUB_COACH, trips: { ...PREVIEW_HUB_COACH.trips, rows: [trip] } }, writes({ setTripTravelers }), 'travel');
    await user.click(within(screen.getByRole('region', { name: 'Travelers' })).getByRole('button', { name: 'Edit' }));
    const d = within(await screen.findByRole('dialog', { name: 'Edit travelers' }));
    await user.click(d.getByRole('radio', { name: 'Choose players' }));
    await user.click(d.getByRole('button', { name: 'Save travelers' }));
    await expectCode('CH-10113', /Choose at least one player, or pick Whole team/);
    expect(code('CH-10113')!.getAttribute('role')).toBe('alert');
    expect(setTripTravelers).not.toHaveBeenCalled();
    const player = () => d.getByRole('button', { name: new RegExp(PREVIEW_HUB_COACH.players[0]!.name) });
    await user.click(player());
    expect(code('CH-10113')).toBeNull();
    await user.click(d.getByRole('button', { name: 'Save travelers' }));
    await expectCode('CH-10015');
    expect(player().getAttribute('aria-pressed')).toBe('true');
  });
});

describe('Team Hub · this file', () => {
  it('102401 every catalog row of kinds 0 to 5 that is not marked preview is named by a test here, and so is every Bridge ID this page proves', () => {
    const root = process.cwd();
    const read = (file: string) => readFileSync(join(root, file), 'utf8');
    // Documents' own codes (HUB-C30) and Edit task's (HUB-C44) are proved in their own files.
    const own = read('src/clubhouse/__tests__/hub.test.tsx') + read('src/clubhouse/__tests__/hub-documents.test.tsx') + read('src/clubhouse/__tests__/task-edit.test.tsx');
    const rows = [...read('docs/clubhouse/catalog/hub.md').matchAll(/^\|\s*(CH-10[0-5]\d\d)\s*\|.*$/gm)]
      .filter((m) => !/\|\s*preview\s*\|\s*$/.test(m[0].trim()) && !/retired/i.test(m[0]))
      .map((m) => m[1]!);
    // A floor, so an unreadable catalog can't pass by finding nothing.
    expect(rows.length).toBeGreaterThanOrEqual(41);
    expect(rows.filter((c) => !own.includes(c))).toEqual([]);
    // Every hand contract the registry marks implemented is named in a test title of one of the files it lists.
    const bridge = JSON.parse(read('config/clubhouse/bridge-contracts.json')) as Array<{ id: number; page: string; chCode?: string; status: string; tests?: string[] }>;
    const titles = (file: string) => read(file).split('\n').filter((l) => /^\s*(it|describe|test)(\.each\(.*\))?\(/.test(l) || /^\s*(it|test)\(`/.test(l));
    const unnamed = bridge.filter((r) => r.page === 'P010' && !r.chCode && r.status === 'implemented').filter((r) => !(r.tests ?? []).some((f) => titles(f).some((l) => l.includes(String(r.id)))));
    expect(unnamed.map((r) => r.id)).toEqual([]);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** GAP-S-26 (moved here from hub-gap-pass so this file names CH-10390 and CH-10391, see 102401): a deep link's target. */
function showFocus(data: ChTeamHub, opts: { tab?: ChHubTab; focusTask?: string; focusTrip?: string } = {}) {
  const user = userEvent.setup();
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <TeamHub data={data} writes={writes()} initialTab={opts.tab} focusTask={opts.focusTask} focusTrip={opts.focusTrip} viewerName="Maya Reyes" />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return { user };
}

describe('GAP-S-26 · a link to a removed task or trip says so', () => {
  it('a task that is gone: its tab opens with "That task was removed"', async () => {
    const { user } = showFocus(PREVIEW_HUB_PLAYER, { focusTask: 'gone' });
    expect(screen.getByRole('tab', { name: tabName('Tasks'), selected: true })).toBeTruthy();
    expect(code('CH-10390')!.textContent).toContain('That task was removed');
    expect(code('CH-10390')!.textContent).toContain('It’s no longer on your list.');
    // Leaving the tab forgets the link.
    await user.click(screen.getByRole('tab', { name: tabName('Home') }));
    await user.click(screen.getByRole('tab', { name: tabName('Tasks') }));
    expect(code('CH-10390')).toBeNull();
  });

  it('a trip that is gone: Travel says it isn’t here', () => {
    showFocus(PREVIEW_HUB_PLAYER, { tab: 'travel', focusTrip: 'gone' });
    expect(code('CH-10391')!.textContent).toMatch(/That trip isn’t here.*It may have been removed, or it’s too far past to show in Team Hub\./);
  });

  it('says nothing for a task or trip that is there, or when the list failed to load', () => {
    showFocus(PREVIEW_HUB_PLAYER, { focusTask: 't1' });
    expect(code('CH-10390')).toBeNull();
    cleanup();
    showFocus({ ...PREVIEW_HUB_PLAYER, tasks: { rows: [], error: true } }, { focusTask: 'gone' });
    expect(code('CH-10390')).toBeNull();
    cleanup();
    showFocus(PREVIEW_HUB_PLAYER, { tab: 'travel', focusTrip: PREVIEW_HUB_PLAYER.trips.rows[0]!.id });
    expect(code('CH-10391')).toBeNull();
  });

  it('a coach’s capped task list never calls a task past its cap removed', () => {
    showFocus({ ...PREVIEW_HUB_COACH, tasks: { ...PREVIEW_HUB_COACH.tasks, total: 140 } }, { focusTask: 'gone' });
    expect(code('CH-10390')).toBeNull();
  });
});

describe('Team Hub · the palette’s Post announcement (A16)', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('?tab=ann&compose=1 opens the composer for a coach and leaves the address on Announcements', async () => {
    window.history.replaceState(null, '', '/golf/dashboard/team-hub?tab=ann&compose=1');
    router.replace.mockClear();
    show(PREVIEW_HUB_COACH, writes(), 'ann');
    expect(await screen.findByRole('dialog', { name: 'New announcement' })).toBeTruthy();
    expect(router.replace).toHaveBeenCalledWith('/golf/dashboard/team-hub?tab=ann', { scroll: false });
  });

  it('a player never gets it', () => {
    window.history.replaceState(null, '', '/golf/dashboard/team-hub?tab=ann&compose=1');
    show(PREVIEW_HUB_PLAYER, writes(), 'ann');
    expect(screen.queryByRole('dialog', { name: 'New announcement' })).toBeNull();
  });
});

describe('Team Hub · instant writes (F-0045)', () => {
  it('an assigned task shows at once as Assigning…; a failure takes it back and reopens the sheet with the text kept', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean }) => void = () => {};
    const assign = vi.fn(() => new Promise<{ success: boolean }>((r) => (release = r)));
    show(PREVIEW_HUB_COACH, writes({ assignTask: assign }), 'tasks');
    await user.click(screen.getByRole('button', { name: 'Assign a task' }));
    const dialog = (await screen.findByRole('dialog', { name: 'Assign a task' })) as HTMLDialogElement;
    await user.type(within(dialog).getByRole('textbox', { name: 'Task' }), 'Book physicals');
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));
    // The sheet closes and the task is in the list before the server answers.
    await waitFor(() => expect(dialog.open).toBe(false));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Book physicals')).toBeTruthy();
    expect(code('CH-10404')!.textContent).toBe('Assigning…');
    release({ success: false });
    await expectCode('CH-10007', /Couldn’t assign Book physicals/);
    await waitFor(() => expect(within(screen.getByRole('tabpanel')).queryByText('Book physicals')).toBeNull());
    expect(dialog.open).toBe(true);
    expect((within(dialog).getByRole('textbox', { name: 'Task' }) as HTMLInputElement).value).toBe('Book physicals');
  });

  it('a new announcement shows at once as Posting… and stays until the page reads again', async () => {
    const user = userEvent.setup();
    let release: (v: { success: boolean; data?: { announcementId: string } }) => void = () => {};
    const post = vi.fn(() => new Promise<{ success: boolean; data?: { announcementId: string } }>((r) => (release = r)));
    show(PREVIEW_HUB_COACH, writes({ postAnnouncement: post }), 'ann');
    await user.click(screen.getByRole('button', { name: 'New announcement' }));
    const dialog = (await screen.findByRole('dialog', { name: 'New announcement' })) as HTMLDialogElement;
    await user.type(within(dialog).getByRole('textbox', { name: 'Headline' }), 'Bus leaves at 6');
    await user.type(within(dialog).getByRole('textbox', { name: 'Message' }), 'Details in the app.');
    await user.click(within(dialog).getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(dialog.open).toBe(false));
    // The headline is set in the serif in parts, so it is read as the panel's text.
    expect(screen.getByRole('tabpanel').textContent).toContain('Bus leaves at 6');
    expect(code('CH-10402')!.textContent).toBe('Posting…');
    expect(screen.queryByRole('button', { name: 'More for Bus leaves at 6' })).toBeNull();
    release({ success: true, data: { announcementId: 'n1' } });
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
});

describe('Team Hub · heading order (F-0063)', () => {
  it('the Announcements tab names its list with an h2 before the posts’ h3s', () => {
    show(PREVIEW_HUB_COACH, writes(), 'ann');
    const panel = screen.getByRole('tabpanel');
    const levels = within(panel)
      .getAllByRole('heading')
      .map((h) => Number(h.tagName.slice(1)));
    expect(levels[0]).toBe(2);
    for (let i = 1; i < levels.length; i++) expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
    expect(within(panel).getByRole('heading', { level: 2, name: 'Announcements' })).toBeTruthy();
  });
});
