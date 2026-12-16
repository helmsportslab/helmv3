import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));

import { createRef } from 'react';
import { ThreadScroller } from '../thread/ThreadScroller';
import { QuickActions } from '../details-v2';
import type { ChConv, ChMsg } from '../model';
import type { ChMessagesApi } from '../MessagesView';
import { SeenByReceipt } from '../seen-by';

afterEach(cleanup);

const SENT = '2026-10-24T18:14:00.000Z';
const msg = (over: Partial<ChMsg> = {}): ChMsg => ({ id: 'm1', senderId: 'ava', text: 'Bus at 6:15', at: SENT, mine: true, seen: false, failed: null, edited: false, deleted: false, hasAttachments: false, ...over });
const marks = new Map(Object.entries({ ava: SENT, eli: '2026-10-24T18:20:00Z', sam: null }));
const player = { viewer: { userId: 'ava', role: 'player', name: 'Ava' }, receipts: { status: 'ready', marks, retry: vi.fn() }, directory: [{ userId: 'eli', name: 'Eli Brandt', role: 'player' }, { userId: 'sam', name: 'Sam Reed', role: 'player' }], now: SENT, timeZone: 'America/New_York', clock: '12', msgs: [] } as unknown as ChMessagesApi;
const conv = (over: Partial<ChConv> = {}): ChConv => ({ id: 'c1', group: false, title: 'Eli Brandt', subtitle: '', memberIds: ['eli'], memberCount: 2, unread: 0, lastAt: null, lastSenderId: null, lastText: '', creatorId: null, ...over });
const mute = { muted: false, busy: false, setMute: vi.fn(), setChoosing: vi.fn(), choosing: false } as never;
const noop = () => undefined;

/** Messages MSG-ROLE-02 and MSG-HOLDSEEN-02, as the demo player. */
describe('Seen by, as a player', () => {
  it('shows on your own message', () => {
    render(<SeenByReceipt api={player} m={msg()} />);
    expect(document.body.textContent).toMatch(/Seen by/);
  });
  it('is absent from the DOM on someone else’s', () => {
    const { container } = render(<SeenByReceipt api={player} m={msg({ mine: false, senderId: 'eli' })} />);
    expect(container.textContent).toBe('');
  });
  it('a read time and a count, never a figure', () => {
    render(<SeenByReceipt api={player} m={msg()} />);
    expect(document.body.textContent).not.toMatch(/SG|strokes|average|\bavg\b/i);
  });
});

/** MSG-ROLE-04: no link to a teammate's stats in front of a player (SHARED-11). */
describe('the Profile action', () => {
  const tiles = (profileHref: string | null, c = conv()) =>
    render(<QuickActions api={player} conv={c} mute={mute} profileHref={profileHref} onSearch={noop} onFiles={noop} onAdd={noop} onLeave={noop} />);
  it('is absent with no href, which is every player’s case', () => {
    tiles(null);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText('Profile')).toBeNull();
    expect(document.body.innerHTML).not.toContain('/golf/dashboard/stats');
  });
  it('the caller’s href is what draws it', () => {
    tiles('/golf/dashboard/stats?player=p1');
    expect(screen.getByRole('link', { name: 'Profile' }).getAttribute('href')).toBe('/golf/dashboard/stats?player=p1');
  });
  it('a group offers Leave to a member and Add to its maker', () => {
    tiles(null, conv({ group: true, creatorId: 'someone' }));
    expect(screen.getByRole('button', { name: 'Leave' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    cleanup();
    tiles(null, conv({ group: true, creatorId: 'ava' }));
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
  });
});

/**
 * #2958 (was MSG-FRESH-02 and 03): an empty conversation draws no canned starters, for a coach or a player, and an empty
 * direct conversation and an empty group draw the same component: one quiet line that names who it is with.
 */
describe('an empty conversation', () => {
  const CANNED = [
    'Can you send me your card from today?', 'Nice round. What clicked?', 'Can we meet before practice Monday?',
    'Can we find time to talk this week?', 'Here’s my round from today', 'Quick question about practice',
  ];
  const empty = (role: 'coach' | 'player', c: ChConv) => {
    const api = { ...player, viewer: { ...player.viewer, role }, msgs: [], msgsLoading: false, msgsError: false, msgsStale: false, typing: false, refetchMsgs: noop } as unknown as ChMessagesApi;
    return render(<ThreadScroller api={api} conv={c} scroller={createRef<HTMLDivElement>()} className="ch-ms-scroll" items={[]} renderBubble={() => null} renderTyping={() => null} />);
  };
  it('has no starter text and no buttons, for a coach or a player', () => {
    for (const role of ['coach', 'player'] as const) {
      const { container } = empty(role, conv());
      for (const s of CANNED) expect(screen.queryByText(s)).toBeNull();
      expect(container.querySelectorAll('button')).toHaveLength(0);
      expect(container.querySelector('[class*="hello"]')).toBeNull();
      cleanup();
    }
  });
  it('a direct conversation and a group draw the same empty, each naming who it is with', () => {
    const dm = empty('coach', conv()).container.querySelector('[data-ch-code="CH-7304"]')!;
    expect(dm.textContent).toBe('No messages with Eli yet');
    const dmShape = dm.outerHTML.replace(/>[^<]*</g, '><');
    cleanup();
    const group = empty('coach', conv({ group: true, title: 'Qualifiers' })).container.querySelector('[data-ch-code="CH-7304"]')!;
    expect(group.textContent).toBe('No messages in Qualifiers yet');
    expect(group.outerHTML.replace(/>[^<]*</g, '><')).toBe(dmShape);
  });
});
