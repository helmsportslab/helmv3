import { LazyMotion, domAnimation } from 'motion/react';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Motion audit 2026-12-03, S2/B4: Messages' non-visible mount reads (whether a conversation can be hidden, the open
 * thread's mute and members) wait for an arriving page to land (chAfterArrival), so their replies and re-renders never
 * land a long task in the push's frames. What the page shows (the inbox, the thread) draws at once.
 */

// P-10: the team's class day is read on this screen; these tests are not about it, so it reads as not there yet.
vi.mock('../../../lib/use-class-day', async (orig) => ({
  ...(await orig<object>()),
  useTeamClassDay: () => ({ day: null, status: 'idle', now: null, refetch: async () => {} }),
  useMyClassDay: () => ({ day: null, status: 'idle', now: null, refetch: async () => {} }),
}));
vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams() }));
vi.mock('@/clubhouse/lib/use-now', () => ({ useNow: () => null }));
vi.mock('@/clubhouse/screens/messages/use-conversation-pins', async () => {
  const { usePinned } = await import('../pinned');
  return { useConversationPins: (viewer: string, team: string, ids: readonly string[], enabled: boolean) => usePinned(viewer, team, ids, enabled) };
});
vi.mock('@/clubhouse/screens/messages/use-row-mutes', () => ({ isMutedRow: () => false, useRowMutes: () => ({ muted: null, refresh: () => {} }) }));
vi.mock('@/clubhouse/screens/messages/use-typing-by-conversation', () => ({ useTypingByConversation: () => new Map() }));
vi.mock('@/clubhouse/screens/messages/typing-channel', async (orig) => ({ ...(await orig<object>()), usePrivateTyping: () => ({ typingUserIds: [], send: () => {} }) }));
vi.mock('@/clubhouse/lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));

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
  files: { getPendingAttachmentSend: vi.fn(async () => null), retryPendingAttachmentSend: vi.fn(async () => ({ success: true })), sendMessageWithAttachments: vi.fn(async () => ({ success: true })) },
}));
vi.mock('@/hooks/golf/use-golf-messages', () => ({ useGolfConversations: () => live.convs, useGolfMessages: () => live.msgs }));
vi.mock('@/hooks/golf/use-message-reactions', async (orig) => ({ ...(await orig<object>()), useMessageReactions: () => live.reactions }));
vi.mock('@/hooks/golf/use-message-responses', () => ({
  useMessageResponses: () => ({ rows: [], error: null, ready: true, pending: new Set<string>(), refresh: vi.fn(async () => {}), vote: vi.fn(async () => ({ ok: true })) }),
}));
vi.mock('@/app/golf/actions/message-polls', () => ({ sendGolfPoll: vi.fn(), closeGolfPoll: vi.fn() }));
vi.mock('@/hooks/golf/use-message-attachments', () => ({ useMessageAttachments: () => live.files }));
const a = vi.hoisted(() => ({ getAnnouncementsWithMeta: vi.fn(async () => ({ announcements: [] })), getAnnouncementDetail: vi.fn() }));
vi.mock('@/app/golf/actions/messages', () => ({
  markGolfMessagesAsRead: vi.fn(),
  createGolfConversation: vi.fn(),
  createGolfTeamBroadcast: vi.fn(),
  getGolfConversationParticipantIdentities: vi.fn(async () => ({ participants: [] })),
  getGolfMessageAttachments: vi.fn(),
  leaveGolfGroup: vi.fn(),
  searchGolfMessages: vi.fn(async () => ({ results: [] })),
  addGolfGroupMember: vi.fn(),
  getGolfGroupAddCandidates: vi.fn(async () => ({ candidates: [] })),
}));
vi.mock('@/app/golf/actions/message-safety', () => ({
  // Nobody blocked, nothing reported: the block list has to answer before a thread draws (safety.ts).
  getGolfMessageSafety: vi.fn(async () => ({ success: true, available: true, blockedUserIds: [], reportedMessageIds: [] })),
  blockGolfUser: vi.fn(), unblockGolfUser: vi.fn(), reportGolfMessage: vi.fn(), moderateDeleteGolfMessage: vi.fn(),
}));
vi.mock('@/app/golf/actions/conversation-hide', () => ({ canHideGolfConversations: vi.fn(async () => false), hideGolfConversation: vi.fn() }));
vi.mock('@/app/golf/actions/message-attachments', () => ({ getGolfConversationFiles: vi.fn(async () => ({ files: [] })) }));
vi.mock('@/app/golf/actions/message-mute', () => ({ getGolfConversationMute: vi.fn(async () => ({ success: true, data: { muted: false, until: null } })), setGolfConversationMute: vi.fn() }));
vi.mock('@/app/golf/actions/announcements', () => ({
  completeAnnouncementTask: vi.fn(),
  createEnrichedAnnouncement: vi.fn(),
  getAnnouncementDetail: a.getAnnouncementDetail,
  getAnnouncementsWithMeta: a.getAnnouncementsWithMeta,
}));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn() }));

import type { ChMessagesData } from '@/clubhouse/data/messages';
import { Messages } from '../Messages';
import { CH_ARRIVING } from '@/clubhouse/lib/nav-motion';
import { canHideGolfConversations } from '@/app/golf/actions/conversation-hide';
import { getGolfConversationMute } from '@/app/golf/actions/message-mute';
import { ToastProvider } from '@/clubhouse/ui/Toast';
import '@/clubhouse/__tests__/dialog-polyfill';

const data: ChMessagesData = {
  role: 'coach',
  viewerUserId: 'me',
  viewerName: 'Maya Reyes',
  viewerPlayerId: null,
  teamId: 't1',
  teamName: 'Varsity',
  timeZone: 'America/New_York',
  now: '2026-10-14T18:40:00Z',
  directory: [{ userId: 'jonah', name: 'Jonah Okafor', role: 'player', subtitle: 'Sophomore', playerId: 'p-jonah' }],
  directoryError: false,
};
const team = { id: 'team', title: 'Varsity team', participant_ids: ['me', 'jonah'], participant_count: 2, unread_count: 0, last_message: { content: 'Bus at 6:15', created_at: '2026-10-14T18:00:00Z', sender_id: 'me' }, creator_id: 'me' };

function show() {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Messages data={data} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = '';
  HTMLElement.prototype.animate = (() => ({ cancel: () => {}, pause: () => {}, play: () => {}, finish: () => {}, finished: Promise.resolve(), onfinish: null })) as never;
  HTMLElement.prototype.getAnimations = (() => []) as never;
  window.matchMedia = ((q: string) => ({ matches: /min-width/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
  vi.mocked(canHideGolfConversations).mockClear();
  vi.mocked(getGolfConversationMute).mockClear();
  live.convs.conversations = [team];
});
afterEach(() => document.querySelector(`[${CH_ARRIVING}]`)?.remove());

/** A page the push is still bringing in, outside the screen's own tree (the shell marks the arriving page). */
function arriving() {
  const page = document.createElement('div');
  page.setAttribute(CH_ARRIVING, '');
  document.body.appendChild(page);
  return page;
}

describe('Messages · mount work waits for the push to land (S2/B4)', () => {
  it('draws the inbox and the thread at once while a page arrives, and starts the hidden reads only once it has landed', async () => {
    const page = arriving();
    show();
    // Visible: the conversation and the thread it opens are on screen at once.
    await waitFor(() => expect(document.querySelector('.ch-ms-rail button.ch-ms-row')).not.toBeNull());
    await waitFor(() => expect(document.querySelector('.ch-ms-comp textarea')).not.toBeNull());
    // Hidden: nothing read yet.
    expect(canHideGolfConversations).not.toHaveBeenCalled();
    expect(getGolfConversationMute).not.toHaveBeenCalled();
    await act(async () => {
      page.removeAttribute(CH_ARRIVING);
      await Promise.resolve();
    });
    await waitFor(() => expect(canHideGolfConversations).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getGolfConversationMute).toHaveBeenCalledWith('team'));
  });

  it('with nothing arriving (the desktop, a tab switch) the reads start at once', async () => {
    show();
    await waitFor(() => expect(canHideGolfConversations).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getGolfConversationMute).toHaveBeenCalledWith('team'));
  });
});
