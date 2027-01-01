import { LazyMotion, domAnimation } from 'motion/react';
import { useAppearancePreferences } from '@/hooks/golf/use-appearance-preferences';
import { act, fireEvent, render, screen, waitFor, within, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, onTestFinished } from 'vitest';

/** Messages: every numbered state in docs/clubhouse/catalog/messages.md, found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
const params = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => params.current }));
vi.mock('../lib/use-now', () => ({ useNow: () => null }));
// P-10: a coach's thread reads the team's class day; these tests are not about it, so it reads as not there yet.
vi.mock('../lib/use-class-day', async (orig) => ({
  ...(await orig<object>()),
  useTeamClassDay: () => ({ day: null, status: 'idle', now: null, refetch: async () => {} }),
}));
/** The redesign's three server-backed rail hooks, off the network: device pins, no mute glyphs, no typing rows. */
vi.mock('../screens/messages/use-conversation-pins', async () => {
  const { usePinned } = await import('../screens/messages/pinned');
  return { useConversationPins: (viewer: string, team: string, ids: readonly string[], enabled: boolean) => usePinned(viewer, team, ids, enabled) };
});
vi.mock('../screens/messages/use-row-mutes', () => ({ isMutedRow: () => false, useRowMutes: () => ({ muted: null, refresh: () => {} }) }));
vi.mock('../screens/messages/use-typing-by-conversation', () => ({ useTypingByConversation: () => new Map() }));
// The open thread's private typing joins a Realtime channel through the browser client: never from a unit test (CI has the
// project's URL in its environment, so an unmocked hook opened a live socket).
vi.mock('../screens/messages/typing-channel', async (orig) => ({ ...(await orig<object>()), usePrivateTyping: () => ({ typingUserIds: [], send: () => {} }) }));
/** Phone or desktop layout (useChPhone), set per test. */
const layout = vi.hoisted(() => ({ phone: false }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => layout.phone, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));

/** The realtime hooks, as plain state the tests set. */
const live = vi.hoisted(() => ({
  convs: { conversations: [] as unknown[], loading: false, error: null as unknown, refetch: vi.fn(async () => {}) },
  msgs: {
    messages: [] as unknown[],
    loading: false,
    error: null as unknown,
    currentUserId: 'me',
    refetch: vi.fn(async () => {}),
    sendMessage: vi.fn(async () => {}),
    retryMessage: vi.fn(),
    discardFailedMessage: vi.fn(),
    editMessage: vi.fn(async () => {}),
    removeMessage: vi.fn(async () => {}),
    markRead: vi.fn(async () => {}),
    isOtherTyping: false,
    sendTypingStatus: vi.fn(),
    insertConfirmed: vi.fn(),
  },
  reactions: { rows: [] as unknown[], setReaction: vi.fn(async () => {}) },
  files: {
    getPendingAttachmentSend: vi.fn(async (_conversationId: string): Promise<{ clientMessageId: string; content: string; replyToId: string | null; attachments: { fileName: string }[] } | null> => null),
    retryPendingAttachmentSend: vi.fn(async (_conversationId: string): Promise<{ success: boolean; attachmentsFailed?: boolean; sendOutcome?: 'unknown' }> => ({ success: true })),
    sendMessageWithAttachments: vi.fn(async (_options: { conversationId: string; content: string; attachments: { file: File }[]; replyToId?: string | null }): Promise<{ success: boolean; error?: string; attachmentsFailed?: boolean; sendOutcome?: "unknown" }> => ({ success: true })) },
}));
vi.mock('@/hooks/golf/use-golf-messages', () => ({ useGolfConversations: () => live.convs, useGolfMessages: () => live.msgs }));
vi.mock('@/hooks/golf/use-message-reactions', async (orig) => ({ ...(await orig<object>()), useMessageReactions: () => live.reactions }));
const polls = vi.hoisted(() => ({
  responses: { rows: [] as unknown[], error: null as string | null, ready: true, pending: new Set<string>() as ReadonlySet<string>, refresh: vi.fn(async () => {}), vote: vi.fn(async (_messageId: string, _choice: string | null): Promise<{ ok: true } | { ok: false; reason: 'closed' | 'deleted' | 'member' | 'session' | 'failed' }> => ({ ok: true })) },
  sendGolfPoll: vi.fn(async () => ({ success: true as const, id: 'poll-1' })),
  closeGolfPoll: vi.fn(async () => ({ success: true as const, id: 'poll-1' })),
}));
vi.mock('@/hooks/golf/use-message-responses', () => ({ useMessageResponses: () => polls.responses }));
vi.mock('@/app/golf/actions/message-polls', () => ({ sendGolfPoll: polls.sendGolfPoll, closeGolfPoll: polls.closeGolfPoll }));
vi.mock('@/hooks/golf/use-message-attachments', () => ({ useMessageAttachments: () => live.files }));
// The thread's attachment facts read golf_message_attachments through the browser client, which is offline in tests
// (src/test/network-isolation.ts): no facts, as when that read fails. attachment-facts.test.tsx covers the read itself.
vi.mock('../screens/messages/attachment-facts', async (orig) => {
  const none = new Map();
  return { ...(await orig<object>()), useAttachmentFacts: () => none };
});
const a = vi.hoisted(() => ({
  markGolfMessagesAsRead: vi.fn(),
  createGolfConversation: vi.fn(),
  createGolfTeamBroadcast: vi.fn(),
  getGolfConversationParticipantIdentities: vi.fn(),
  getGolfMessageAttachments: vi.fn(),
  leaveGolfGroup: vi.fn(),
  searchGolfMessages: vi.fn(),
  getGolfMessageSafety: vi.fn(),
  getGolfConversationMute: vi.fn(),
  setGolfConversationMute: vi.fn(),
  completeAnnouncementTask: vi.fn(),
  createEnrichedAnnouncement: vi.fn(),
  getAnnouncementDetail: vi.fn(),
  getAnnouncementsWithMeta: vi.fn(),
  acknowledgeAnnouncement: vi.fn(),
  addGolfGroupMember: vi.fn(),
  getGolfGroupAddCandidates: vi.fn(),
  getGolfConversationFiles: vi.fn(),
  getGolfMessageEdits: vi.fn(),
  getGolfMarkedUnread: vi.fn(),
  canManageGolfGroups: vi.fn(),
  getGolfDepartedMembers: vi.fn(),
  renameGolfGroup: vi.fn(),
  handOverGolfGroup: vi.fn(),
  setGolfMarkedUnread: vi.fn(),
  canHideGolfConversations: vi.fn(),
  hideGolfConversation: vi.fn(),
}));
vi.mock('@/app/golf/actions/messages', () => ({
  markGolfMessagesAsRead: a.markGolfMessagesAsRead,
  createGolfConversation: a.createGolfConversation,
  createGolfTeamBroadcast: a.createGolfTeamBroadcast,
  getGolfConversationParticipantIdentities: a.getGolfConversationParticipantIdentities,
  getGolfMessageAttachments: a.getGolfMessageAttachments,
  leaveGolfGroup: a.leaveGolfGroup,
  searchGolfMessages: a.searchGolfMessages,
  addGolfGroupMember: a.addGolfGroupMember,
  getGolfGroupAddCandidates: a.getGolfGroupAddCandidates,
}));
vi.mock('@/app/golf/actions/message-safety', () => ({
  // Nobody blocked, nothing reported: the block list has to answer before a thread draws (safety.ts).
  getGolfMessageSafety: a.getGolfMessageSafety,
  blockGolfUser: vi.fn(), unblockGolfUser: vi.fn(), reportGolfMessage: vi.fn(), moderateDeleteGolfMessage: vi.fn(),
}));
vi.mock('@/app/golf/actions/conversation-hide', () => ({ canHideGolfConversations: a.canHideGolfConversations, hideGolfConversation: a.hideGolfConversation }));
vi.mock('@/app/golf/actions/message-edits', () => ({ getGolfMessageEdits: a.getGolfMessageEdits }));
vi.mock('@/app/golf/actions/group-admin', () => ({ canManageGolfGroups: a.canManageGolfGroups, renameGolfGroup: a.renameGolfGroup, handOverGolfGroup: a.handOverGolfGroup, getGolfDepartedMembers: a.getGolfDepartedMembers }));
vi.mock('@/app/golf/actions/message-marks', () => ({ getGolfMarkedUnread: a.getGolfMarkedUnread, setGolfMarkedUnread: a.setGolfMarkedUnread }));
vi.mock('@/app/golf/actions/message-attachments', () => ({ getGolfConversationFiles: a.getGolfConversationFiles }));
vi.mock('@/app/golf/actions/message-mute', () => ({ getGolfConversationMute: a.getGolfConversationMute, setGolfConversationMute: a.setGolfConversationMute }));
vi.mock('@/app/golf/actions/announcements', () => ({
  completeAnnouncementTask: a.completeAnnouncementTask,
  createEnrichedAnnouncement: a.createEnrichedAnnouncement,
  getAnnouncementDetail: a.getAnnouncementDetail,
  getAnnouncementsWithMeta: a.getAnnouncementsWithMeta,
}));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: a.acknowledgeAnnouncement }));

import type { ChMessagesData } from '../data/messages';
import { Messages } from '../screens/messages/Messages';
import { pollCardActions } from '../screens/messages/polls';
import { DraftStore } from '../screens/messages/drafts';
import { MessagesSkeleton } from '../screens/messages/MessagesSkeleton';
import { MessagesNoTeam } from '../screens/messages/MessagesNoTeam';
import { messagesPrefillHref, onRoster, takePrefill } from '../screens/messages/prefill';
import { ToastProvider } from '../ui/Toast';
import { PhoneChromeProvider, usePhoneChromeState } from '../shell/phone-chrome';
import './dialog-polyfill';

const code = (c: string) => [...document.querySelectorAll(`[data-ch-code="${c}"]`)].find((el) => el.tagName !== 'DIALOG' || el.hasAttribute('open')) ?? null;
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}

const data: ChMessagesData = {
  role: 'coach',
  viewerUserId: 'me',
  viewerName: 'Maya Reyes',
  viewerPlayerId: null,
  teamId: 't1',
  teamName: 'Varsity',
  timeZone: 'America/New_York',
  now: '2026-10-14T18:40:00Z',
  directory: [
    { userId: 'jonah', name: 'Jonah Okafor', role: 'player', subtitle: 'Sophomore', playerId: 'p-jonah' },
    { userId: 'eli', name: 'Eli Brandt', role: 'player', subtitle: 'Junior', playerId: 'p-eli' },
  ],
  directoryError: false,
};
const team = { id: 'team', title: 'Varsity team', participant_ids: ['me', 'jonah', 'eli'], participant_count: 3, unread_count: 0, last_message: { content: 'Bus at 6:15', created_at: '2026-10-14T18:00:00Z', sender_id: 'me' }, creator_id: 'me' };
const mine = { id: 'm1', conversation_id: 'team', sender_id: 'me', content: 'Bus at 6:15', created_at: '2026-10-14T18:00:00Z', isRead: true };

function show(d: ChMessagesData = data) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Messages data={d} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}
/** The phone layout, inside the shell's phone chrome so the page's own top bar (New message) renders. */
function SlotHost() {
  const { setSlot } = usePhoneChromeState();
  return <div ref={setSlot} data-testid="phone-top" />;
}
function showPhone(d: ChMessagesData = data) {
  layout.phone = true;
  // Phone width: nothing opens beside the list.
  const queries = new Map<string, MediaQueryList>();
  window.matchMedia = ((q: string) => {
    if (!queries.has(q)) queries.set(q, Object.assign(new EventTarget(), {
      matches: false, media: q, onchange: null,
      addListener: () => {}, removeListener: () => {},
    }) as MediaQueryList);
    return queries.get(q)!;
  }) as typeof window.matchMedia;
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <SlotHost />
            <Messages data={d} />
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
}
type User = ReturnType<typeof userEvent.setup>;
const openDetails = (user: User) => user.click(screen.getByRole('button', { name: 'Details' }));
/** MSG-604 / Q-31: the Mute quick action opens a menu; this picks "For 8 hours" (or another length) and returns the item. */
const chooseMute = async (user: User, label = 'For 8 hours') => {
  await user.click(await screen.findByRole('button', { name: 'Mute this conversation' }));
  return screen.findByRole('menuitem', { name: label });
};
const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });

beforeEach(() => {
  // Drafts persist per tab (F-12); each test starts with none.
  sessionStorage.clear();
  // jsdom has no Web Animations: the thread's make-room, the composer's lift and the late-content fade (which pauses its
  // fade until the content has painted) animate in a browser.
  HTMLElement.prototype.animate = (() => ({ cancel: () => {}, finish: () => {}, pause: () => {}, play: () => {}, finished: Promise.resolve(), onfinish: null })) as never;
  HTMLElement.prototype.getAnimations = (() => []) as never;
  // Desktop width: the newest thread opens beside the rail.
  window.matchMedia = ((q: string) => ({ matches: /min-width/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
  hapticSpy.mockClear();
  router.refresh.mockClear();
  params.current = new URLSearchParams();
  for (const f of Object.values(a)) f.mockReset();
  a.getAnnouncementsWithMeta.mockResolvedValue({ success: true, data: [] });
  a.canHideGolfConversations.mockResolvedValue(false);
  a.canManageGolfGroups.mockResolvedValue(false);
  a.getGolfDepartedMembers.mockResolvedValue([]);
  // Before the migration: no column to keep Mark as unread in.
  a.getGolfMarkedUnread.mockResolvedValue({ success: true, supported: false, ids: [] });
  a.setGolfMarkedUnread.mockResolvedValue({ success: true, supported: false });
  a.getGolfConversationMute.mockResolvedValue({ success: true, data: { muted: false, until: null } });
  a.getGolfConversationParticipantIdentities.mockResolvedValue({ participants: [] });
  a.searchGolfMessages.mockResolvedValue({ results: [] });
  a.getGolfMessageSafety.mockResolvedValue({ success: true, available: false, blockedUserIds: [], reportedMessageIds: [] });
  live.convs.conversations = [team];
  live.convs.loading = false;
  live.convs.error = null;
  live.msgs.messages = [mine];
  live.msgs.loading = false;
  live.msgs.error = null;
  live.msgs.sendMessage.mockReset().mockResolvedValue(undefined);
  live.msgs.editMessage.mockReset().mockResolvedValue(undefined);
  live.msgs.removeMessage.mockReset().mockResolvedValue(undefined);
  live.msgs.retryMessage.mockReset().mockResolvedValue(true);
  live.reactions.setReaction.mockReset().mockResolvedValue(undefined);
  live.files.sendMessageWithAttachments.mockReset().mockResolvedValue({ success: true });
  live.files.getPendingAttachmentSend.mockReset().mockResolvedValue(null);
  live.files.retryPendingAttachmentSend.mockReset().mockResolvedValue({ success: true });
  a.getGolfConversationFiles.mockResolvedValue({ files: [] });
  a.getGolfGroupAddCandidates.mockResolvedValue({ candidates: [] });
  a.addGolfGroupMember.mockResolvedValue({ success: true });
});
afterEach(() => {
  setOnline(true);
  layout.phone = false;
});

// A message is on screen here: attachments sign as they come near it (MOB-MSG-24).
class InViewObserver {
  constructor(private cb: (e: Array<{ isIntersecting: boolean }>) => void) {}
  observe() {
    this.cb([{ isIntersecting: true }]);
  }
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('IntersectionObserver', InViewObserver);

describe('Messages · actions that fail', () => {
  it('B11 ↓ and ↑ walk the conversation rail, which is one Tab stop; the loading rows never take it (#2361 audit)', async () => {
    live.convs.conversations = [team, { ...team, id: 'travel', title: 'Travel' }, { ...team, id: 'quals', title: 'Qualifier crew' }];
    show();
    // While the conversations load the rail draws placeholder rows with the same class: none is a Tab stop. (This test
    // used to walk those placeholders, which is the audit's finding; it now waits for the conversations.)
    for (const r of document.querySelectorAll<HTMLElement>('.ch-ms-rail div.ch-ms-row')) expect(r.hasAttribute('tabindex')).toBe(false);
    await waitFor(() => expect(document.querySelectorAll('.ch-ms-rail button.ch-ms-row').length).toBeGreaterThan(2));
    const rows = [...document.querySelectorAll<HTMLElement>('.ch-ms-rail button.ch-ms-row')];
    await waitFor(() => expect(rows.filter((r) => r.tabIndex === 0)).toHaveLength(1));
    rows[0]!.focus();
    fireEvent.keyDown(rows[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: 'End' });
    expect(document.activeElement).toBe(rows.at(-1));
    expect(rows.filter((r) => r.tabIndex === 0)).toEqual([rows.at(-1)]);
  });

  it('CH-7001 a deep link to a player who is not on the team', async () => {
    params.current = new URLSearchParams('player=nobody');
    show();
    await expectCode('CH-7001', /Couldn’t open that conversation/);
  });

  it('CH-7001 ?user= (a player’s Message coach) starts the thread with that person, or says they aren’t on the team', async () => {
    a.createGolfConversation.mockResolvedValue({ error: 'nope' });
    params.current = new URLSearchParams('user=eli');
    const { unmount } = show();
    // Found in the directory: the start is attempted (and here refused, CH-7002), never "not on your team".
    await expectCode('CH-7002');
    expect(a.createGolfConversation).toHaveBeenCalled();
    expect(code('CH-7001')).toBeNull();
    unmount();
    params.current = new URLSearchParams('user=nobody');
    show();
    await expectCode('CH-7001', /That person isn’t on your team/);
  });

  it('CH-7002 starting a direct thread fails', async () => {
    a.createGolfConversation.mockResolvedValue({ error: 'nope' });
    params.current = new URLSearchParams('player=p-eli');
    show();
    await expectCode('CH-7002', /Couldn’t start the conversation/);
  });

  it('CH-7004 CH-7005 71201 a send that throws points to its bubble (the box stays empty); a network error says to check first', async () => {
    const user = userEvent.setup();
    live.msgs.sendMessage.mockRejectedValueOnce(new Error('refused'));
    show();
    const box = await screen.findByRole('textbox', { name: /Message Varsity team/ });
    await user.type(box, 'Bring rain gear{Enter}');
    await expectCode('CH-7004', /Couldn’t send the message/);
    expect((box as HTMLTextAreaElement).value).toBe('');
    // A real transport failure, as the hook's classifySendFailure reads it for the bubble (an invented
    // "network timeout" is a refusal there, so the toast must not call it unconfirmed: audit A-06).
    live.msgs.sendMessage.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await user.type(box, 'Bus at 6{Enter}');
    await expectCode('CH-7005', /Couldn’t confirm this message sent/);
  });

  it('70702 MSG-1 a send while offline waits for signal: no toast, no error haptic, the field clears', async () => {
    const user = userEvent.setup();
    // The hook keeps it in the outbox and resolves 'queued' (use-golf-messages.offline-send.test.tsx).
    live.msgs.sendMessage.mockResolvedValueOnce('queued' as never);
    show();
    const box = await screen.findByRole('textbox', { name: /Message Varsity team/ });
    setOnline(false);
    hapticSpy.mockClear();
    await user.type(box, 'Bus at 6{Enter}');
    await waitFor(() => expect(live.msgs.sendMessage).toHaveBeenCalledWith('Bus at 6'));
    await act(async () => {});
    expect((box as HTMLTextAreaElement).value).toBe('');
    expect(code('CH-1903')).toBeNull();
    expect(code('CH-7004')).toBeNull();
    expect(hapticSpy).not.toHaveBeenCalledWith('error');
    expect(hapticSpy).not.toHaveBeenCalledWith('success');
  });

  it('CH-1903 a send while offline that the outbox could not keep is Not delivered, under one offline notice and no CH-7005', async () => {
    const user = userEvent.setup();
    // Storage refused the outbox write: the hook keeps the row Not delivered and throws without a request
    // (use-golf-messages.offline-send.test.tsx).
    live.msgs.sendMessage.mockRejectedValueOnce(new Error('Not sent: this device is offline'));
    show();
    const box = await screen.findByRole('textbox', { name: /Message Varsity team/ });
    setOnline(false);
    await user.type(box, 'Bus at 6{Enter}');
    await expectCode('CH-1903', /Couldn’t send the message: you’re offline/);
    expect(live.msgs.sendMessage).toHaveBeenCalledTimes(1);
    expect(live.msgs.sendMessage).toHaveBeenCalledWith('Bus at 6');
    expect(code('CH-7005')).toBeNull();
    expect(code('CH-7004')).toBeNull();
    expect(document.querySelectorAll('[data-ch-code="CH-1903"]')).toHaveLength(1);
  });

  it('CH-7503 CH-7025 deleting a conversation asks first, hides it for you only, and a failed delete says so', async () => {
    const user = userEvent.setup();
    a.canHideGolfConversations.mockResolvedValue(true);
    a.hideGolfConversation.mockResolvedValueOnce({ success: false, error: 'nope' }).mockResolvedValueOnce({ success: true });
    live.convs.conversations = [team];
    show();
    // Delete lives in the row's menu only (the design's Details has no Delete row).
    const row = await screen.findByRole('button', { name: /^(?!Actions for ).*Varsity team/ });
    await waitFor(() => {
      fireEvent.contextMenu(row, { clientX: 120, clientY: 120 });
      expect(within(screen.getByRole('menu', { name: 'Actions for Varsity team' })).getByRole('menuitem', { name: 'Delete conversation' })).toBeTruthy();
    });
    await user.click(within(screen.getByRole('menu', { name: 'Actions for Varsity team' })).getByRole('menuitem', { name: 'Delete conversation' }));
    await expectCode('CH-7503', /Delete Varsity team\?/);
    expect(a.hideGolfConversation).not.toHaveBeenCalled();
    await user.click(within(code('CH-7503') as HTMLElement).getByRole('button', { name: 'Delete conversation' }));
    await expectCode('CH-7025', /Couldn’t delete the conversation/);
    expect(a.hideGolfConversation).toHaveBeenCalledWith('team');
    await user.click(within(code('CH-7503') as HTMLElement).getByRole('button', { name: 'Delete conversation' }));
    await waitFor(() => expect(a.hideGolfConversation).toHaveBeenCalledTimes(2));
  });

  it('CH-7026 Mark as read from a row writes the server read, and a failed one says so and keeps the row unread', async () => {
    const user = userEvent.setup();
    a.markGolfMessagesAsRead.mockResolvedValueOnce({ success: false, error: 'nope' }).mockResolvedValueOnce({ success: true });
    live.convs.conversations = [{ ...team, unread_count: 2 }];
    show();
    const row = await screen.findByRole('button', { name: /^(?!Actions for ).*Varsity team/ });
    fireEvent.contextMenu(row, { clientX: 120, clientY: 120 });
    await user.click(within(screen.getByRole('menu', { name: 'Actions for Varsity team' })).getByRole('menuitem', { name: 'Mark as read' }));
    await expectCode('CH-7026', /Couldn’t mark the conversation read/);
    expect(a.markGolfMessagesAsRead).toHaveBeenCalledWith('team');
    expect(row.className).toMatch(/\bis-unread\b/);
    fireEvent.contextMenu(row, { clientX: 120, clientY: 120 });
    await user.click(within(screen.getByRole('menu', { name: 'Actions for Varsity team' })).getByRole('menuitem', { name: 'Mark as read' }));
    await waitFor(() => expect(a.markGolfMessagesAsRead).toHaveBeenCalledTimes(2));
  });

  describe('Mark as unread is saved on the account (item 33)', () => {
    const rowOf = () => screen.findByRole('button', { name: /^(?!Actions for ).*Varsity team/ });
    const pick = async (user: ReturnType<typeof userEvent.setup>, row: HTMLElement, item: string) => {
      fireEvent.contextMenu(row, { clientX: 120, clientY: 120 });
      await user.click(within(screen.getByRole('menu', { name: 'Actions for Varsity team' })).getByRole('menuitem', { name: item }));
    };
    beforeEach(() => {
      localStorage.clear();
      live.convs.conversations = [{ ...team, unread_count: 0 }];
      a.getGolfMarkedUnread.mockResolvedValue({ success: true, supported: true, ids: [] });
      a.setGolfMarkedUnread.mockResolvedValue({ success: true, supported: true });
    });

    it('shows a mark made on another device', async () => {
      a.getGolfMarkedUnread.mockResolvedValue({ success: true, supported: true, ids: ['team'] });
      show();
      const row = await rowOf();
      await waitFor(() => expect(row.className).toMatch(/\bis-unread\b/));
    });

    it('saves a new mark to the account, and takes it off when the chat is read', async () => {
      const user = userEvent.setup();
      show();
      const row = await rowOf();
      await waitFor(() => expect(a.getGolfMarkedUnread).toHaveBeenCalled());
      await pick(user, row, 'Mark as unread');
      await waitFor(() => expect(a.setGolfMarkedUnread).toHaveBeenCalledWith('team', true));
      expect(row.className).toMatch(/\bis-unread\b/);
      expect(localStorage.getItem('ch.msg.unread.me')).toBeNull();
      await pick(user, row, 'Mark as read');
      await waitFor(() => expect(a.setGolfMarkedUnread).toHaveBeenLastCalledWith('team', false));
    });

    it('moves a mark this browser already held up to the account', async () => {
      localStorage.setItem('ch.msg.unread.me', JSON.stringify(['team']));
      show();
      await waitFor(() => expect(a.setGolfMarkedUnread).toHaveBeenCalledWith('team', true));
      await waitFor(() => expect(localStorage.getItem('ch.msg.unread.me')).toBeNull());
    });

    it('CH-7026 a mark that will not save says so and the row stays read', async () => {
      a.setGolfMarkedUnread.mockResolvedValue({ success: false });
      const user = userEvent.setup();
      show();
      const row = await rowOf();
      await waitFor(() => expect(a.getGolfMarkedUnread).toHaveBeenCalled());
      await pick(user, row, 'Mark as unread');
      await expectCode('CH-7026', /Couldn’t mark the conversation unread/);
      expect(row.className).not.toMatch(/\bis-unread\b/);
    });
  });

  it('CH-1902 the Messages progress notice ends when mute settles and its failure stays visible', async () => {
    // Only the timeouts are faked. A clock left five seconds ahead of the real one made motion, which times its frames
    // on it, crawl through every later exit in this file.
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      let finish!: (result: { success: boolean; error: string }) => void;
      a.setGolfConversationMute.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
      show();
      await openDetails(user);
      await user.click(await chooseMute(user));
      // The menu fades out for 160 ms before it picks (MOT-DET-3).
      await waitFor(() => expect(a.setGolfConversationMute).toHaveBeenCalledTimes(1));
      act(() => vi.advanceTimersByTime(5001));
      await expectCode('CH-1902', /Still saving/);
      await act(async () => finish({ success: false, error: 'nope' }));
      await expectCode('CH-7011', /Couldn’t mute the conversation/);
      await waitFor(() => expect(code('CH-1902')).toBeNull());
      expect(a.setGolfConversationMute).toHaveBeenCalledTimes(1);
      expect(code('CH-7011')).not.toBeNull();
      // D's mute action owns the success toast; a refused mute makes none.
      expect(screen.queryByText('Muted for 8 hours')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('MSG-604 a mute that lands says so once, in the menu\u2019s words', async () => {
    const user = userEvent.setup();
    a.setGolfConversationMute.mockResolvedValue({ success: true, data: { muted: true, until: '2026-10-19T02:00:00Z' } });
    show();
    await openDetails(user);
    await user.click(await chooseMute(user));
    expect(await screen.findByText('Muted for 8 hours')).toBeTruthy();
    expect(screen.getAllByText('Muted for 8 hours')).toHaveLength(1);
  });

  it('CH-7011 muting fails', async () => {
    const user = userEvent.setup();
    a.setGolfConversationMute.mockResolvedValue({ success: false, error: 'nope' });
    show();
    await openDetails(user);
    await user.click(await chooseMute(user));
    await expectCode('CH-7011', /Couldn’t mute the conversation/);
  });

  it('CH-1903 an action while offline is refused and nothing is sent', async () => {
    const user = userEvent.setup();
    show();
    await openDetails(user);
    const mute = await chooseMute(user);
    setOnline(false);
    await user.click(mute);
    await expectCode('CH-1903', /Couldn’t mute the conversation: you’re offline/);
    expect(a.setGolfConversationMute).not.toHaveBeenCalled();
  });
});

describe('Messages · reads that fail', () => {
  it('CH-7201 conversations do not load', async () => {
    const user = userEvent.setup();
    live.convs.conversations = [];
    live.convs.error = new Error('boom');
    show();
    await expectCode('CH-7201', /Conversations didn’t load/);
    await user.click(within(code('CH-7201') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(live.convs.refetch).toHaveBeenCalled();
  });

  it('CH-7202 a conversation does not load', async () => {
    live.msgs.messages = [];
    live.msgs.error = new Error('boom');
    show();
    await expectCode('CH-7202', /This conversation didn’t load/);
  });

  it('CH-7216 a conversation that fails to refresh keeps its messages and says they may be out of date', async () => {
    live.msgs.error = new Error('boom');
    show();
    await expectCode('CH-7216', /This conversation may be out of date/);
    expect(code('CH-7202')).toBeNull();
    expect(code('CH-7304')).toBeNull();
  });

  it('CH-7204 group members do not load, with Try again', async () => {
    const user = userEvent.setup();
    a.getGolfConversationParticipantIdentities.mockResolvedValueOnce({ error: 'boom' });
    show();
    await openDetails(user);
    await expectCode('CH-7204', /Members didn’t load/);
    await user.click(within(code('CH-7204') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(a.getGolfConversationParticipantIdentities).toHaveBeenCalledTimes(2));
  });

  it('CH-7205 the team list does not load in New message', async () => {
    const user = userEvent.setup();
    show({ ...data, directoryError: true, directory: [] });
    await user.click(screen.getAllByRole('button', { name: 'New message' })[0]!);
    await expectCode('CH-7205', /Your team list didn’t load/);
    await user.click(within(code('CH-7205') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-7208 the mute setting does not load, with Try again', async () => {
    const user = userEvent.setup();
    a.getGolfConversationMute.mockResolvedValueOnce({ success: false, error: 'boom' });
    show();
    await openDetails(user);
    await expectCode('CH-7208', /The mute setting didn’t load/);
  });

  it('CH-7212 a crash in the thread is contained; the rail stays', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    live.msgs.messages = [{ ...mine, created_at: 'not a date' }];
    show();
    await expectCode('CH-7212', /This conversation couldn’t be shown/);
    expect(screen.getByRole('complementary', { name: 'Conversations' })).toBeTruthy();
    quiet.mockRestore();
  });
});

describe('Messages · empty and loading', () => {
  it('CH-7301 CH-7305 no conversations, but an announcement: the rail and thread empties', async () => {
    live.convs.conversations = [];
    live.msgs.messages = [];
    a.getAnnouncementsWithMeta.mockResolvedValue({ success: true, data: [annRow] });
    show();
    await expectCode('CH-7301', /No conversations yet/);
    await expectCode('CH-7305', /Start your first conversation/);
    expect(code('CH-7309')).toBeNull();
  });

  it('CH-7304 a thread with no messages yet: one quiet line, and on desk the composer takes focus (#2958)', async () => {
    live.msgs.messages = [];
    show();
    await expectCode('CH-7304', /^No messages in Varsity team yet$/);
    await waitFor(() => expect(document.activeElement?.closest('.ch-ms-comp')).not.toBeNull());
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
  });

  it('CH-7304 the desk layout on a touch screen (an iPad held wide) leaves the empty composer alone: no keyboard uninvited (#2958)', async () => {
    live.msgs.messages = [];
    const desk = window.matchMedia;
    // Wide enough for the desk layout, with a coarse pointer: the on-screen keyboard is the only keyboard.
    window.matchMedia = ((q: string) => ({ ...desk(q), matches: /min-width/.test(q) || q === '(pointer: coarse)' })) as never;
    show();
    await expectCode('CH-7304', /^No messages in Varsity team yet$/);
    const box = screen.getByRole('textbox', { name: /Message Varsity team/ });
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).not.toBe(box);
    expect(document.activeElement?.closest('.ch-ms-comp')).toBeNull();
  });

  it('CH-7304 the phone thread with no messages yet does not focus its composer: no keyboard uninvited (#2958)', async () => {
    const user = userEvent.setup();
    live.msgs.messages = [];
    showPhone();
    await user.click(await screen.findByRole('button', { name: /^(?!Actions for ).*Varsity team/ }));
    const thread = await screen.findByRole('region', { name: /Varsity team/ });
    await expectCode('CH-7304', /^No messages in Varsity team yet$/);
    const box = within(thread).getByRole('textbox', { name: /Message Varsity team/ });
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).not.toBe(box);
    expect(document.activeElement?.closest('.ch-ms-comp')).toBeNull();
  });

  it('CH-7401 CH-7402 CH-7403 route, rail and thread loading', async () => {
    render(<MessagesSkeleton />);
    expect(code('CH-7401')!.getAttribute('aria-busy')).toBe('true');
    live.convs.conversations = [];
    live.convs.loading = true;
    show();
    await expectCode('CH-7402');
  });

  it('CH-7403 the thread is loading', async () => {
    live.msgs.messages = [];
    live.msgs.loading = true;
    show();
    await expectCode('CH-7403');
  });

  /** Every Web Animation the page starts, with the element it runs on. */
  const recordFades = () => {
    const runs: { el: Element; frames: Keyframe[]; opts: KeyframeAnimationOptions }[] = [];
    HTMLElement.prototype.animate = function (this: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) {
      runs.push({ el: this, frames, opts });
      return { cancel: () => {}, finish: () => {}, pause: () => {}, play: () => {}, finished: Promise.resolve(), onfinish: null };
    } as never;
    return runs;
  };
  const tree = () => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Messages data={data} />
        </div>
      </ToastProvider>
    </LazyMotion>
  );

  it('3.5 late content: the rail waits 150 ms before its skeleton, and the conversations that replace it fade in over 300 ms, opacity only', async () => {
    const runs = recordFades();
    live.convs.conversations = [];
    live.convs.loading = true;
    const view = render(tree());
    // 3.9: nothing new is drawn for the first 150 ms of a wait.
    expect(code('CH-7402')).toBeNull();
    await expectCode('CH-7402');
    live.convs.conversations = [team];
    live.convs.loading = false;
    view.rerender(tree());
    // Held at least 300 ms once shown, then the list takes its place.
    await waitFor(() => expect(code('CH-7402')).toBeNull(), { timeout: 1500 });
    const body = document.querySelector('.ch-ms-rail__body');
    const fade = runs.find((r) => r.el === body);
    expect(fade?.frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(fade?.opts.duration).toBe(300);
  });

  it('3.5 late content: messages that replace the thread skeleton fade in over 300 ms, opacity only', async () => {
    const runs = recordFades();
    live.msgs.messages = [];
    live.msgs.loading = true;
    const view = render(tree());
    await expectCode('CH-7403');
    live.msgs.messages = [mine];
    live.msgs.loading = false;
    view.rerender(tree());
    await waitFor(() => expect(code('CH-7403')).toBeNull());
    const fade = runs.find((r) => r.el.classList.contains('ch-ms-msgs') && JSON.stringify(r.frames) === JSON.stringify([{ opacity: 0 }, { opacity: 1 }]));
    expect(fade?.opts.duration).toBe(300);
    expect(fade?.frames.some((f) => 'transform' in f)).toBe(false);
  });
});

describe('Messages · validation, haptics, accessibility', () => {
  it('CH-7016 CH-7017 71401 71403 a message that did not send says so in the thread, fixed from its mark', async () => {
    const user = userEvent.setup();
    live.msgs.messages = [{ ...mine, id: 'f1', sendFailed: true, sendOutcome: 'refused' }, { ...mine, id: 'f2', content: 'Second', sendFailed: true, sendOutcome: 'unknown' }];
    show();
    await expectCode('CH-7016', /Not delivered/);
    await expectCode('CH-7017', /Couldn’t confirm it sent/);
    // MSG-3: the red mark beside the bubble opens the fixes; an unconfirmed send leads with checking the thread.
    await user.click(screen.getByRole('button', { name: /Couldn’t confirm this message sent\. Options/ }));
    const unsure = await screen.findByRole('menu', { name: 'Couldn’t confirm this message sent' });
    expect(within(unsure).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Check the thread', 'Try again', 'Delete message']);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /This message wasn’t delivered\. Options/ }));
    const refused = await screen.findByRole('menu', { name: 'This message wasn’t delivered' });
    await user.click(within(refused).getByRole('menuitem', { name: 'Try again' }));
    expect(live.msgs.retryMessage).toHaveBeenCalledWith('f1');
    // No "Sending again" toast: the bubble says Sending… itself.
    expect(screen.queryByText('Sending again')).toBeNull();
  });

  it('CH-1903 Try again while offline is refused with the shared notice and sends nothing', async () => {
    const user = userEvent.setup();
    live.msgs.messages = [{ ...mine, id: 'f1', sendFailed: true, sendOutcome: 'refused' }];
    show();
    await expectCode('CH-7016', /Not delivered/);
    setOnline(false);
    await user.click(screen.getByRole('button', { name: /This message wasn’t delivered\. Options/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Try again' }));
    await expectCode('CH-1903', /offline/);
    expect(live.msgs.retryMessage).not.toHaveBeenCalled();
    // One message, not "Sending again" ahead of the refusal (tab scout, 2026-12-03).
    expect(screen.queryByText('Sending again')).toBeNull();
  });

  it('CH-7004 Try again that fails again says so', async () => {
    const user = userEvent.setup();
    live.msgs.retryMessage.mockResolvedValueOnce(false);
    live.msgs.messages = [{ ...mine, id: 'f1', sendFailed: true, sendOutcome: 'refused' }];
    show();
    await expectCode('CH-7016', /Not delivered/);
    await user.click(screen.getByRole('button', { name: /This message wasn’t delivered\. Options/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Try again' }));
    await expectCode('CH-7004', /Couldn’t send the message/);
  });

  it('CH-7801 the composer is named for the conversation; failures in the thread are alerts', async () => {
    live.msgs.messages = [{ ...mine, id: 'f1', sendFailed: true, sendOutcome: 'refused' }];
    show();
    expect(await screen.findByRole('textbox', { name: 'Message Varsity team' })).toBeTruthy();
    await expectCode('CH-7016');
    expect(code('CH-7016')!.getAttribute('role')).toBe('alert');
  });

  it('CH-7701 a send that fails lands with the error pattern', async () => {
    const user = userEvent.setup();
    live.msgs.sendMessage.mockRejectedValueOnce(new Error('refused'));
    show();
    await user.type(await screen.findByRole('textbox', { name: /Message Varsity team/ }), 'Hi{Enter}');
    await waitFor(() => expect(hapticSpy).toHaveBeenCalledWith('error'));
    await act(async () => {});
  });
});

const player: ChMessagesData = { ...data, role: 'player', viewerUserId: 'me', viewerName: 'Jonah Okafor', viewerPlayerId: 'p-me' };
const annRow = { id: 'a1', title: 'Bus times', body: 'Bus leaves at 6:15.', urgency: 'normal', published_at: '2026-10-14T17:00:00Z', created_at: '2026-10-14T17:00:00Z', requires_acknowledgement: true, acknowledged_count: 0, total_recipients: 2, has_player_acknowledged: false, task_count: 1, completed_task_count: 0, document_count: 0 };
const annDetail = (title: unknown = 'Upload yardage book') => ({
  success: true,
  data: { id: 'a1', acknowledgements: [], recipients: [], documents: [], tasks: [{ task_id: 't1', task: { title, due_date: null }, assignments: [{ player_id: 'p-me', status: 'pending' }] }] },
});
// Announcements fold under the conversations: open the fold, then the announcement.
const openAnnouncement = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: /^Announcements/, expanded: false }));
  await user.click(screen.getByRole('button', { name: /^Bus times/ }));
};
const never = () => new Promise(() => {});

describe('Messages · more actions that fail', () => {
  it('CH-7101 CH-7006 a file of the wrong type is refused; a failed attachment send says so', async () => {
    const user = userEvent.setup({ applyAccept: false });
    live.files.sendMessageWithAttachments.mockResolvedValue({ success: false, error: 'nope' });
    show();
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, new File(['x'], 'setup.exe', { type: 'application/x-msdownload' }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await expectCode('CH-7101', /Can’t attach setup\.exe/);
    expect(live.files.sendMessageWithAttachments).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Remove setup.exe' }));
    await user.upload(input, new File(['x'], 'plan.pdf', { type: 'application/pdf' }));
    await user.click(screen.getByRole('button', { name: 'Send' }));
    await expectCode('CH-7006', /Couldn’t send the attachment/);
  });

  it('CH-7406 CH-7012 the details load behind the announcement; a failed acknowledgement says so', async () => {
    const user = userEvent.setup();
    a.getAnnouncementsWithMeta.mockResolvedValue({ success: true, data: [annRow] });
    a.getAnnouncementDetail.mockImplementation(never);
    a.acknowledgeAnnouncement.mockResolvedValue({ success: false, error: 'nope' });
    show(player);
    await openAnnouncement(user);
    await expectCode('CH-7406');
    // The announcement's own Acknowledge, not the inbox card's (MSG-2).
    await user.click(screen.getAllByRole('button', { name: 'Acknowledge' }).find((b) => !b.closest('[data-ch-ack-card]'))!);
    await expectCode('CH-7012', /Couldn’t send your acknowledgement/);
  });

  it('P007-A1 an announcement reads as a signed letter: team and date, the asks in words, the coach’s signature', async () => {
    const user = userEvent.setup();
    a.getAnnouncementsWithMeta.mockResolvedValue({ success: true, data: [{ ...annRow, urgency: 'urgent', created_by: 'c-maya' }] });
    a.getAnnouncementDetail.mockImplementation(never);
    show({ ...player, signers: { 'c-maya': { name: 'Maya Reyes', title: 'Head coach' } } });
    await openAnnouncement(user);
    const head = document.querySelector('.ch-ms-ann__head')!;
    expect(head.textContent).toMatch(/Wednesday, October 14/);
    expect(head.textContent).toMatch(/Urgent · please acknowledge/);
    expect(document.querySelector('.ch-ms-ann__sig')!.textContent).toBe('Maya ReyesHead coach');
    // No chips: the asks are words.
    expect(document.querySelector('.ch-ms-ann .ch-badge')).toBeNull();
    // The list row says it too: the same amber mark and the word, not a different icon on each surface.
    const row = document.querySelector('.ch-ms-row.is-ann')!;
    expect(row.querySelector('.ch-ms-grp.is-urgent svg.lucide-triangle-alert')).not.toBeNull();
    expect(row.querySelector('.ch-ms-row__bot em.is-urgent')!.textContent).toBe('Urgent · ');
  });

  it('Message beside a player who hasn’t acknowledged opens their conversation over the announcement', async () => {
    const user = userEvent.setup();
    live.convs.conversations = [team, { id: 'dm', title: null, participant_ids: ['me', 'jonah'], participant_count: 2, unread_count: 0, other_participant: { id: 'jonah', name: 'Jonah Okafor' }, last_message: { content: 'See you at 6', created_at: '2026-10-14T17:00:00Z', sender_id: 'jonah' }, creator_id: 'me' }];
    a.getAnnouncementsWithMeta.mockResolvedValue({ success: true, data: [{ ...annRow, requires_acknowledgement: true, acknowledged_count: 0, total_recipients: 2 }] });
    a.getAnnouncementDetail.mockResolvedValue(annDetail());
    show();
    await openAnnouncement(user);
    await user.click(await screen.findByRole('button', { name: 'Message Jonah Okafor' }));
    await screen.findByRole('textbox', { name: /Message Jonah$/ });
    expect(screen.queryByRole('region', { name: /^Announcement:/ })).toBeNull();
  });

  it('CH-7013 marking a task done fails', async () => {
    const user = userEvent.setup();
    a.getAnnouncementsWithMeta.mockResolvedValue({ success: true, data: [annRow] });
    a.getAnnouncementDetail.mockResolvedValue(annDetail());
    a.completeAnnouncementTask.mockResolvedValue({ success: false, error: 'nope' });
    show(player);
    await openAnnouncement(user);
    await user.click(await screen.findByRole('button', { name: 'Mark done' }));
    await expectCode('CH-7013', /Couldn’t mark the task done/);
  });

  it('CH-7015 an open conversation that disappears says so', async () => {
    const tree = () => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <Messages data={data} />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
    const view = render(tree());
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    live.convs.conversations = [{ ...team, id: 'other', title: 'Travel' }];
    view.rerender(tree());
    await expectCode('CH-7015', /That conversation isn’t available/);
  });
});

describe('Messages · more reads that fail', () => {
  it('CH-7206 announcements do not load, with Try again', async () => {
    const user = userEvent.setup();
    a.getAnnouncementsWithMeta.mockResolvedValue({ success: false, error: 'boom' });
    show();
    await expectCode('CH-7206', /Announcements didn’t load/);
    await user.click(within(code('CH-7206') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(a.getAnnouncementsWithMeta).toHaveBeenCalledTimes(2));
  });

  it('CH-7207 an announcement’s details do not load, with Try again', async () => {
    const user = userEvent.setup();
    a.getAnnouncementsWithMeta.mockResolvedValue({ success: true, data: [annRow] });
    a.getAnnouncementDetail.mockResolvedValue({ success: false, error: 'boom' });
    show(player);
    await openAnnouncement(user);
    await expectCode('CH-7207', /The details didn’t load/);
    await user.click(within(code('CH-7207') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(a.getAnnouncementDetail).toHaveBeenCalledTimes(2));
  });

  it('CH-7408 CH-7209 attachments load in place; a failed tile tries again when tapped', async () => {
    const user = userEvent.setup();
    live.msgs.messages = [{ ...mine, has_attachments: true }];
    a.getGolfMessageAttachments.mockImplementationOnce(never).mockResolvedValue({ error: 'boom' });
    const view = show();
    await expectCode('CH-7408');
    // The tile is drawn before its read goes out: this visit has to be the one that never hears back.
    await waitFor(() => expect(a.getGolfMessageAttachments).toHaveBeenCalledTimes(1));
    view.unmount();
    show();
    await expectCode('CH-7209', /Attachment didn’t load/);
    await user.click(code('CH-7209') as HTMLElement);
    await waitFor(() => expect(a.getGolfMessageAttachments).toHaveBeenCalledTimes(3));
  });

  it('CH-7210 a crash in the conversation list is contained', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    live.convs.conversations = [{ ...team, last_message: { ...team.last_message, created_at: 'not a date' } }];
    show();
    await expectCode('CH-7210', /Your conversations couldn’t be shown/);
    quiet.mockRestore();
  });

  it('CH-7211 a crash in an announcement is contained', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    a.getAnnouncementsWithMeta.mockResolvedValue({ success: true, data: [annRow] });
    a.getAnnouncementDetail.mockResolvedValue(annDetail({}));
    show(player);
    await openAnnouncement(user);
    await expectCode('CH-7211', /This announcement couldn’t be shown/);
    expect(screen.getByRole('complementary', { name: 'Conversations' })).toBeTruthy();
    quiet.mockRestore();
  });

});

describe('messages-02: the list of blocked people can’t be read, and this device has none', () => {
  beforeEach(() => {
    localStorage.clear();
    a.getGolfMessageSafety.mockResolvedValue({ success: false, error: 'down' });
  });

  it('the inbox line shows nobody else’s words, and still shows your own', async () => {
    live.convs.conversations = [{ ...team, last_message: { content: 'their words', created_at: '2026-10-14T18:00:00Z', sender_id: 'eli' } }, { ...team, id: 'team2', title: 'Travel five', last_message: { content: 'my own words', created_at: '2026-10-14T17:00:00Z', sender_id: 'me' } }];
    show();
    expect((await screen.findAllByText(/Message not shown yet/)).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain('my own words');
    expect(document.body.textContent).not.toContain('their words');
  });

  it('CH-7203 message search says it didn’t load, and shows no hit', async () => {
    const user = userEvent.setup();
    a.searchGolfMessages.mockResolvedValue({ results: [{ messageId: 'h1', conversationId: 'team', conversationName: 'Varsity team', senderId: 'eli', senderName: 'Eli Brandt', content: 'their bus words', createdAt: '2026-10-14T18:00:00Z' }] });
    show();
    await user.type(screen.getByRole('searchbox', { name: /Search conversations and messages/ }), 'bus');
    await expectCode('CH-7203', /blocked list hasn’t loaded/);
    expect(document.body.textContent).not.toContain('their bus words');
  });
});

describe('Messages · more loading', () => {
  it('CH-7404 message search is running', async () => {
    const user = userEvent.setup();
    a.searchGolfMessages.mockImplementation(never);
    show();
    await user.type(screen.getByRole('searchbox', { name: /Search conversations and messages/ }), 'bus');
    await expectCode('CH-7404');
  });

  it('CH-7405 CH-7407 members and the mute setting are loading', async () => {
    const user = userEvent.setup();
    a.getGolfConversationParticipantIdentities.mockImplementation(never);
    a.getGolfConversationMute.mockImplementation(never);
    show();
    await openDetails(user);
    await expectCode('CH-7405');
    await expectCode('CH-7407');
  });
});

const nora = { userId: 'nora', name: 'Nora Castillo', avatarUrl: null, subtitle: 'Freshman', type: 'player' };
const deferred = <T,>() => {
  let resolve: (v: T) => void = () => {};
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

describe('Messages · group members (D-45, D-47)', () => {
  describe('rename and hand over (item 37)', () => {
    const dan = { userId: 'dan', name: 'Dan Whitfield', role: 'coach' as const, subtitle: 'Assistant coach', playerId: null };
    const members = [
      { conversationId: 'team', userId: 'me', name: 'Maya Reyes', subtitle: 'Head coach', avatar: null, type: 'coach' },
      { conversationId: 'team', userId: 'dan', name: 'Dan Whitfield', subtitle: 'Assistant coach', avatar: null, type: 'coach' },
      { conversationId: 'team', userId: 'eli', name: 'Eli Brandt', subtitle: 'Junior', avatar: null, type: 'player' },
    ];
    const staff: ChMessagesData = { ...data, directory: [...data.directory, dan] };
    beforeEach(() => {
      a.canManageGolfGroups.mockResolvedValue(true);
      a.getGolfConversationParticipantIdentities.mockResolvedValue({ participants: members });
    });

    it('CH-7038 a coach renames the group; a refusal keeps the sheet and says why', async () => {
      const user = userEvent.setup();
      a.renameGolfGroup.mockResolvedValueOnce({ error: 'Only a coach in this group can do that.' }).mockResolvedValueOnce({ success: true });
      show(staff);
      await openDetails(user);
      await user.click(await screen.findByRole('button', { name: 'Rename group' }));
      const sheet = await screen.findByRole('dialog', { name: 'Rename group' });
      // Not inside the profile header, which would hand the sheet its centred text and large avatar.
      expect(sheet.closest('.ch-msd-hero, .ch-msp-prof')).toBeNull();
      const box = within(sheet).getByLabelText('Group name') as HTMLInputElement;
      expect(box.value).toBe('Varsity team');
      await user.clear(box);
      await user.type(box, 'Travel five');
      await user.click(within(sheet).getByRole('button', { name: 'Save' }));
      await expectCode('CH-7038', /Couldn’t rename the group/);
      expect(screen.getByRole('dialog', { name: 'Rename group' })).toBeTruthy();
      await user.click(within(sheet).getByRole('button', { name: 'Save' }));
      expect(await screen.findByText('Group renamed')).toBeTruthy();
      expect(a.renameGolfGroup).toHaveBeenLastCalledWith('team', 'Travel five');
    });

    it('CH-7039 the maker hands the group to a coach in it, after a confirm', async () => {
      const user = userEvent.setup();
      a.handOverGolfGroup.mockResolvedValueOnce({ error: 'nope' }).mockResolvedValueOnce({ success: true });
      show(staff);
      await openDetails(user);
      await user.click(await screen.findByRole('button', { name: 'Hand over group' }));
      const sheet = await screen.findByRole('dialog', { name: 'Hand over Varsity team' });
      // Coaches in the group only, never yourself or a player.
      expect(within(sheet).queryByRole('button', { name: /Eli|Maya/ })).toBeNull();
      await user.click(within(sheet).getByRole('button', { name: 'Choose Dan Whitfield' }));
      expect(a.handOverGolfGroup).not.toHaveBeenCalled();
      await user.click(within(sheet).getByRole('button', { name: 'Hand over to Dan' }));
      await expectCode('CH-7039', /Couldn’t hand over the group/);
      await user.click(within(sheet).getByRole('button', { name: 'Hand over to Dan' }));
      expect(await screen.findByText('Dan now manages this group')).toBeTruthy();
      expect(a.handOverGolfGroup).toHaveBeenLastCalledWith('team', 'dan');
    });

    it('a player is offered neither, and a coach who did not make it can only rename', async () => {
      const user = userEvent.setup();
      live.convs.conversations = [{ ...team, creator_id: 'dan' }];
      show(staff);
      await openDetails(user);
      expect(await screen.findByRole('button', { name: 'Rename group' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Hand over group' })).toBeNull();
      cleanup();
      show({ ...staff, role: 'player', viewerPlayerId: 'p-me' });
      await openDetails(user);
      await screen.findByRole('region', { name: 'Members' });
      expect(screen.queryByRole('button', { name: 'Rename group' })).toBeNull();
    });

    it('offers nothing until the database can do it', async () => {
      a.canManageGolfGroups.mockResolvedValue(false);
      const user = userEvent.setup();
      show(staff);
      await openDetails(user);
      await screen.findByRole('region', { name: 'Members' });
      await waitFor(() => expect(a.canManageGolfGroups).toHaveBeenCalled());
      expect(screen.queryByRole('button', { name: 'Rename group' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Hand over group' })).toBeNull();
    });
  });

  describe('people who left the team and came back (item 39)', () => {
    it('the maker is offered to add them back, and only those who are back', async () => {
      const user = userEvent.setup();
      a.getGolfDepartedMembers.mockResolvedValue(['nora', 'gone-for-good']);
      a.getGolfGroupAddCandidates.mockResolvedValue({ candidates: [nora] });
      a.addGolfGroupMember.mockResolvedValue({ success: true });
      show();
      await openDetails(user);
      expect(await screen.findByText('Nora Castillo left the team and is back.')).toBeTruthy();
      expect(a.getGolfDepartedMembers).toHaveBeenCalledWith('team');
      await user.click(screen.getByRole('button', { name: 'Add Nora Castillo back' }));
      await waitFor(() => expect(screen.queryByText('Nora Castillo left the team and is back.')).toBeNull());
      expect(a.addGolfGroupMember).toHaveBeenCalledWith('team', 'nora', { shareLast: false });
    });

    it('asks nothing when the viewer did not make the group', async () => {
      const user = userEvent.setup();
      live.convs.conversations = [{ ...team, creator_id: 'eli' }];
      show();
      await openDetails(user);
      await screen.findByRole('region', { name: 'Members' });
      expect(a.getGolfDepartedMembers).not.toHaveBeenCalled();
    });
  });

  it('CH-7410 CH-7215 CH-7307 the Add sheet loads, fails with Try again, and says when everyone is in', async () => {
    const user = userEvent.setup();
    const first = deferred<{ error: string }>();
    a.getGolfGroupAddCandidates.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ candidates: [] });
    show();
    await openDetails(user);
    await user.click(await screen.findByRole('button', { name: /^Add$/ }));
    await expectCode('CH-7410');
    first.resolve({ error: 'nope' });
    await expectCode('CH-7215', /team list didn’t load/);
    await user.click(within(code('CH-7215') as HTMLElement).getByRole('button', { name: /Try again/ }));
    await expectCode('CH-7307', /Everyone on the team is already in this group/);
  });

  it('CH-7018 70902 adding someone who cannot be added says so; a success names them', async () => {
    const user = userEvent.setup();
    a.getGolfGroupAddCandidates.mockResolvedValue({ candidates: [nora] });
    a.addGolfGroupMember.mockResolvedValueOnce({ error: 'nope' }).mockResolvedValueOnce({ success: true });
    show();
    await openDetails(user);
    await user.click(await screen.findByRole('button', { name: /^Add$/ }));
    await user.click(await screen.findByRole('button', { name: 'Add Nora Castillo' }));
    await expectCode('CH-7018', /Couldn’t add Nora/);
    await user.click(screen.getByRole('button', { name: 'Add Nora Castillo' }));
    expect(await screen.findByText(/Added Nora to Varsity team/)).toBeTruthy();
    expect(a.addGolfGroupMember).toHaveBeenLastCalledWith('team', 'nora', { shareLast: false });
  });

  it('messages-11: a new person starts from now; the coach can share the last 25 messages', async () => {
    const user = userEvent.setup();
    a.getGolfGroupAddCandidates.mockResolvedValue({ candidates: [nora], mayShareLast: true });
    a.addGolfGroupMember.mockResolvedValue({ success: true });
    show();
    await openDetails(user);
    await user.click(await screen.findByRole('button', { name: /^Add$/ }));
    const share = await screen.findByRole('checkbox', { name: /Share the last 25 messages/ });
    expect(share).not.toBeChecked();
    await user.click(share);
    await user.click(screen.getByRole('button', { name: 'Add Nora Castillo' }));
    await waitFor(() => expect(a.addGolfGroupMember).toHaveBeenLastCalledWith('team', 'nora', { shareLast: true }));
  });

  it('messages-11: no choice is offered before the database can keep it', async () => {
    const user = userEvent.setup();
    a.getGolfGroupAddCandidates.mockResolvedValue({ candidates: [nora], mayShareLast: false });
    show();
    await openDetails(user);
    await user.click(await screen.findByRole('button', { name: /^Add$/ }));
    await screen.findByRole('button', { name: 'Add Nora Castillo' });
    expect(screen.queryByRole('checkbox', { name: /Share the last 25/ })).toBeNull();
  });

  it('messages-16: nobody is removed from the Team Channel by hand', async () => {
    const user = userEvent.setup();
    live.convs.conversations = [{ ...team, is_team_channel: true }];
    a.getGolfConversationParticipantIdentities.mockResolvedValue({ participants: [{ conversationId: 'team', userId: 'eli', name: 'Eli Brandt', subtitle: 'Junior', avatar: null, type: 'player' }] });
    show();
    await openDetails(user);
    expect((await screen.findAllByText('Eli Brandt')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
  });

});

describe('Messages · phone', () => {
  const openThread = async (user: User) => {
    // A thread popped by Back is still on screen until its exit settles, slower on a loaded runner.
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^(?!Actions for ).*Varsity team/ })).toHaveLength(1), { timeout: 5000 });
    await user.click(screen.getByRole('button', { name: /^(?!Actions for ).*Varsity team/ }));
    return screen.findByRole('region', { name: /Varsity team/ });
  };

  // The nightly motion gate (messages-stress, from 2026-11-26): a thread whose messages were already loaded opened at its
  // oldest message and stayed there, and its Jump to latest slid in. The screen's content renders a frame after the
  // screen (POP-02), and the thread's hooks, run with the screen, never found its scroller.
  it('phone: a thread whose messages are already loaded opens at its newest message', async () => {
    // jsdom has no layout: the thread's scroller holds 2000 px of messages in a 500 px view.
    const box = (size: number) => function (this: Element) { return this.classList.contains('ch-ms-scroll') ? size : 0; };
    const content = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(box(2000));
    const view = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(box(500));
    try {
      const user = userEvent.setup();
      showPhone();
      const thread = await openThread(user);
      const scroller = thread.querySelector<HTMLElement>('.ch-ms-scroll')!;
      await waitFor(() => expect(scroller.scrollTop).toBeGreaterThanOrEqual(1500));
    } finally {
      content.mockRestore();
      view.mockRestore();
    }
  });

  it('72001 phone Return adds a line; tapping Send sends the complete text', async () => {
    const user = userEvent.setup();
    showPhone();
    const thread = await openThread(user);
    const box = within(thread).getByRole('textbox', { name: /Message Varsity team/ }) as HTMLTextAreaElement;
    await user.type(box, 'Bus at 6{Enter}Bring water');
    expect(box.value).toBe('Bus at 6\nBring water');
    expect(box.getAttribute('enterkeyhint')).toBe('enter');
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
    await user.click(within(thread).getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(live.msgs.sendMessage).toHaveBeenCalledWith('Bus at 6\nBring water'));
  });

  it('72001 a bordered six-line phone editor fits its content and longer drafts retain the cap', async () => {
    const user = userEvent.setup();
    showPhone();
    const thread = await openThread(user);
    const box = within(thread).getByRole('textbox', { name: /Message Varsity team/ }) as HTMLTextAreaElement;
    // JSDOM has no layout: reproduce WebKit's measured content and border box.
    box.style.cssText = 'max-height:144px;box-sizing:border-box;border:3px solid transparent';
    const contentHeight = vi.spyOn(box, 'scrollHeight', 'get').mockReturnValue(138);
    const sixLines = 'Travel plan\nBreakfast at six\nMeet at the field house\nBring pairings\nRain gear\nThanks, coach';
    fireEvent.change(box, { target: { value: sixLines } });
    expect(box.style.height).toBe('144px');
    expect(box.value).toBe(sixLines);
    contentHeight.mockReturnValue(158);
    fireEvent.change(box, { target: { value: `${sixLines}\nOne more detail` } });
    expect(box.style.height).toBe('144px');
    expect(box.value).toContain('One more detail');
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
    contentHeight.mockRestore();
  });

  it('72002 horizontal reply gesture respects vertical scrolling and the shell back edge', async () => {
    const user = userEvent.setup();
    showPhone();
    const thread = await openThread(user);
    const stack = (await within(thread).findByText('Bus at 6:15', { selector: '.ch-ms-bub' })).closest('.ch-ms-msg__stack') as HTMLElement;
    const gesture = (x: number, y: number, endX: number, endY: number) => {
      fireEvent.pointerDown(stack, { clientX: x, clientY: y });
      fireEvent.pointerMove(stack, { clientX: endX, clientY: endY });
      fireEvent.pointerUp(stack, { clientX: endX, clientY: endY });
    };
    // MouseEvent preserves pointer coordinates in jsdom, where PointerEvent is absent.
    const original = window.PointerEvent;
    window.PointerEvent = MouseEvent as typeof PointerEvent;
    try {
      gesture(80, 80, 145, 130);
      expect(within(thread).queryByRole('button', { name: 'Cancel reply' })).toBeNull();
      gesture(12, 80, 100, 80);
      expect(within(thread).queryByRole('button', { name: 'Cancel reply' })).toBeNull();
      gesture(80, 80, 145, 85);
      expect(within(thread).getByRole('button', { name: 'Cancel reply' })).toBeTruthy();
    } finally { window.PointerEvent = original; }
  });

  it('72002 loaded, deleted and unavailable reply parents are distinguished without invented context', async () => {
    live.msgs.messages = [mine, { ...mine, id: 'm2', content: 'Yes coach', sender_id: 'jonah', reply_to_id: 'm1' }, { ...mine, id: 'm3', content: 'Later', reply_to_id: 'not-loaded' }, { ...mine, id: 'gone', content: 'Private text', is_deleted: true }, { ...mine, id: 'm4', content: 'Acknowledged', reply_to_id: 'gone' }];
    const user = userEvent.setup();
    showPhone();
    const thread = await openThread(user);
    expect(within(thread).getByLabelText('Reply to Reply').textContent).toContain('Original message unavailable');
    const quotes = within(thread).getAllByLabelText('Reply to You');
    expect(quotes.some((quote) => quote.textContent?.includes('Bus at 6:15'))).toBe(true);
    expect(quotes.some((quote) => quote.textContent?.includes('Message deleted'))).toBe(true);
    expect(quotes.some((quote) => quote.textContent?.includes('Private text'))).toBe(false);
  });

  it('CH-7023 after reload a pending request shows stored filenames and retries its identity; offline cannot unlock a plain send', async () => {
    const user = userEvent.setup();
    new DraftStore(data.viewerUserId).set('team', 'Later ordinary draft');
    live.files.getPendingAttachmentSend.mockResolvedValue({ clientMessageId: 'same-request-id', content: 'Original request text', replyToId: 'm1', attachments: [{ fileName: 'plan.pdf' }] });
    showPhone();
    const thread = await openThread(user);
    const retry = await within(thread).findByRole('button', { name: 'Retry send' });
    const box = within(thread).getByRole('textbox', { name: /Message Varsity team/ }) as HTMLTextAreaElement;
    expect(box.value).toBe('Original request text');
    expect(box.readOnly).toBe(true);
    expect(within(thread).getByLabelText('Pending attachments').textContent).toContain('plan.pdf');
    expect((within(thread).getByRole('button', { name: 'Cancel reply' }) as HTMLButtonElement).disabled).toBe(true);
    setOnline(false);
    await user.click(retry);
    await expectCode('CH-1903', /offline/);
    expect(box.value).toBe('Original request text');
    expect(box.readOnly).toBe(true);
    expect(live.files.retryPendingAttachmentSend).not.toHaveBeenCalled();
    expect(live.files.sendMessageWithAttachments).not.toHaveBeenCalled();
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
    setOnline(true);
    let confirm!: (result: { success: boolean }) => void;
    live.files.retryPendingAttachmentSend.mockImplementationOnce(() => new Promise((resolve) => { confirm = resolve; }));
    await user.click(retry);
    await waitFor(() => expect(live.files.retryPendingAttachmentSend).toHaveBeenCalledWith('team'));
    expect(new DraftStore(data.viewerUserId).get('team')).toBe('Later ordinary draft');
    await act(async () => { confirm({ success: true }); });
    await waitFor(() => expect(box.readOnly).toBe(false));
    expect(box.value).toBe('Later ordinary draft');
    expect(within(thread).queryByLabelText('Pending attachments')).toBeNull();
    expect(live.files.sendMessageWithAttachments).not.toHaveBeenCalled();
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
  });

  it('72002 leaving a phone thread clears reply intent while preserving its text draft', async () => {
    const user = userEvent.setup();
    showPhone();
    const thread = await openThread(user);
    await user.click(within(thread).getByRole('button', { name: 'Message actions' }));
    await user.click(within(code('CH-7604') as HTMLElement).getByRole('menuitem', { name: 'Reply' }));
    await user.type(within(thread).getByRole('textbox', { name: /Message Varsity team/ }), 'Half written');
    await user.click(within(thread).getByRole('button', { name: 'Back to Messages' }));
    const reopened = await openThread(user);
    expect((within(reopened).getByRole('textbox', { name: /Message Varsity team/ }) as HTMLTextAreaElement).value).toBe('Half written');
    expect(within(reopened).queryByRole('button', { name: 'Cancel reply' })).toBeNull();
  });


  it('reply quotes respond immediately when Clubhouse Animations is switched off and back on', async () => {
    function AnimationPreference() {
      const { showAnimations, updatePreferences } = useAppearancePreferences();
      return <button type="button" onClick={() => updatePreferences({ showAnimations: !showAnimations })}>
        {showAnimations ? 'Switch animations off' : 'Switch animations on'}
      </button>;
    }
    const user = userEvent.setup();
    live.msgs.messages = [mine, { ...mine, id: 'm2', content: 'Follow up', reply_to_id: 'm1' }];
    render(<AnimationPreference />);
    showPhone();
    const thread = await openThread(user);
    const scroll = vi.fn();
    document.getElementById('ch-ms-message-m1')!.scrollIntoView = scroll;
    const quote = within(thread).getByRole('button', { name: 'Reply to You' });
    try {
      await user.click(quote);
      expect(scroll).toHaveBeenLastCalledWith({ block: 'center', behavior: 'smooth' });
      await user.click(screen.getByRole('button', { name: 'Switch animations off' }));
      await user.click(quote);
      expect(scroll).toHaveBeenLastCalledWith({ block: 'center', behavior: 'instant' });
      await user.click(screen.getByRole('button', { name: 'Switch animations on' }));
      await user.click(quote);
      expect(scroll).toHaveBeenLastCalledWith({ block: 'center', behavior: 'smooth' });
    } finally {
      const restore = screen.queryByRole('button', { name: 'Switch animations on' });
      if (restore) await user.click(restore);
    }
  });

  it('CH-7309 the phone with nothing at all yet is the first-run empty alone: no search or filter chips over nothing', async () => {
    live.convs.conversations = [];
    live.msgs.messages = [];
    showPhone();
    await expectCode('CH-7309', /No conversations yet/);
    expect(screen.queryByRole('searchbox', { name: /Search conversations and messages/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Filter conversations' })).toBeNull();
  });

  it('CH-7409 CH-7306 CH-7214 Details files load, say when there are none, and fail with Try again', async () => {
    const user = userEvent.setup();
    const first = deferred<{ files: [] }>();
    a.getGolfConversationFiles.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ error: 'nope' }).mockResolvedValue({ files: [] });
    const { unmount } = showPhone();
    const thread = await openThread(user);
    await user.click(within(thread).getByRole('button', { name: 'Details' }));
    await expectCode('CH-7409');
    first.resolve({ files: [] });
    await expectCode('CH-7306', /No files shared yet/);
    unmount();
    showPhone();
    const again = await openThread(user);
    await user.click(within(again).getByRole('button', { name: 'Details' }));
    await expectCode('CH-7214', /Files didn’t load/);
    await user.click(within(code('CH-7214') as HTMLElement).getByRole('button', { name: /Try again/ }));
    await expectCode('CH-7306');
  });

  it('CH-7021 a shared file that will not open says so', async () => {
    const user = userEvent.setup();
    a.getGolfConversationFiles.mockResolvedValue({ files: [{ id: 'f1', messageId: 'm1', fileName: 'Room list.pdf', mimeType: 'application/pdf', fileSize: 49152, sentAt: '2026-10-14T15:02:00Z', senderId: 'me' }] });
    a.getGolfMessageAttachments.mockResolvedValue({ attachments: [] });
    showPhone();
    const thread = await openThread(user);
    await user.click(within(thread).getByRole('button', { name: 'Details' }));
    await user.click(await screen.findByRole('button', { name: /Room list\.pdf/ }));
    await expectCode('CH-7021', /Couldn’t open Room list\.pdf/);
    expect(a.getGolfMessageAttachments).toHaveBeenCalledWith('m1');
  });

});

describe('Messages · desktop Schedule and shared files (clickables 10, 13)', () => {
  const dm = { id: 'dm', title: null, participant_ids: ['me', 'jonah'], participant_count: 2, unread_count: 0, other_participant: { id: 'jonah', name: 'Jonah Okafor' }, last_message: { content: 'See you at 6', created_at: '2026-10-14T17:00:00Z', sender_id: 'jonah' }, creator_id: 'me' };
  const dmCoach = { ...dm, id: 'dm-dana', participant_ids: ['me', 'dana'], other_participant: { id: 'dana', name: 'Dana Cole' }, last_message: { content: 'Bay 4', created_at: '2026-10-14T16:00:00Z', sender_id: 'dana' } };
  const dana = { userId: 'dana', name: 'Dana Cole', role: 'coach' as const, subtitle: 'Assistant coach', playerId: null };
  const roomList = { id: 'f1', messageId: 'm1', fileName: 'Room list.pdf', mimeType: 'application/pdf', fileSize: 49152, sentAt: '2026-10-14T15:02:00Z', senderId: 'me' };

  it('the thread header Schedule opens Calendar’s New event: a group invites nobody, a player thread invites that player, a coach thread nobody', async () => {
    const user = userEvent.setup();
    live.convs.conversations = [team, dm, dmCoach];
    show({ ...data, directory: [...data.directory, dana] });
    const schedule = async () => (await screen.findByRole('link', { name: 'Schedule' })).getAttribute('href');
    // The team thread is the newest and opens first.
    expect(await schedule()).toBe('/golf/dashboard/calendar?new=1');
    await user.click(screen.getAllByRole('button', { name: /^(?!Actions for ).*Jonah Okafor/ })[0]!);
    await screen.findByRole('textbox', { name: /Message Jonah$/ });
    expect(await schedule()).toBe('/golf/dashboard/calendar?new=1&with=p-jonah');
    await user.click(screen.getAllByRole('button', { name: /Dana Cole/ })[0]!);
    await screen.findByRole('textbox', { name: /Message Dana$/ });
    expect(await schedule()).toBe('/golf/dashboard/calendar?new=1');
    expect(screen.getByRole('link', { name: 'Schedule' })).not.toHaveAttribute('title'); // its tip is the Tooltip's, not a second native one
  });

  it('a player has no Schedule link in a thread header', async () => {
    live.convs.conversations = [team, dm];
    show({ ...data, role: 'player', viewerPlayerId: 'p-me' });
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    expect(screen.queryByRole('link', { name: 'Schedule' })).toBeNull();
  });

  it('CH-7409 CH-7306 CH-7214 Details files load, say when there are none, and fail with Try again', async () => {
    const user = userEvent.setup();
    const first = deferred<{ files: [] }>();
    a.getGolfConversationFiles.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ error: 'nope' }).mockResolvedValue({ files: [] });
    const { unmount } = show();
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    await openDetails(user);
    await expectCode('CH-7409');
    first.resolve({ files: [] });
    await expectCode('CH-7306', /No files shared yet/);
    unmount();
    show();
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    await openDetails(user);
    await expectCode('CH-7214', /Files didn’t load/);
    await user.click(within(code('CH-7214') as HTMLElement).getByRole('button', { name: /Try again/ }));
    await expectCode('CH-7306');
    expect(a.getGolfConversationFiles).toHaveBeenCalledTimes(3);
  });

  it('Details lists a conversation’s files with kind, size and day, and a file opens through its message', async () => {
    const user = userEvent.setup();
    const tab = { opener: {} as unknown, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockImplementation(() => tab as unknown as Window);
    a.getGolfConversationFiles.mockResolvedValue({ files: [roomList] });
    a.getGolfMessageAttachments.mockResolvedValue({ attachments: [{ id: 'f1', fileName: 'Room list.pdf', fileSize: 49152, mimeType: 'application/pdf', url: 'https://files.example/room-list.pdf' }] });
    show();
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    await openDetails(user);
    const row = await screen.findByRole('button', { name: /Room list\.pdf/ });
    expect(row.textContent).toMatch(/PDF · 48 KB · Today/);
    expect(a.getGolfConversationFiles).toHaveBeenCalledWith('team');
    await user.click(row);
    // The tab opens inside the tap, or iPhone Safari blocks it; the signed address fills it in.
    expect(open).toHaveBeenCalledWith('about:blank', '_blank');
    await waitFor(() => expect(tab.location.href).toBe('https://files.example/room-list.pdf'));
    expect(tab.opener).toBeNull();
    expect(a.getGolfMessageAttachments).toHaveBeenCalledWith('m1');
    open.mockRestore();
  });

  it('CH-7021 a shared file that will not open says so', async () => {
    const user = userEvent.setup();
    a.getGolfConversationFiles.mockResolvedValue({ files: [roomList] });
    a.getGolfMessageAttachments.mockResolvedValue({ attachments: [] });
    show();
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    await openDetails(user);
    await user.click(await screen.findByRole('button', { name: /Room list\.pdf/ }));
    await expectCode('CH-7021', /Couldn’t open Room list\.pdf/);
  });
});

describe('Messages · behaviour contracts (P007, docs/clubhouse/pages/P007-messages/CONTRACT.md)', () => {
  const dm = { id: 'dm', title: null, participant_ids: ['me', 'jonah'], participant_count: 2, unread_count: 0, other_participant: { id: 'jonah', name: 'Jonah Okafor' }, last_message: { content: 'See you at 6', created_at: '2026-10-14T17:00:00Z', sender_id: 'jonah' }, creator_id: 'me' };

  it('70101 desktop opens the newest thread beside the rail without marking it read', async () => {
    live.msgs.markRead.mockClear();
    show();
    expect(await screen.findByRole('textbox', { name: /Message Varsity team/ })).toBeTruthy();
    expect(live.msgs.markRead).not.toHaveBeenCalled();
  });

  it('70102 a ?conversation= link opens that thread and cleans the address', async () => {
    live.convs.conversations = [team, dm];
    params.current = new URLSearchParams('conversation=dm');
    router.replace.mockClear();
    show();
    expect(await screen.findByRole('textbox', { name: /Message Jonah$/ })).toBeTruthy();
    expect(router.replace).toHaveBeenCalledWith('/golf/dashboard/messages', { scroll: false });
  });

  it('70102 a ?c= link is the short form of ?conversation= and opens the same thread, not the newest', async () => {
    live.convs.conversations = [team, dm];
    params.current = new URLSearchParams('c=dm');
    router.replace.mockClear();
    show();
    expect(await screen.findByRole('textbox', { name: /Message Jonah$/ })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: /Message Varsity team/ })).toBeNull();
    expect(router.replace).toHaveBeenCalledWith('/golf/dashboard/messages', { scroll: false });
  });

  it('a thread nobody has written in is not listed, and does not take the desktop’s opening; opened by link it stays listed', async () => {
    const blank = { id: 'blank', title: null, participant_ids: ['me', 'eli'], participant_count: 2, unread_count: 0, other_participant: { id: 'eli', name: 'Eli Brandt' }, last_message: null, creator_id: 'me' };
    live.convs.conversations = [blank, team];
    const { unmount } = show();
    expect(await screen.findByRole('textbox', { name: /Message Varsity team/ })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/No messages yet/);
    expect(screen.queryByRole('button', { name: /^(?!Actions for ).*Eli Brandt/ })).toBeNull();
    unmount();
    params.current = new URLSearchParams('conversation=blank');
    show();
    expect(await screen.findByRole('textbox', { name: /Message Eli$/ })).toBeTruthy();
    expect(document.querySelector('.ch-ms-rail')?.textContent).toMatch(/Eli Brandt/);
  });

  it('CH-7219 a group chat whose last message didn’t load stays listed with a neutral line, never "No messages yet"', async () => {
    const failed = { id: 'quals', title: 'Qualifier group', participant_ids: ['me', 'jonah', 'eli'], participant_count: 3, unread_count: 0, last_message: null, last_message_failed: true, creator_id: 'me' };
    live.convs.conversations = [team, failed];
    show();
    await screen.findByRole('textbox', { name: /Message/ });
    await expectCode('CH-7219', /^Last message didn’t load$/);
    const rail = document.querySelector('.ch-ms-rail')!;
    expect(rail.textContent).toMatch(/Qualifier group/);
    expect(rail.textContent).not.toMatch(/No messages yet/);
  });

  it('CH-7219 a thread with truly no messages, kept by a link, still says "No messages yet"', async () => {
    const blank = { id: 'blank', title: 'Qualifier group', participant_ids: ['me', 'jonah', 'eli'], participant_count: 3, unread_count: 0, last_message: null, creator_id: 'me' };
    live.convs.conversations = [blank, team];
    params.current = new URLSearchParams('conversation=blank');
    show();
    await screen.findByRole('textbox', { name: /Message/ });
    await waitFor(() => expect(document.querySelector('.ch-ms-rail')?.textContent).toMatch(/No messages yet/));
    expect(code('CH-7219')).toBeNull();
  });

  it('two groups with one title are told apart in the rail by their member counts; a lone title gets nothing', async () => {
    const grp = (id: string, n: number) => ({ id, title: '26-27 Group Chat', participant_ids: ['me', 'jonah', ...Array.from({ length: n - 2 }, (_, i) => `x${i}`)], participant_count: n, unread_count: 0, last_message: { content: 'Hi', created_at: '2026-10-14T17:00:00Z', sender_id: 'jonah' }, creator_id: 'jonah' });
    live.convs.conversations = [grp('g1', 11), grp('g2', 4), team];
    show();
    await screen.findByRole('textbox', { name: /Message/ });
    const rail = document.querySelector('.ch-ms-rail')!;
    expect([...rail.querySelectorAll('.ch-ms-row__hint')].map((h) => h.textContent?.trim())).toEqual(['· 11 members', '· 4 members']);
    expect(within(rail as HTMLElement).getByText('Varsity team').querySelector('.ch-ms-row__hint')).toBeNull();
  });

  it('A16 a ?compose=1 link (the palette’s New message) opens New message and cleans the address', async () => {
    live.convs.conversations = [team, dm];
    params.current = new URLSearchParams('compose=1');
    router.replace.mockClear();
    show();
    expect(await screen.findByRole('dialog', { name: 'New message' })).toBeTruthy();
    expect(router.replace).toHaveBeenCalledWith('/golf/dashboard/messages', { scroll: false });
  });

  it('70901 72001 Enter sends with the success haptic and no toast; Shift+Enter adds a line instead', async () => {
    const user = userEvent.setup();
    show();
    const box = (await screen.findByRole('textbox', { name: /Message Varsity team/ })) as HTMLTextAreaElement;
    await user.type(box, 'Bus at 6{Shift>}{Enter}{/Shift}Bring water');
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
    expect(box.value).toBe('Bus at 6\nBring water');
    await user.type(box, '{Enter}');
    await waitFor(() => expect(live.msgs.sendMessage).toHaveBeenCalledWith('Bus at 6\nBring water'));
    await waitFor(() => expect(hapticSpy).toHaveBeenCalledWith('success'));
    expect(box.value).toBe('');
    expect(document.querySelector('[data-ch-code^="CH-70"]')).toBeNull();
  });

  it('71202 an unsent draft survives switching to another thread and back', async () => {
    const user = userEvent.setup();
    live.convs.conversations = [team, dm];
    show();
    const box = await screen.findByRole('textbox', { name: /Message Varsity team/ });
    await user.type(box, 'Half-written note');
    await user.click(screen.getAllByRole('button', { name: /^(?!Actions for ).*Jonah Okafor/ })[0]!);
    const other = (await screen.findByRole('textbox', { name: /Message Jonah$/ })) as HTMLTextAreaElement;
    expect(other.value).toBe('');
    await user.click(screen.getAllByRole('button', { name: /^(?!Actions for ).*Varsity team/ })[0]!);
    expect(((await screen.findByRole('textbox', { name: /Message Varsity team/ })) as HTMLTextAreaElement).value).toBe('Half-written note');
  });

  it('CH-7605 the first thread opens in place; another settles in over it, the last leaving the accessibility tree at once', async () => {
    const user = userEvent.setup();
    live.convs.conversations = [team, dm];
    show();
    const leaving = () => document.querySelector('.ch-ms-pane .ch-swap__body[aria-hidden]');
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    expect(leaving()).toBeNull();
    await user.click(screen.getAllByRole('button', { name: /^(?!Actions for ).*Jonah Okafor/ })[0]!);
    await screen.findByRole('textbox', { name: /Message Jonah$/ });
    // Varsity team fades out behind Jonah's thread (jsdom never finishes the fade), hidden from assistive tech.
    expect(leaving()?.querySelector('[aria-label="Conversation with Varsity team"]')).not.toBeNull();
    expect(screen.queryByRole('region', { name: 'Conversation with Varsity team' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Conversation with Jonah Okafor' })).toBeTruthy();
  });

  it('72301 a failed change is reported with its messages surface before the toast', async () => {
    const { chReport } = await import('../lib/track');
    vi.mocked(chReport).mockClear();
    live.convs.conversations = [team];
    a.createGolfConversation.mockRejectedValueOnce(new Error('boom'));
    params.current = new URLSearchParams('player=p-jonah');
    show();
    await expectCode('CH-7002');
    expect(chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ surface: 'messages.startDirect' }));
  });
});

describe('Messages · no team', () => {
  it('CH-7308 a coach or player with no team gets the v2 page empty state', () => {
    const { unmount } = render(<MessagesNoTeam coach />);
    const el = code('CH-7308')!;
    expect(el.classList.contains('ch-es--page')).toBe(true);
    expect(within(el as HTMLElement).getByRole('heading', { level: 2, name: "You aren’t on a team yet" })).toBeTruthy();
    expect(within(el as HTMLElement).getByRole('link', { name: 'Open team settings' }).getAttribute('href')).toBe('/golf/dashboard/settings?section=team');
    unmount();
    // A player joins a team from Golf profile (CH-8302).
    render(<MessagesNoTeam coach={false} />);
    expect(screen.getByRole('link', { name: 'Open team settings' }).getAttribute('href')).toBe('/golf/dashboard/settings?section=golf');
  });

  it('a player a coach took off the team is told that, by name, where the chats were (MSG-C20)', () => {
    render(<MessagesNoTeam coach={false} left={{ teamName: 'Varsity Golf' }} />);
    expect(screen.getByText(/You’re no longer on Varsity Golf/)).toBeInTheDocument();
    expect(screen.getByText('You aren’t on a team right now')).toBeInTheDocument();
  });
});

describe('Messages · prefilled messages (D2-7: the coach presses Send)', () => {
  /** What an action elsewhere does: keeps the prefill in this tab's storage, and hands Messages only its key. */
  const stash = (p: { players: string[]; draft: string; title?: string }) => new URL(messagesPrefillHref(p)!, 'https://x.test').searchParams;
  afterEach(() => window.sessionStorage.clear());

  it('the URL carries only an opaque key: no draft, no group name, no player ids', () => {
    const href = messagesPrefillHref({ players: ['p-eli', 'p-jonah'], draft: 'Eli, how is the wrist after physio?', title: 'Injury check-in' })!;
    expect(href).toMatch(/^\/golf\/dashboard\/messages\?prefill=[a-z0-9]+$/);
    expect(href).not.toMatch(/wrist|physio|Injury|p-eli|p-jonah|draft|title|players/i);
    // The same prefill gives the same href, on the server and in the browser.
    expect(messagesPrefillHref({ players: ['p-eli', 'p-jonah'], draft: 'Eli, how is the wrist after physio?', title: 'Injury check-in' })).toBe(href);
    expect(messagesPrefillHref({ players: [], draft: 'hi' })).toBeNull();
  });

  it('the key is single-use, and a key with nothing stored (a cold link, a new tab) gives nothing', () => {
    const q = stash({ players: ['p-eli'], draft: 'Can you make the 3:30 block?' });
    expect(takePrefill(q)).toEqual({ players: ['p-eli'], draft: 'Can you make the 3:30 block?', title: undefined });
    expect(takePrefill(q)).toBeNull();
    expect(takePrefill(new URLSearchParams('prefill=unknown'))).toBeNull();
    expect(takePrefill(new URLSearchParams('players=p-eli&draft=hi'))).toBeNull();
  });

  it('players not on the team are left out, in order, and the rest are kept', () => {
    expect(onRoster(['p-eli', 'stranger', 'p-jonah'], (id) => id.startsWith('p-'))).toEqual({ kept: ['p-eli', 'p-jonah'], dropped: ['stranger'] });
  });

  it('a cold link opens Messages as usual, with nothing prefilled and nothing sent', async () => {
    live.convs.conversations = [team];
    params.current = new URLSearchParams('prefill=gone');
    show();
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    expect(screen.queryByRole('dialog', { name: 'New message' })).toBeNull();
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
  });

  it('CH-7001 a foreign id is dropped and reported; the teammate stays chosen and nothing is sent', async () => {
    params.current = stash({ players: ['p-eli', 'stranger', 'p-jonah'], title: 'Short-game block', draft: 'Reply when you can' });
    show();
    await expectCode('CH-7001', /One player was left out/);
    const dialog = await screen.findByRole('dialog', { name: 'New message' });
    expect(dialog.textContent).toContain('Reply when you can');
    expect(a.createGolfTeamBroadcast).not.toHaveBeenCalled();
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
  });

  const dmEli = { id: 'dm-eli', title: null, participant_ids: ['me', 'eli'], participant_count: 2, unread_count: 0, other_participant: { id: 'eli', name: 'Eli Brandt' }, last_message: null, creator_id: 'me' };

  it('one player with a thread opens it with the draft in the composer, and nothing is sent', async () => {
    live.convs.conversations = [team, dmEli];
    params.current = stash({ players: ['p-eli'], draft: 'Can you make the 3:30 block?' });
    show();
    const box = await screen.findByRole('textbox', { name: /Message Eli/ });
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe('Can you make the 3:30 block?'));
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
    expect(a.createGolfConversation).not.toHaveBeenCalled();
  });

  it('MSG-CP-56 New announcement is in a coach New message and absent from a player DOM', async () => {
    const user = userEvent.setup();
    const { unmount } = showPhone();
    await user.click(await screen.findByRole('button', { name: 'New message' }));
    expect((await screen.findByRole('region', { name: 'New message' })).textContent).toMatch(/announcement/i);
    unmount();
    showPhone({ ...data, role: 'player', viewerPlayerId: 'p-me' });
    await user.click(await screen.findByRole('button', { name: 'New message' }));
    expect((await screen.findByRole('region', { name: 'New message' })).textContent).not.toMatch(/announcement/i);
  });

  it('W-MSG-16 the coach own unsent draft wins over the prefill, and nothing is sent', async () => {
    live.convs.conversations = [team, dmEli];
    new DraftStore(data.viewerUserId).set('dm-eli', 'My own words');
    params.current = stash({ players: ['p-eli'], draft: 'Can you make the 3:30 block?' });
    show();
    const box = await screen.findByRole('textbox', { name: /Message Eli/ });
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe('My own words'));
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
    new DraftStore(data.viewerUserId).delete('dm-eli');
  });

  it('two players open New message as a named group with the draft quoted; nothing is created until the coach presses on', async () => {
    const user = userEvent.setup();
    a.createGolfTeamBroadcast.mockResolvedValue({ conversationId: 'grp' });
    params.current = stash({ players: ['p-eli', 'p-jonah'], title: 'Short-game block', draft: 'Reply when you can' });
    show();
    const dialog = await screen.findByRole('dialog', { name: 'New message' });
    expect((within(dialog).getByRole('textbox', { name: 'Group name' }) as HTMLInputElement).value).toBe('Short-game block');
    expect(dialog.textContent).toContain('Reply when you can');
    expect(a.createGolfTeamBroadcast).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Create group' }));
    await waitFor(() => expect(a.createGolfTeamBroadcast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Short-game block', selectedPlayerIds: ['p-eli', 'p-jonah'] })));
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
  });

  it('phone: Next creates the thread and leaves the draft in its composer, unsent', async () => {
    const user = userEvent.setup();
    a.createGolfConversation.mockResolvedValue({ conversationId: 'dm-eli' });
    params.current = stash({ players: ['p-eli'], draft: 'Can you make the 3:30 block?' });
    showPhone();
    const newMsg = await screen.findByRole('region', { name: 'New message' });
    expect(newMsg.textContent).toContain('Can you make the 3:30 block?');
    live.convs.conversations = [team, dmEli];
    await user.click(within(newMsg).getByRole('button', { name: 'Next' }));
    // The thread's own composer: New message, sliding out as the thread slides in, still holds its own box (also
    // "Message Eli" once Eli is picked) until its exit ends, and a slow runner catches both on screen.
    const thread = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.ch-msp-thread');
      expect(el).toBeTruthy();
      return el!;
    });
    const box = await within(thread).findByRole('textbox', { name: /Message Eli/ });
    await waitFor(() => expect((box as HTMLTextAreaElement).value).toBe('Can you make the 3:30 block?'));
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
  });

  it('a player’s prefill to two people keeps one (players start direct threads only, D-15)', async () => {
    params.current = stash({ players: ['p-eli', 'p-jonah'], draft: 'hi' });
    show({ ...data, role: 'player', viewerPlayerId: 'p-me' });
    const dialog = await screen.findByRole('dialog', { name: 'New message' });
    // Direct mode: one person picked, and no group chips.
    expect(dialog.querySelector('.ch-ms-to')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Start conversation' })).toBeTruthy();
  });

  it('CH-7001 players who are not on the team', async () => {
    params.current = stash({ players: ['nobody'], draft: 'hi' });
    show();
    await expectCode('CH-7001', /Those players aren’t on your team/);
  });
});

describe('Messages · senders peek (P003-C1)', () => {
  const fromJonah = { ...mine, id: 'j1', sender_id: 'jonah', content: 'Yes coach' };

  it('a player sees names without the coach’s player peek', async () => {
    live.convs.conversations = [team];
    live.msgs.messages = [fromJonah];
    show({ ...data, role: 'player', viewerPlayerId: 'p-me' });
    await screen.findByText('Yes coach');
    expect(document.getElementById('ch-ms-message-j1')!.querySelector('.ch-peek-target')).toBeNull();
  });
});

describe('Messages · wave 5 feedback', () => {
  const jonahMsg = { id: 'j1', conversation_id: 'team', sender_id: 'jonah', content: 'Which bay?', created_at: '2026-10-14T18:05:00Z', isRead: true };
  const dmJonah = { id: 'dm-jonah', title: null, participant_ids: ['me', 'jonah'], participant_count: 2, unread_count: 0, other_participant: { id: 'jonah', name: 'Jonah Okafor' }, last_message: null, creator_id: 'me' };

  it('#13 a web link in a message is a link that opens apart from the app; other schemes stay text', async () => {
    live.msgs.messages = [{ ...mine, content: 'Tee sheet: https://golf.example.com/tee. Not javascript:alert(1)' }];
    show();
    const link = await screen.findByRole('link', { name: 'https://golf.example.com/tee' });
    expect(link.getAttribute('href')).toBe('https://golf.example.com/tee');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noreferrer noopener');
    expect(link.closest('.ch-ms-bub')!.textContent).toBe('Tee sheet: https://golf.example.com/tee. Not javascript:alert(1)');
    expect(link.closest('.ch-ms-bub')!.querySelectorAll('a')).toHaveLength(1);
  });

  it('#12 Groups with no group says so, not “caught up”', async () => {
    const user = userEvent.setup();
    live.convs.conversations = [{ ...dmJonah, last_message: { content: 'See you at 6', created_at: '2026-10-14T17:00:00Z', sender_id: 'jonah' } }];
    live.msgs.messages = [];
    show();
    await user.click(await screen.findByRole('radio', { name: 'Groups' }));
    // Messages v2 (MSG-108): the artifact's "Nothing here" card with its one line, still never "caught up".
    await expectCode('CH-7302', /Nothing hereNo groups right now\.$/);
    expect(screen.queryByText(/caught up/i)).toBeNull();
  });

  it('#6 CH-7106 more than ten files: ten are kept and the rest are said, not dropped silently', async () => {
    const user = userEvent.setup({ applyAccept: false });
    show();
    await screen.findByRole('textbox', { name: /Message Varsity team/ });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await user.upload(input, Array.from({ length: 11 }, (_, i) => new File(['x'], `plan-${i}.pdf`, { type: 'application/pdf' })));
    await expectCode('CH-7106', /Up to 10 files per message.*1 file wasn’t added/);
    expect(screen.getAllByRole('button', { name: /^Remove plan-/ })).toHaveLength(10);
    expect(screen.getByTitle('plan-0.pdf').querySelector('.ch-ms-to__n')?.textContent).toBe('plan-0.pdf');
  });

  it('#21 the composer counts down within 300 of the limit', async () => {
    show();
    const box = await screen.findByRole('textbox', { name: /Message Varsity team/ });
    fireEvent.change(box, { target: { value: 'x'.repeat(4600) } });
    expect(screen.queryByText('400 left')).toBeNull();
    fireEvent.change(box, { target: { value: 'x'.repeat(4800) } });
    expect(screen.getByText('200 left')).toBeTruthy();
    fireEvent.change(box, { target: { value: 'x'.repeat(5000) } });
    expect(screen.getByText('No characters left')).toBeTruthy();
  });

  it('#2 a week’s mute reads as a date, not “today”', async () => {
    const user = userEvent.setup();
    a.getGolfConversationMute.mockResolvedValue({ success: true, data: { muted: true, until: '2026-10-21T18:40:00Z' } });
    show();
    await openDetails(user);
    expect(await screen.findByText('Muted until Oct 21 · 2:40 PM')).toBeTruthy();
  });

  it('#17 a thread opened with something unread draws no "New" marker: the design has none, the jump key counts what is new', async () => {
    live.convs.conversations = [{ ...team, unread_count: 1 }];
    live.msgs.messages = [mine, jonahMsg];
    show();
    expect(await screen.findByText(jonahMsg.content)).toBeTruthy();
    expect(screen.queryByRole('separator', { name: 'New messages' })).toBeNull();
    expect(document.querySelector('.ch-ms-day.is-new')).toBeNull();
  });

  describe('phone', () => {
    it('I-79 a group half put together survives Cancel and the edge swipe back, and is let go once it exists', async () => {
      const user = userEvent.setup();
      a.createGolfTeamBroadcast.mockResolvedValue({ conversationId: 'grp' });
      window.history.replaceState(null, '', '/');
      showPhone();
      const openNew = async () => {
        await user.click(await screen.findByRole('button', { name: 'New message' }));
        return within(await screen.findByRole('region', { name: 'New message' }));
      };
      // Gone, and its history entry taken back too, so the next one opened is the one Back pops.
      const level = () => (window.history.state as { chPhone?: number } | null)?.chPhone ?? 0;
      const gone = () =>
        waitFor(() => {
          expect(screen.queryByRole('region', { name: 'New message' })).toBeNull();
          expect(level()).toBe(0);
        });
      const chosen = (r: Awaited<ReturnType<typeof openNew>>) => r.getAllByRole('option', { selected: true }).length;
      let r = await openNew();
      await user.click(r.getByRole('option', { name: /Eli Brandt/ }));
      await user.click(r.getByRole('option', { name: /Jonah Okafor/ }));
      await user.type(r.getByRole('textbox', { name: 'Name' }), 'Short game');
      await user.click(r.getByRole('button', { name: 'Cancel' }));
      await gone();
      r = await openNew();
      expect(chosen(r)).toBe(2);
      expect((r.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Short game');
      act(() => window.history.back());
      await gone();
      r = await openNew();
      expect(chosen(r)).toBe(2);
      await user.click(r.getByRole('button', { name: 'Create group' }));
      await waitFor(() => expect(a.createGolfTeamBroadcast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Short game', selectedPlayerIds: ['p-eli', 'p-jonah'] })));
    });

    it('#4 #7 #18 New message: Return adds a line, the first message survives Cancel, and Next says Starting… while it works', async () => {
      const user = userEvent.setup();
      let finish!: (v: unknown) => void;
      a.createGolfConversation.mockImplementation(() => new Promise((r) => { finish = r; }));
      showPhone();
      await user.click(await screen.findByRole('button', { name: 'New message' }));
      let newMsg = await screen.findByRole('region', { name: 'New message' });
      await user.click(within(newMsg).getByRole('option', { name: /Eli Brandt/ }));
      const box = within(newMsg).getByRole('textbox', { name: 'Message Eli' }) as HTMLTextAreaElement;
      expect(box.getAttribute('enterkeyhint')).toBe('enter');
      await user.type(box, 'Range at 4{Enter}Bring balls');
      expect(box.value).toBe('Range at 4\nBring balls');
      await user.click(within(newMsg).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('region', { name: 'New message' })).toBeNull());
      await user.click(screen.getByRole('button', { name: 'New message' }));
      newMsg = await screen.findByRole('region', { name: 'New message' });
      await user.click(within(newMsg).getByRole('option', { name: /Eli Brandt/ }));
      expect((within(newMsg).getByRole('textbox', { name: 'Message Eli' }) as HTMLTextAreaElement).value).toBe('Range at 4\nBring balls');
      await user.click(within(newMsg).getByRole('button', { name: 'Next' }));
      expect(within(newMsg).getByRole('button', { name: 'Starting…' })).toBeTruthy();
      await act(async () => finish({ error: 'nope' }));
      await expectCode('CH-7002');
      expect((within(newMsg).getByRole('textbox', { name: 'Message Eli' }) as HTMLTextAreaElement).value).toBe('Range at 4\nBring balls');
    });

  });
});

/** P-10 Notify anyway: the "Notified anyway" caption keys on the delivery stamp, never on the coach's request. */
describe('Messages: CH-7271 Notified anyway caption', () => {
  // A thread with messages has a last message (one without is not listed, messages-v2 fix 3).
  const dm = { id: 'dm', title: null, participant_ids: ['me', 'jonah'], participant_count: 2, unread_count: 0, other_participant: { id: 'jonah', name: 'Jonah Okafor' }, last_message: { content: 'Bus at 6:15', created_at: '2026-10-14T18:00:00Z', sender_id: 'me' }, creator_id: 'me' };
  const stamped = { ...mine, notify_anyway: true, notify_anyway_pushed_at: '2026-10-14T18:00:02Z' };
  const caption = () => document.querySelector('.ch-ms-msg__na');

  it('shows after a push went out, to a coach in a 1:1', async () => {
    live.convs.conversations = [dm];
    live.msgs.messages = [{ ...stamped, conversation_id: 'dm' }];
    show();
    await waitFor(() => expect(caption()?.textContent).toMatch(/Notified anyway/));
  });

  it('shows to a player in a 1:1 too', async () => {
    live.convs.conversations = [dm];
    live.msgs.messages = [{ ...stamped, conversation_id: 'dm', sender_id: 'jonah' }];
    show({ ...data, role: 'player', viewerUserId: 'me', viewerPlayerId: 'p-me' });
    await waitFor(() => expect(caption()?.textContent).toMatch(/Notified anyway/));
  });

  it('is not shown while the push is only requested (no stamp), or when the send failed', async () => {
    live.convs.conversations = [dm];
    live.msgs.messages = [{ ...mine, conversation_id: 'dm', notify_anyway: true, notify_anyway_pushed_at: null }];
    const view = show();
    await waitFor(() => expect(screen.getAllByText('Bus at 6:15').length).toBeGreaterThan(0));
    expect(caption()).toBeNull();
    view.unmount();
    live.msgs.messages = [{ ...stamped, conversation_id: 'dm', sendFailed: true, sendOutcome: 'refused' }];
    show();
    await waitFor(() => expect(screen.getAllByText('Bus at 6:15').length).toBeGreaterThan(0));
    expect(caption()).toBeNull();
  });

  it('in a group shows to a coach and stays hidden from a player', async () => {
    live.msgs.messages = [stamped];
    const view = show();
    await waitFor(() => expect(caption()?.textContent).toMatch(/Notified anyway/));
    view.unmount();
    live.msgs.messages = [{ ...stamped, sender_id: 'jonah' }];
    show({ ...data, role: 'player', viewerUserId: 'me', viewerPlayerId: 'p-me' });
    await waitFor(() => expect(screen.getAllByText('Bus at 6:15').length).toBeGreaterThan(0));
    expect(caption()).toBeNull();
  });
});

describe('Messages · polls (premium features P-2)', () => {
  const poll = {
    id: 'p1',
    conversation_id: 'team',
    sender_id: 'me',
    content: 'Poll: Which van?\n1. Van A\n2. Van B\nVote in GolfHelm.',
    created_at: '2026-10-14T18:10:00Z',
    isRead: true,
    kind: 'poll',
    payload: { v: 1, question: 'Which van?', options: [{ id: 'o1', label: 'Van A' }, { id: 'o2', label: 'Van B' }], multi: false, closes_at: null, closed_at: null },
  };
  beforeEach(() => {
    live.msgs.messages = [mine, poll];
    polls.responses.rows = [{ message_id: 'p1', user_id: 'eli', choice: 'o2' }];
    polls.responses.error = null;
    polls.responses.ready = true;
    polls.responses.pending = new Set<string>();
    polls.responses.vote.mockReset().mockResolvedValue({ ok: true });
    polls.sendGolfPoll.mockReset().mockResolvedValue({ success: true, id: 'p2' });
    polls.closeGolfPoll.mockReset().mockResolvedValue({ success: true, id: 'p1' });
  });

  it('a poll message draws as its card, never as its plain-text copy, with the thread’s count', async () => {
    show();
    const card = await screen.findByRole('group', { name: 'Which van?' });
    // MSG-501: the footer counts the votes cast; a sole leader is marked at any time (Q-34).
    expect(within(card).getByRole('radio', { name: 'Van B, 1 vote, most votes' })).toBeTruthy();
    expect(card.querySelector('.ch-msd-poll__count')!.textContent).toBe('1 vote');
    expect(screen.queryByText(/Vote in GolfHelm/)).toBeNull();
  });

  it('D30: Remind fills the composer as a reply to the poll, and asks before replacing a draft', async () => {
    const user = userEvent.setup();
    show();
    const card = await screen.findByRole('group', { name: 'Which van?' });
    const box = (await screen.findByRole('textbox', { name: /Message Varsity team/ })) as HTMLTextAreaElement;
    // MSG-501: the card draws the count and See votes; Remind is a row of the message's lift menu, which runs this action.
    expect(within(card).queryByRole('button', { name: /^Remind/ })).toBeNull();
    expect(pollCardActions('p1')!.remind!.count).toBeGreaterThan(0);
    act(() => pollCardActions('p1')!.remind!.run());
    await waitFor(() => expect(box.value).toMatch(/^Reminder: vote in the “Which van\?” poll/));
    expect(document.querySelector('.ch-ms-comp__reply')).not.toBeNull();
    await user.clear(box);
    await user.type(box, 'My own words');
    act(() => pollCardActions('p1')!.remind!.run());
    const ask = await screen.findByRole('dialog', { name: 'Replace your draft?' });
    await user.click(within(ask).getByRole('button', { name: 'Keep my draft' }));
    expect(box.value).toBe('My own words');
  });

  it('a vote is saved with the option id', async () => {
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole('radio', { name: /Van A/ }));
    await waitFor(() => expect(polls.responses.vote).toHaveBeenCalledWith('p1', 'o1'));
  });

  it('CH-7029 a vote that isn’t saved says so', async () => {
    const user = userEvent.setup();
    polls.responses.vote.mockResolvedValue({ ok: false, reason: 'failed' });
    show();
    await user.click(await screen.findByRole('radio', { name: /Van A/ }));
    await expectCode('CH-7029', /Your vote wasn’t saved/);
  });

  it('CH-7030 a vote refused because the poll ended says the result is final', async () => {
    const user = userEvent.setup();
    polls.responses.vote.mockResolvedValue({ ok: false, reason: 'closed' });
    show();
    await user.click(await screen.findByRole('radio', { name: /Van A/ }));
    await expectCode('CH-7030', /Voting has ended/);
  });

  it('CH-7030 a vote on a poll deleted meanwhile says so; a former member’s refusal is the CH-7029 toast', async () => {
    const user = userEvent.setup();
    polls.responses.vote.mockResolvedValueOnce({ ok: false, reason: 'deleted' });
    show();
    await user.click(await screen.findByRole('radio', { name: /Van A/ }));
    await expectCode('CH-7030', /This poll was deleted/);
    polls.responses.vote.mockResolvedValueOnce({ ok: false, reason: 'member' });
    await user.click(await screen.findByRole('radio', { name: /Van B/ }));
    await expectCode('CH-7029', /Your vote wasn’t saved/);
  });

  it('CH-7027 closing a poll that fails says so and keeps the confirm open', async () => {
    const user = userEvent.setup();
    polls.closeGolfPoll.mockResolvedValue({ success: false, error: 'nope' } as never);
    show();
    await screen.findByRole('group', { name: 'Which van?' });
    act(() => pollCardActions('p1')!.close!());
    const dialog = await screen.findByRole('dialog', { name: 'Close this poll?' });
    await user.click(within(dialog).getByRole('button', { name: 'Close poll' }));
    await expectCode('CH-7027', /Couldn’t close the poll/);
    expect(polls.closeGolfPoll).toHaveBeenCalledWith('p1');
    expect(screen.getByRole('dialog', { name: 'Close this poll?' })).toBeTruthy();
  });

});

describe('F-0004 · coach Start conversation opens the one-to-one thread, never the channel', () => {
  // The Team Channel is the newest thread, so desktop opens it beside the rail.
  const channel = { id: 'channel', title: 'Team Channel', is_team_channel: true, participant_ids: ['me', 'jonah', 'eli', 'dan', 'dana', 'x'], participant_count: 6, unread_count: 0, last_message: { content: 'Practice moved', created_at: '2026-10-14T18:30:00Z', sender_id: 'me' }, creator_id: 'me' };
  const dmEliNew = { id: 'dm-eli', title: null, participant_ids: ['me', 'eli'], participant_count: 2, unread_count: 0, other_participant: { id: 'eli', name: 'Eli Brandt' }, last_message: null, creator_id: 'me' };

  it('?player= with the channel open beside the rail opens the player’s thread', async () => {
    live.convs.conversations = [channel, team];
    a.createGolfConversation.mockResolvedValue({ conversationId: 'dm-eli', reused: false });
    live.convs.refetch.mockImplementation(async () => {
      live.convs.conversations = [channel, team, dmEliNew];
    });
    params.current = new URLSearchParams('player=p-eli');
    show();
    expect(await screen.findByRole('textbox', { name: /Message Eli$/ })).toBeTruthy();
    expect(a.createGolfConversation).toHaveBeenCalledWith(['eli'], 't1');
  });
});

describe('Messages · actions that fail, on the redesign', () => {
  it('CH-7009 a reaction that fails says so', async () => {
    const user = userEvent.setup();
    live.reactions.setReaction.mockRejectedValue(new Error('refused'));
    show();
    await screen.findByText('Bus at 6:15', { selector: '.ch-ms-bub' });
    await user.click(screen.getAllByRole('button', { name: 'Like' })[0]!);
    await expectCode('CH-7009', /Couldn’t save the reaction/);
  });
});

describe('MSG-406 reactions appear at once (messages-v2 fix 1)', () => {
  /** jsdom has no Web Animations: every animation here finishes on the next microtask, as it would in a browser. */
  const finishing = () => {
    HTMLElement.prototype.animate = (() => {
      const anim = { cancel: () => {}, finish: () => {}, pause: () => {}, play: () => {}, reverse: () => {}, finished: Promise.resolve() };
      Object.defineProperty(anim, 'onfinish', { configurable: true, set(fn: (() => void) | null) { if (fn) queueMicrotask(fn); }, get: () => null });
      return anim;
    }) as never;
  };
  it('right-click, then a key in the lift bar: the badge shows before the server has answered', async () => {
    finishing();
    live.msgs.messages = [{ ...mine, sender_id: 'jonah' }];
    let save!: () => void;
    live.reactions.setReaction.mockImplementation(() => new Promise<boolean>((resolve) => { save = () => resolve(true); }) as never);
    show();
    const bubble = await screen.findByText('Bus at 6:15', { selector: '.ch-ms-bub' });
    fireEvent.contextMenu(bubble, { clientX: 100, clientY: 100 });
    fireEvent.click(await screen.findByRole('button', { name: 'Love' }));
    await waitFor(() => expect(live.reactions.setReaction).toHaveBeenCalledWith('m1', '❤️', true));
    await waitFor(() => expect(document.querySelectorAll('.ch-ms-reacts .ch-ms-react')).toHaveLength(1));
    save();
  });

  it('taking your reaction back removes the badge before the server has answered', async () => {
    finishing();
    live.msgs.messages = [{ ...mine, sender_id: 'jonah' }];
    live.reactions.rows = [{ id: 'r1', message_id: 'm1', user_id: 'me', emoji: '❤️' }];
    live.reactions.setReaction.mockImplementation(() => new Promise<boolean>(() => {}) as never);
    try {
      show();
      const bubble = await screen.findByText('Bus at 6:15', { selector: '.ch-ms-bub' });
      expect(document.querySelectorAll('.ch-ms-reacts .ch-ms-react')).toHaveLength(1);
      fireEvent.contextMenu(bubble, { clientX: 100, clientY: 100 });
      const love = await screen.findByRole('button', { name: 'Love' });
      expect(love.getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(love);
      await waitFor(() => expect(live.reactions.setReaction).toHaveBeenCalledWith('m1', '❤️', false));
      await waitFor(() => expect(document.querySelectorAll('.ch-ms-reacts .ch-ms-react')).toHaveLength(0));
    } finally {
      live.reactions.rows = [];
    }
  });
});

describe('Messages · failure and edge states on the redesign (catalog rows with no test since the flag went)', () => {
  /** jsdom has no Web Animations: every animation here finishes on the next microtask, as it would in a browser. */
  const finishing = () => {
    HTMLElement.prototype.animate = (() => {
      const anim = { cancel: () => {}, finish: () => {}, pause: () => {}, play: () => {}, reverse: () => {}, finished: Promise.resolve() };
      Object.defineProperty(anim, 'onfinish', { configurable: true, set(fn: (() => void) | null) { if (fn) queueMicrotask(fn); }, get: () => null });
      return anim;
    }) as never;
  };
  const dan = { userId: 'dan', name: 'Dan Whitfield', role: 'coach' as const, subtitle: 'Assistant coach', playerId: null };
  /** Desktop New message: the pane lists people; New group and Announcement open the form. */
  const newForm = async (user: User, kind: 'New group' | 'Announcement') => {
    await user.click(screen.getAllByRole('button', { name: 'New message' })[0]!);
    await user.click(await screen.findByRole('button', { name: kind }));
    return within(await screen.findByRole('dialog', { name: kind === 'Announcement' ? 'New announcement' : 'New message' }));
  };
  /** The message's menu, opened as a mouse opens it. */
  const menuOn = async (user: User, item: string) => {
    const bubble = await screen.findByText('Bus at 6:15', { selector: '.ch-ms-bub' });
    fireEvent.contextMenu(bubble, { clientX: 100, clientY: 100 });
    await user.click(await screen.findByRole('menuitem', { name: item }));
  };
  const openThread = async (user: User) => {
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^(?!Actions for ).*Varsity team/ })).toHaveLength(1), { timeout: 5000 });
    await user.click(screen.getByRole('button', { name: /^(?!Actions for ).*Varsity team/ }));
    return screen.findByRole('region', { name: /Varsity team/ });
  };
  /** The phone's actions for a message, by the named button VoiceOver and keyboards reach. */
  const phoneAction = async (user: User, thread: HTMLElement, item: string) => {
    await user.click(within(thread).getByRole('button', { name: 'Message actions' }));
    await expectCode('CH-7604');
    await user.click(within(code('CH-7604') as HTMLElement).getByText(item));
  };

  /** A clock a few minutes after `mine` was sent, inside the 15 minutes a message can be edited. */
  const justAfterSending = () => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-14T18:05:00Z') });

  it('CH-7007 an edit that fails says so and keeps the words in the box', async () => {
    finishing();
    justAfterSending();
    onTestFinished(() => void vi.useRealTimers());
    const user = userEvent.setup();
    live.msgs.editMessage.mockRejectedValue(new Error('refused'));
    show();
    await menuOn(user, 'Edit');
    const box = screen.getByRole('textbox', { name: /Message Varsity team/ }) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe('Bus at 6:15'));
    await user.type(box, ' sharp{Enter}');
    await expectCode('CH-7007', /Couldn’t edit the message/);
    expect(live.msgs.editMessage).toHaveBeenCalledWith('m1', 'Bus at 6:15 sharp');
    // Nothing typed is lost, and the box is still the edit, not a new message.
    expect(box.value).toBe('Bus at 6:15 sharp');
    expect(screen.getByText('Editing message')).toBeTruthy();
    expect(live.msgs.sendMessage).not.toHaveBeenCalled();
  });

  // Item 38: a message could be edited at any time.
  it('offers Edit for 15 minutes after sending, and not after', async () => {
    finishing();
    justAfterSending();
    onTestFinished(() => void vi.useRealTimers());
    const user = userEvent.setup();
    const view = show();
    const openMenu = async () => fireEvent.contextMenu(await screen.findByText('Bus at 6:15', { selector: '.ch-ms-bub' }), { clientX: 100, clientY: 100 });
    await openMenu();
    expect(await screen.findByRole('menuitem', { name: 'Edit' })).toBeTruthy();
    await user.keyboard('{Escape}');
    view.unmount();
    vi.setSystemTime(new Date('2026-10-14T18:16:00Z'));
    show();
    await openMenu();
    expect(await screen.findByRole('menuitem', { name: 'Delete' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull();
  });

  it('tapping Edited shows what the message said before', async () => {
    const user = userEvent.setup();
    live.msgs.messages = [{ ...mine, content: 'Bus at 6:30', edited_at: '2026-10-14T18:02:00Z' }];
    a.getGolfMessageEdits.mockResolvedValue({ success: true, edits: [{ text: 'Bus at 6:15', replacedAt: '2026-10-14T18:02:00Z' }] });
    show();
    await user.click(await screen.findByRole('button', { name: 'Edited' }));
    const sheet = await screen.findByRole('dialog', { name: 'Earlier versions' });
    await waitFor(() => expect(sheet.textContent).toContain('Bus at 6:15'));
    expect(a.getGolfMessageEdits).toHaveBeenCalledWith('m1');
  });

  it('CH-7221 earlier versions that can’t be read say so, and Try again reads them', async () => {
    const user = userEvent.setup();
    live.msgs.messages = [{ ...mine, content: 'Bus at 6:30', edited_at: '2026-10-14T18:02:00Z' }];
    a.getGolfMessageEdits
      .mockResolvedValueOnce({ success: false, error: 'no' })
      .mockResolvedValue({ success: true, edits: [{ text: 'Bus at 6:15', replacedAt: '2026-10-14T18:02:00Z' }] });
    show();
    await user.click(await screen.findByRole('button', { name: 'Edited' }));
    await expectCode('CH-7221', /Earlier versions didn’t load/);
    await user.click(within(code('CH-7221') as HTMLElement).getByRole('button', { name: /Try again/ }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Earlier versions' }).textContent).toContain('Bus at 6:15'));
  });

  it('CH-7501 CH-7008 deleting a message asks first with the message quoted; a failed delete says so and the message stays', async () => {
    finishing();
    const user = userEvent.setup();
    live.msgs.removeMessage.mockRejectedValue(new Error('refused'));
    show();
    await menuOn(user, 'Delete');
    await expectCode('CH-7501', /Delete this message\?/);
    expect(code('CH-7501')!.textContent).toContain('Bus at 6:15');
    expect(live.msgs.removeMessage).not.toHaveBeenCalled();
    await user.click(within(code('CH-7501') as HTMLElement).getByRole('button', { name: /^Delete/ }));
    await expectCode('CH-7008', /Couldn’t delete the message/);
    expect(live.msgs.removeMessage).toHaveBeenCalledWith('m1');
    expect(screen.getByText('Bus at 6:15', { selector: '.ch-ms-bub' })).toBeTruthy();
  });

  it('CH-7502 CH-7010 leaving a group asks first; a failed leave says so', async () => {
    const user = userEvent.setup();
    a.leaveGolfGroup.mockResolvedValue({ error: 'nope' });
    // Only someone who didn't create the group can leave it.
    live.convs.conversations = [{ ...team, creator_id: 'dan' }];
    show();
    await openDetails(user);
    await user.click(await screen.findByRole('button', { name: /^Leave/ }));
    await expectCode('CH-7502', /Leave Varsity team\?/);
    expect(a.leaveGolfGroup).not.toHaveBeenCalled();
    await user.click(within(code('CH-7502') as HTMLElement).getByRole('button', { name: 'Leave group' }));
    await expectCode('CH-7010', /Couldn’t leave the group/);
    expect(a.leaveGolfGroup).toHaveBeenCalledWith('team');
  });

  it('CH-7203 71402 message search that does not load says the names still match, and Try again reads only the search', async () => {
    const user = userEvent.setup();
    a.searchGolfMessages.mockRejectedValueOnce(new Error('boom'));
    show();
    await user.type(screen.getByRole('searchbox', { name: /Search conversations and messages/ }), 'bus');
    await expectCode('CH-7203', /Message search didn’t load/);
    expect(code('CH-7203')!.textContent).toMatch(/Conversations above still match by name/);
    const searches = a.searchGolfMessages.mock.calls.length;
    const rail = live.convs.refetch.mock.calls.length;
    const thread = live.msgs.refetch.mock.calls.length;
    await user.click(within(code('CH-7203') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(a.searchGolfMessages.mock.calls.length).toBe(searches + 1));
    await waitFor(() => expect(code('CH-7203')).toBeNull());
    // 71402: only that section is read again. The rail and the open thread are as they were.
    expect(live.convs.refetch.mock.calls.length).toBe(rail);
    expect(live.msgs.refetch.mock.calls.length).toBe(thread);
    expect(screen.getByRole('textbox', { name: /Message Varsity team/ })).toBeTruthy();
  });

  it('CH-7303 a conversation’s own search that finds no message says No results, in Details', async () => {
    const user = userEvent.setup();
    show();
    await openDetails(user);
    await user.click(await screen.findByRole('button', { name: 'Search' }));
    await user.type(await screen.findByRole('searchbox', { name: 'Search this conversation with Varsity team' }), 'van');
    await expectCode('CH-7303', /No results/);
    expect(code('CH-7303')!.textContent).toMatch(/Try another name or word/);
    expect(a.searchGolfMessages).toHaveBeenCalledWith('van', 't1', { conversationId: 'team', offset: 0 });
  });

  it('CH-7104 CH-7105 a new group needs a name, then a person, then a player, before anything is created', async () => {
    const user = userEvent.setup();
    show({ ...data, directory: [dan, ...data.directory] });
    const form = await newForm(user, 'New group');
    hapticSpy.mockClear();
    await user.click(form.getByRole('button', { name: 'Create group' }));
    await expectCode('CH-7104', /Name the group so players know what it’s for/);
    // A form the app refuses is silent (haptics v2): its inline error and focus say it.
    expect(hapticSpy).not.toHaveBeenCalled();
    await user.type(form.getByRole('textbox', { name: /^Group name/ }), 'Travel');
    await user.click(form.getByRole('button', { name: 'Create group' }));
    await expectCode('CH-7105', /Choose at least one person/);
    // A coach's group is a broadcast to its players: coaches alone would reach the whole team.
    await user.click(form.getByRole('option', { name: /Dan Whitfield/ }));
    await user.click(form.getByRole('button', { name: 'Create group' }));
    await expectCode('CH-7105', /Choose at least one player\. Coaches join the group once it exists/);
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
    expect(a.createGolfTeamBroadcast).not.toHaveBeenCalled();
  });

  it('CH-7003 a group that is not created says so and keeps the form as it was', async () => {
    const user = userEvent.setup();
    a.createGolfTeamBroadcast.mockResolvedValue({ error: 'nope' });
    show();
    const form = await newForm(user, 'New group');
    await user.type(form.getByRole('textbox', { name: 'Group name' }), 'Travel');
    await user.click(form.getByRole('option', { name: /Jonah Okafor/ }));
    await user.click(form.getByRole('button', { name: 'Create group' }));
    await expectCode('CH-7003', /Couldn’t create the group/);
    expect(a.createGolfTeamBroadcast).toHaveBeenCalledWith({ teamId: 't1', title: 'Travel', selectedPlayerIds: ['p-jonah'] });
    expect((form.getByRole('textbox', { name: 'Group name' }) as HTMLInputElement).value).toBe('Travel');
  });

  it('CH-7019 a coach picked for a new group is added once it exists; one who cannot be added is named', async () => {
    const user = userEvent.setup();
    a.createGolfTeamBroadcast.mockResolvedValue({ conversationId: 'g1' });
    a.addGolfGroupMember.mockResolvedValue({ error: 'nope' });
    // The new group is in the list once it is read again, so it opens (a thread that is not listed would say CH-7015 instead).
    live.convs.refetch.mockImplementationOnce(async () => {
      live.convs.conversations = [{ ...team, id: 'g1', title: 'Travel', participant_ids: ['me', 'jonah'], participant_count: 2 }, team];
    });
    show({ ...data, directory: [dan, ...data.directory] });
    const form = await newForm(user, 'New group');
    await user.type(form.getByRole('textbox', { name: 'Group name' }), 'Travel');
    await user.click(form.getByRole('option', { name: /Jonah Okafor/ }));
    await user.click(form.getByRole('option', { name: /Dan Whitfield/ }));
    hapticSpy.mockClear();
    await user.click(form.getByRole('button', { name: 'Create group' }));
    await waitFor(() => expect(code('CH-7019')?.textContent ?? '').toMatch(/Group created, but Dan wasn’t added/));
    // The broadcast takes players only; the coach is a second write.
    expect(a.createGolfTeamBroadcast).toHaveBeenCalledWith({ teamId: 't1', title: 'Travel', selectedPlayerIds: ['p-jonah'] });
    expect(a.addGolfGroupMember).toHaveBeenCalledWith('g1', 'dan');
    expect(hapticSpy).not.toHaveBeenCalledWith('warning');
  });

  it('CH-7102 CH-7103 CH-7014 an announcement needs a title and a body; a failed post says so and keeps the text', async () => {
    const user = userEvent.setup();
    a.createEnrichedAnnouncement.mockResolvedValue({ success: false, error: 'nope' });
    show();
    const form = await newForm(user, 'Announcement');
    await user.click(form.getByRole('button', { name: 'Post announcement' }));
    await expectCode('CH-7102', /Give the announcement a title/);
    await expectCode('CH-7103', /Write what the team needs to know/);
    expect(a.createEnrichedAnnouncement).not.toHaveBeenCalled();
    await user.type(form.getByRole('textbox', { name: /^Title/ }), 'Bus times');
    await user.type(form.getByRole('textbox', { name: /^Message/ }), 'Bus leaves at 6:15.');
    await user.click(form.getByRole('button', { name: 'Post announcement' }));
    await expectCode('CH-7014', /Couldn’t post the announcement/);
    expect(a.createEnrichedAnnouncement).toHaveBeenCalledTimes(1);
    expect((form.getByRole('textbox', { name: /^Title/ }) as HTMLInputElement).value).toBe('Bus times');
    expect((form.getByRole('textbox', { name: /^Message/ }) as HTMLTextAreaElement).value).toBe('Bus leaves at 6:15.');
  });

  it('CH-7213 a crash in Details is contained: the thread beside it stays', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    // A member row the screen cannot draw (a name that is not text).
    a.getGolfConversationParticipantIdentities.mockResolvedValue({ participants: [{ userId: 'dan', name: {}, subtitle: '', type: 'player' }] });
    show();
    await openDetails(user);
    await expectCode('CH-7213', /Details couldn’t be shown/);
    expect(screen.getByRole('textbox', { name: /Message Varsity team/ })).toBeTruthy();
    expect(screen.getByText('Bus at 6:15', { selector: '.ch-ms-bub' })).toBeTruthy();
    quiet.mockRestore();
  });

  it('CH-7028 a poll that throws on send says so; a refusal shows its reason in the form; the retry cannot post twice', async () => {
    finishing();
    const user = userEvent.setup();
    polls.sendGolfPoll.mockRejectedValueOnce(new Error('network'));
    show();
    await user.click(await screen.findByRole('button', { name: 'Add a photo, file or poll' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Poll' }));
    const dialog = await screen.findByRole('dialog', { name: 'New poll' });
    await user.type(within(dialog).getByLabelText('Question'), 'Dinner?');
    await user.type(within(dialog).getByRole('textbox', { name: 'Choice 1' }), 'Tacos');
    await user.type(within(dialog).getByRole('textbox', { name: 'Choice 2' }), 'Pasta');
    await user.click(within(dialog).getByRole('button', { name: /^Send( poll)?$/ }));
    await expectCode('CH-7028', /Couldn’t send the poll/);
    // The draft is kept.
    expect((within(dialog).getByLabelText('Question') as HTMLInputElement).value).toBe('Dinner?');

    polls.sendGolfPoll.mockResolvedValueOnce({ success: false, error: 'You are not in this conversation' } as never);
    await user.click(within(dialog).getByRole('button', { name: /^Send( poll)?$/ }));
    expect(await within(dialog).findByText('You are not in this conversation')).toBeTruthy();
    const ids = polls.sendGolfPoll.mock.calls.map((c) => (c as unknown[])[2]);
    expect(ids[1]).toBe(ids[0]);
  });

  describe('phone', () => {
    it('71901 at phone width Messages is a stack: the inbox pushes the thread, the thread pushes Details, and Back pops one', async () => {
      const user = userEvent.setup();
      showPhone();
      // The inbox alone: no thread is open beside it, as there would be on the desktop.
      await screen.findByRole('button', { name: /^(?!Actions for ).*Varsity team/ });
      expect(screen.queryByRole('textbox', { name: /Message Varsity team/ })).toBeNull();
      const thread = await openThread(user);
      expect(within(thread).getByRole('button', { name: 'Back to Messages' })).toBeTruthy();
      expect(within(thread).getByRole('textbox', { name: /Message Varsity team/ })).toBeTruthy();
      await user.click(within(thread).getByRole('button', { name: 'Details for Varsity team' }));
      const details = await screen.findByRole('region', { name: 'Details' });
      // The thread under Details is out of reach until Details pops.
      expect(thread.hasAttribute('inert')).toBe(true);
      await user.click(within(details).getByRole('button', { name: 'Back to conversation' }));
      await waitFor(() => expect(thread.hasAttribute('inert')).toBe(false));
    });

    it('CH-7020 a message that cannot be copied says so', async () => {
      finishing();
      const user = userEvent.setup();
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
      showPhone();
      const thread = await openThread(user);
      await phoneAction(user, thread, 'Copy');
      await expectCode('CH-7020', /Couldn’t copy the message/);
    });

    it('CH-7022 text delivered but its file refused: only the unsaved file and the reply remain, and the retry sends no second copy of the text', async () => {
      finishing();
      const user = userEvent.setup();
      live.files.sendMessageWithAttachments.mockResolvedValueOnce({ success: true, attachmentsFailed: true });
      showPhone();
      const thread = await openThread(user);
      await phoneAction(user, thread, 'Reply');
      const file = new File(['x'], 'plan.pdf', { type: 'application/pdf' });
      await user.upload(thread.querySelector('input[type="file"]:not([accept^="image"])') as HTMLInputElement, file);
      const box = within(thread).getByRole('textbox', { name: /Message Varsity team/ }) as HTMLTextAreaElement;
      await user.type(box, 'Delivered text');
      hapticSpy.mockClear();
      await user.click(within(thread).getByRole('button', { name: 'Send' }));
      await expectCode('CH-7022', /Message sent; attachments not saved/);
      expect(box.value).toBe('');
      expect(within(thread).getByRole('button', { name: 'Remove plan.pdf' })).toBeTruthy();
      expect(within(thread).getByRole('button', { name: 'Cancel reply' })).toBeTruthy();
      expect(hapticSpy).toHaveBeenCalledWith('warning');
      expect(hapticSpy).not.toHaveBeenCalledWith('success');
      await user.click(within(thread).getByRole('button', { name: 'Send' }));
      await waitFor(() => expect(live.files.sendMessageWithAttachments).toHaveBeenCalledTimes(2));
      expect(live.files.sendMessageWithAttachments.mock.calls[1]?.[0]).toEqual(expect.objectContaining({ content: '', replyToId: 'm1', attachments: [expect.objectContaining({ file })] }));
      expect(live.msgs.sendMessage).not.toHaveBeenCalled();
    });

    it('CH-7217 a pending send that cannot be checked locks the box until the check succeeds', async () => {
      const user = userEvent.setup();
      live.files.getPendingAttachmentSend.mockRejectedValueOnce(new Error('unreadable')).mockResolvedValue(null);
      showPhone();
      const thread = await openThread(user);
      await expectCode('CH-7217', /Couldn’t check a pending send/);
      const box = within(thread).getByRole('textbox', { name: /Message Varsity team/ }) as HTMLTextAreaElement;
      expect(box.readOnly).toBe(true);
      await user.type(box, 'Too early');
      expect(box.value).toBe('');
      expect(live.msgs.sendMessage).not.toHaveBeenCalled();
      await user.click(within(code('CH-7217') as HTMLElement).getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(box.readOnly).toBe(false));
      expect(code('CH-7217')).toBeNull();
      await user.type(box, 'Fresh message');
      await user.click(within(thread).getByRole('button', { name: 'Send' }));
      await waitFor(() => expect(live.msgs.sendMessage).toHaveBeenCalledWith('Fresh message'));
    });
  });
});

describe('Messages · the phone thread bar', () => {
  it('MSG-7 a pushed thread lands focus on the name’s box, not on the Details key inside it', async () => {
    const user = userEvent.setup();
    showPhone();
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^(?!Actions for ).*Varsity team/ })).toHaveLength(1), { timeout: 5000 });
    await user.click(screen.getByRole('button', { name: /^(?!Actions for ).*Varsity team/ }));
    const thread = await screen.findByRole('region', { name: /Varsity team/ });
    const key = within(thread).getByRole('button', { name: 'Details for Varsity team' });
    const box = key.parentElement as HTMLElement;
    // A key focused by script on a fresh load (a notification, a link) draws its keyboard ring; the box is not a stop.
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(box.getAttribute('tabindex')).toBe('-1');
    // The screen is still named by it, and the key is still the next thing a keyboard reaches.
    expect(thread.getAttribute('aria-labelledby')).toBe(box.id);
    await user.tab();
    expect(document.activeElement).toBe(key);
  });
});

describe('Messages · a message’s menu holds only what it can do', () => {
  it('someone else’s photo can be replied to and has nothing to copy; the menu is never an empty box', async () => {
    // jsdom has no Web Animations: the lift's close finishes on the next microtask, as it would in a browser.
    HTMLElement.prototype.animate = (() => {
      const anim = { cancel: () => {}, finish: () => {}, pause: () => {}, play: () => {}, reverse: () => {}, finished: Promise.resolve() };
      Object.defineProperty(anim, 'onfinish', { configurable: true, set(fn: (() => void) | null) { if (fn) queueMicrotask(fn); }, get: () => null });
      return anim;
    }) as never;
    const user = userEvent.setup();
    live.msgs.messages = [{ ...mine, id: 'p1', sender_id: 'jonah', content: '', has_attachments: true }, { ...mine, id: 'm2', content: 'Got it' }];
    a.getGolfMessageAttachments.mockResolvedValue({ attachments: [{ id: 'f1', fileName: 'Card.jpg', fileSize: 2048, mimeType: 'image/jpeg', url: 'https://files.example/card.jpg' }] });
    show();
    await screen.findByText('Got it', { selector: '.ch-ms-bub' });
    const theirs = document.querySelector<HTMLElement>('#ch-ms-message-p1 .ch-ms-msg__stack')!;
    expect(theirs).not.toBeNull();
    await waitFor(() => expect(a.getGolfMessageAttachments).toHaveBeenCalled());
    fireEvent.contextMenu(theirs, { clientX: 100, clientY: 100 });
    await expectCode('CH-7604');
    const lift = code('CH-7604') as HTMLElement;
    const menus = [...lift.querySelectorAll('[role="menu"]')];
    // Either the rows it has, or no menu at all.
    for (const menu of menus) expect(menu.querySelectorAll('[role="menuitem"]').length).toBeGreaterThan(0);
    const rows = [...lift.querySelectorAll('[role="menuitem"]')].map((x) => x.textContent?.trim());
    expect(rows).toEqual(['Reply']);
    await user.click(within(lift).getByRole('menuitem', { name: 'Reply' }));
    expect(await screen.findByRole('button', { name: 'Cancel reply' })).toBeTruthy();
  });
});

/**
 * F-0021 (TO-01): on the phone the composer's field was 36 tall inside a 46 pill, and the pill's own 5px above and
 * below it took the tap and did nothing. The pill is the field to the finger: a tap on its own edge puts the caret in it.
 */
describe('Messages · the composer pill is the field’s tap area', () => {
  it('a tap on the pill’s own edge puts the caret in the field; a key inside the pill keeps its own tap', async () => {
    show();
    const field = (await screen.findByRole('textbox', { name: /Message Varsity team/ })) as HTMLTextAreaElement;
    const pill = field.closest<HTMLElement>('.ch-ms-comp__field')!;
    field.blur();
    expect(document.activeElement).not.toBe(field);
    fireEvent.click(pill);
    expect(document.activeElement).toBe(field);
    field.blur();
    fireEvent.click(pill.querySelector('button')!);
    expect(document.activeElement).not.toBe(field);
  });
});
