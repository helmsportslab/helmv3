import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * CB-4 (owner pick, 3 Dec 2026): holding a conversation on the phone shows a preview of it above its menu, without
 * marking it read. Business rule: opening the preview never writes a read receipt or `last_read_at` (no
 * markGolfMessagesAsRead, no setRead, no select, which is what opens a thread and marks it), and leaves the unread dot and
 * this device's own unread mark as they were. Only a tap on the preview (or Open conversation) opens the thread.
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
const markRead = vi.hoisted(() => vi.fn());
// Every write the messages hook can make: none of them may run.
vi.mock('@/app/golf/actions/messages', () => ({
  markGolfMessagesAsRead: markRead,
  sendGolfMessage: vi.fn(),
  updateGolfMessage: vi.fn(),
  deleteGolfMessage: vi.fn(),
  getGolfActiveTeamConversationIds: vi.fn(),
  getGolfConversationParticipantIdentities: vi.fn(),
}));

import '../../../../__tests__/dialog-polyfill';
import { messagesCacheKey, type MessageWithReadStatus } from '@/hooks/golf/use-golf-messages';
import { __resetCachedResourcesForTests, clearAllCachedResources, writeCachedResource } from '@/lib/golf/client-resource-cache';
import { CTX_HOLD_MS } from '../../../../ui/ContextMenu';
import { placeGlassPreview } from '../../overlays/GlassMenu';
import type { ChMessagesApi } from '../../api/types';
import { readMarkedUnread, writeMarkedUnread } from '../../marked-unread';
import type { ChConv } from '../../model';
import { ConvRow } from '../ConvRow';
import { convPreview, previewMessages } from '../ConvPreview';

const select = vi.fn();
const setRead = vi.fn(async () => true);
const api = {
  selectedId: null,
  select,
  setRead,
  now: new Date('2026-10-18T12:00:00Z'),
  timeZone: 'America/New_York',
  viewer: { userId: 'me', role: 'coach', name: 'Coach' },
  directory: [],
  members: null,
  convs: [],
  deleteConversation: null,
} as unknown as ChMessagesApi;
const sam: ChConv = { id: 'c1', group: false, title: 'Sam Whitfield', subtitle: 'Junior', memberIds: ['sam'], memberCount: 2, unread: 1, lastAt: '2026-10-13T18:05:00Z', lastSenderId: 'sam', lastText: 'Can I miss Thursday lift for a lab?', creatorId: null };

const msg = (id: string, sender: string, content: string, at: string): MessageWithReadStatus =>
  ({ id, conversation_id: 'c1', sender_id: sender, content, created_at: at, is_deleted: false, has_attachments: false }) as unknown as MessageWithReadStatus;

let rect: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  select.mockClear();
  setRead.mockClear();
  markRead.mockClear();
  __resetCachedResourcesForTests();
  clearAllCachedResources();
  sessionStorage.clear();
  localStorage.clear();
  // The phone: no hover pointer, so the row takes the long press.
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
  // The row sits low enough on the screen for the preview to have room above it.
  rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const r = { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 };
    if ((this as HTMLElement).classList?.contains('ch-ms-row')) return { ...r, top: 420, bottom: 492, left: 0, width: 390, height: 72, right: 390, y: 420 } as DOMRect;
    return r as DOMRect;
  });
});
afterEach(() => {
  rect.mockRestore();
  cleanup();
  vi.useRealTimers();
});

function mount(c: ChConv = sam) {
  render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <ConvRow api={api} c={c} phone />
      </div>
    </LazyMotion>,
  );
  return screen.getAllByRole('button', { name: /Sam Whitfield/ })[0]!;
}
const holdRow = (row: HTMLElement) => {
  fireEvent.pointerDown(row, { pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 120, clientY: 450 });
  act(() => void vi.advanceTimersByTime(CTX_HOLD_MS));
};
const preview = () => screen.queryByRole('button', { name: 'Open conversation with Sam Whitfield' });

describe('the hold’s preview (CB-4)', () => {
  it('shows the newest messages above the menu, read-only, and opening it writes no read receipt and clears no unread', () => {
    writeCachedResource(messagesCacheKey('c1', 'me'), [
      msg('m1', 'me', 'Lift is at 6:30 Thursday', '2026-10-13T15:00:00Z'),
      msg('m2', 'sam', 'Can I miss Thursday lift for a lab?', '2026-10-13T18:05:00Z'),
    ]);
    writeMarkedUnread('me', new Set(['c1']));
    const stored = localStorage.getItem(Object.keys(localStorage).find((k) => localStorage.getItem(k)?.includes('c1')) ?? '');
    const row = mount();
    expect(row.querySelector('.ch-msv-dot')).not.toBeNull();
    holdRow(row);

    const card = preview()!;
    expect(card).toBeTruthy();
    // Its content is its description; the menu is still the menu.
    const desc = document.getElementById(card.getAttribute('aria-describedby')!)!;
    expect(desc.textContent).toContain('Lift is at 6:30 Thursday');
    expect(desc.textContent).toContain('Can I miss Thursday lift for a lab?');
    expect(desc.textContent).toContain('Still unread. Tap to open the conversation.');
    expect(screen.getByRole('menu', { name: 'Actions for Sam Whitfield' })).toBeTruthy();

    // The business rule: seeing it wrote nothing.
    expect(markRead).not.toHaveBeenCalled();
    expect(setRead).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
    expect(row.querySelector('.ch-msv-dot')).not.toBeNull();
    expect([...readMarkedUnread('me')]).toEqual(['c1']);
    expect(localStorage.getItem(Object.keys(localStorage).find((k) => localStorage.getItem(k)?.includes('c1')) ?? '')).toBe(stored);

    // Escape closes it with the menu, and still nothing was written.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(preview()).toBeNull();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(markRead).not.toHaveBeenCalled();
    expect(setRead).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  });

  it('a tap on the preview opens the thread, which is what marks it read', () => {
    holdRow(mount());
    fireEvent.click(preview()!);
    expect(select).toHaveBeenCalledWith('c1');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('a right click and the VoiceOver key open the menu alone; the preview is the hold’s', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Sam Whitfield' }));
    expect(screen.getByRole('menu', { name: 'Actions for Sam Whitfield' })).toBeTruthy();
    expect(preview()).toBeNull();
  });

  it('with nothing known of the conversation (its last message failed to load) the hold opens the menu without a preview', () => {
    holdRow(mount({ ...sam, lastText: '', lastFailed: true }));
    expect(screen.getByRole('menu', { name: 'Actions for Sam Whitfield' })).toBeTruthy();
    expect(preview()).toBeNull();
  });
});

describe('previewMessages', () => {
  const cached = [msg('m1', 'me', 'Lift is at 6:30', '2026-10-13T15:00:00Z'), msg('m2', 'sam', 'Can I miss it?', '2026-10-13T18:05:00Z')];
  it('the cached page’s newest messages, oldest first, when it is as new as the row', () => {
    expect(previewMessages({ ...sam, lastText: 'Can I miss it?' }, 'me', cached).map((m) => [m.text, m.mine])).toEqual([
      ['Lift is at 6:30', true],
      ['Can I miss it?', false],
    ]);
  });
  it('a page older than the row’s last message gives way to that message alone, so nothing in between is skipped', () => {
    expect(previewMessages({ ...sam, lastAt: '2026-10-14T09:00:00Z', lastText: 'Never mind, lab moved' }, 'me', cached).map((m) => m.text)).toEqual(['Never mind, lab moved']);
  });
  it('no page: the row’s last message; nothing known: nothing', () => {
    expect(previewMessages(sam, 'me', null).map((m) => m.text)).toEqual(['Can I miss Thursday lift for a lab?']);
    expect(previewMessages({ ...sam, lastText: '' }, 'me', null)).toEqual([]);
  });
  it('keeps the newest three, decodes as the thread does, and leaves out deleted, failed and pending rows', () => {
    const rows = [
      msg('a', 'sam', 'one', '2026-10-13T10:00:00Z'),
      msg('b', 'sam', 'two', '2026-10-13T11:00:00Z'),
      { ...msg('x', 'sam', 'gone', '2026-10-13T11:30:00Z'), is_deleted: true },
      msg('c', 'sam', 'it&#x27;s three', '2026-10-13T12:00:00Z'),
      { ...msg('p', 'me', 'sending', '2026-10-13T12:30:00Z'), pending: true },
      msg('d', 'me', 'four', '2026-10-13T18:05:00Z'),
    ] as MessageWithReadStatus[];
    expect(previewMessages({ ...sam, lastText: 'four' }, 'me', rows).map((m) => m.text)).toEqual(['two', 'it\u0027s three', 'four']);
  });
});

describe('messages-02: what the viewer hid since', () => {
  it('leaves hidden messages out of the preview and keeps a covered one’s neutral line', () => {
    const rows = [msg('a', 'sam', 'fine', '2026-10-13T10:00:00Z'), msg('b', 'sam', 'reported words', '2026-10-13T11:00:00Z'), msg('c', 'sam', 'covered words', '2026-10-13T18:05:00Z')];
    writeCachedResource(messagesCacheKey('c1', 'me'), rows);
    const safety = { status: 'ready', visibility: ({ id }: { id: string }) => (id === 'b' ? 'hidden' : id === 'c' ? 'covered' : 'shown') };
    const preview = convPreview({ ...api, safety } as unknown as ChMessagesApi, sam, () => {});
    render(<>{preview?.content}</>);
    expect(document.body.textContent).toContain('fine');
    expect(document.body.textContent).toContain('Message from someone you blocked');
    expect(document.body.textContent).not.toMatch(/reported words|covered words/);
  });

  it('shows nobody else’s words while the list of blocked people can’t be read', () => {
    writeCachedResource(messagesCacheKey('c1', 'me'), [msg('b', 'sam', 'their words', '2026-10-13T18:05:00Z')]);
    const at = (status: string) => convPreview({ ...api, safety: { status, visibility: () => 'shown' } } as unknown as ChMessagesApi, sam, () => {});
    expect(at('ready')).not.toBeNull();
    expect(at('loading')).toBeNull();
    expect(at('failed')).toBeNull();
  });
});

describe('placeGlassPreview', () => {
  it.each([
    // row top, menu flipped up, menu top, screen height, safe top: foot and max height, or no room
    [420, false, 500, 844, 47, { bottom: 432, maxHeight: 240 }],
    [200, false, 280, 844, 47, { bottom: 652, maxHeight: 137 }],
    [150, false, 230, 844, 47, null],
    [700, true, 400, 844, 47, { bottom: 452, maxHeight: 240 }],
  ])('row at %i, menu up %s at %i: %o', (top, up, menuTop, h, safeTop, want) => {
    expect(placeGlassPreview({ top }, { up, top: menuTop, left: 8 }, { h, safeTop })).toEqual(want);
  });
});
