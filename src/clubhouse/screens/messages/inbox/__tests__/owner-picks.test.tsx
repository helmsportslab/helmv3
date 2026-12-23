import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChMessagesApi } from '../../api/types';
import type { ChAnnouncement, ChConv } from '../../model';
import { ConvRowButton } from '../ConvRowButton';
import { AckCard, ackCardTitle } from '../AckCard';
import { convRowLabel, newCountLabel, nextUnreadId } from '../model';
import { mayTakeOptionArrow, useNextUnreadKey } from '../next-unread-key';
import { accessibleName as computeAccessibleName, expectLabelInName } from '../../../../__tests__/label-in-name';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));

afterEach(cleanup);

const conv = (over: Partial<ChConv>): ChConv => ({
  id: 'c1', group: false, title: 'Maya Reyes', subtitle: '', memberIds: [], memberCount: 2,
  unread: 0, lastAt: '2026-12-03T14:00:00.000Z', lastSenderId: null, lastText: '', creatorId: 'me', ...over,
});
const api = (over: Partial<ChMessagesApi> = {}) =>
  ({
    convs: [], now: '2026-12-03T15:00:00.000Z', timeZone: 'America/New_York', clock: '12', people: {},
    viewer: { userId: 'me', role: 'player' }, directory: [{ userId: 'eli', name: 'Eli Park', role: 'player' }], members: [],
    selectedId: null, select: vi.fn(), ...over,
  }) as unknown as ChMessagesApi;
const rowOf = (c: ChConv, a = api()) => {
  const { container } = render(<ConvRowButton api={a} c={c} onOpen={() => {}} bind={{} as never} plain />);
  return container.querySelector('.ch-ms-row') as HTMLElement;
};

describe('71502 MSG-6 a muted conversation', () => {
  it('shows a hollow unread dot (filled when not muted)', () => {
    expect(rowOf(conv({ unread: 2, muted: true })).querySelector('.ch-msv-dot')!.classList.contains('is-muted')).toBe(true);
    cleanup();
    expect(rowOf(conv({ unread: 2 })).querySelector('.ch-msv-dot')!.classList.contains('is-muted')).toBe(false);
  });
});

describe('70104 MSG-9 a busy group says how many messages are new', () => {
  // Item 34 (Nick, 23 Dec 2026): a number on every unread row, where it was only a busy group's.
  it('every unread row says its number: a group, a direct thread, one, muted, and marked only (as 1)', () => {
    expect(newCountLabel(conv({ group: true, unread: 4 }))).toBe('4 new');
    expect(newCountLabel(conv({ group: true, channel: true, unread: 140 } as Partial<ChConv>))).toBe('99+ new');
    expect(newCountLabel(conv({ group: true, unread: 1 }))).toBe('1 new');
    expect(newCountLabel(conv({ unread: 5 }))).toBe('5 new');
    expect(newCountLabel(conv({ group: true, unread: 5, muted: true }))).toBe('5 new');
    expect(newCountLabel(conv({ unread: 0, markedUnread: true }))).toBe('1 new');
    expect(newCountLabel(conv({ unread: 0 }))).toBeNull();
  });

  it('leads the row’s preview line', () => {
    const row = rowOf(conv({ group: true, title: 'Travel squad', unread: 4, lastText: 'Bus at 6', lastSenderId: 'eli' }));
    expect(row.querySelector('.ch-ms-row__new')!.textContent).toBe('4 new · ');
  });
});

describe('71807 MSG-7 each row reads who, how many unread, and what was last said', () => {
  it('composes one name for VoiceOver', () => {
    const row = rowOf(conv({ group: true, title: 'Travel squad', unread: 3, lastText: 'Bus at 6', lastSenderId: 'eli', muted: true }));
    // The name VoiceOver reads (a hidden sentence in the row, ConvRowButton.tsx), not an attribute.
    expect(computeAccessibleName(row)).toMatch(/^Travel squad, 3 unread, Eli: Bus at 6, .+, muted$/);
    // WCAG 2.5.3 (axe label-content-name-mismatch, red in CI since 3 Dec): no aria-label for the drawn row, which runs
    // title, time, "N new", sender and text with no spaces between, to disagree with; the name opens with the title.
    expectLabelInName(row, 'Travel squad');
  });

  it('a busy group that is not muted says its count once, as unread, never as part of what was said', () => {
    cleanup();
    const row = rowOf(conv({ group: true, title: 'Travel squad', unread: 4, lastText: 'Bus at 6', lastSenderId: 'eli' }));
    const label = computeAccessibleName(row);
    expect(label).toMatch(/^Travel squad, 4 unread, Eli: Bus at 6, [^,]+$/);
    expect(label).not.toMatch(/new/);
  });

  it('marked unread, your own last message, and a poll read in words', () => {
    expect(convRowLabel(conv({ markedUnread: true }), { sender: 'You', preview: 'See you there', time: '2:00 PM' })).toBe('Maya Reyes, marked unread, You: See you there, 2:00 PM');
    expect(convRowLabel(conv({ lastIsPoll: true }), { preview: 'Which tee time?' })).toBe('Maya Reyes, Poll: Which tee time?');
  });
});

describe('72002 MSG-8 Option-Down', () => {
  const list = [
    conv({ id: 'a', unread: 0 }),
    conv({ id: 'b', unread: 2, muted: true }),
    conv({ id: 'c', unread: 1 }),
    conv({ id: 'd', unread: 0, markedUnread: true }),
  ];
  it('goes to the next unread in the rail’s order (pinned first), skipping muted and the open one, wrapping once', () => {
    expect(nextUnreadId(list, [], 'a')).toBe('c');
    expect(nextUnreadId(list, [], 'c')).toBe('d');
    expect(nextUnreadId(list, [], 'd')).toBe('c');
    expect(nextUnreadId(list, ['d'], null)).toBe('d');
    expect(nextUnreadId([conv({ id: 'a' })], [], 'a')).toBeNull();
  });

  it('never takes the keys in a text field, empty or not, wherever the caret is', () => {
    const field = document.createElement('textarea');
    expect(mayTakeOptionArrow(field)).toBe(false);
    field.value = 'Running late';
    field.setSelectionRange(field.value.length, field.value.length);
    expect(mayTakeOptionArrow(field)).toBe(false);
    expect(mayTakeOptionArrow(document.createElement('input'))).toBe(false);
    expect(mayTakeOptionArrow(document.createElement('button'))).toBe(true);
  });

  it('opens the next unread, and Option-Up goes back; a plain arrow or a busy field is left alone', () => {
    const a = api({ convs: list, selectedId: 'a' } as Partial<ChMessagesApi>);
    function Probe() {
      useNextUnreadKey(a);
      return <textarea aria-label="Message" defaultValue="half a thought" />;
    }
    render(<Probe />);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(a.select).not.toHaveBeenCalled();
    const field = screen.getByRole('textbox') as HTMLTextAreaElement;
    field.setSelectionRange(field.value.length, field.value.length);
    fireEvent.keyDown(field, { key: 'ArrowDown', altKey: true });
    expect(a.select).not.toHaveBeenCalled();
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    const item = document.body.appendChild(menu).appendChild(document.createElement('button'));
    fireEvent.keyDown(item, { key: 'ArrowDown', altKey: true });
    expect(a.select).not.toHaveBeenCalled();
    menu.remove();
    fireEvent.keyDown(window, { key: 'ArrowDown', altKey: true });
    expect(a.select).toHaveBeenLastCalledWith('c');
    (a as { selectedId: string }).selectedId = 'c';
    fireEvent.keyDown(window, { key: 'ArrowUp', altKey: true });
    expect(a.select).toHaveBeenLastCalledWith('a');
  });
});

describe('70103 MSG-2 what waits on you leads the inbox', () => {
  const ann = (over: Partial<ChAnnouncement>): ChAnnouncement => ({
    id: 'n1', title: 'Bus times', body: 'Bus leaves at 6:15.', urgent: false, publishedAt: null, requiresAck: true, ackCount: 0, total: 9,
    acknowledgedByMe: false, taskCount: 0, completedTaskCount: 0, docCount: 0, ...over,
  });

  it('one card for a player, newest first, with Acknowledge and Open; gone once nothing waits', async () => {
    const acknowledge = vi.fn(async () => true);
    const selectAnn = vi.fn();
    const a = api({ announcements: [ann({ id: 'n2', title: 'Uniform check' }), ann({})], acknowledge, selectAnn } as Partial<ChMessagesApi>);
    const view = render(<AckCard api={a} />);
    expect(screen.getByRole('region', { name: '2 need your acknowledgement' })).toBeTruthy();
    expect(screen.getByRole('heading').textContent).toBe('Uniform check');
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(selectAnn).toHaveBeenCalledWith('n2');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' })); });
    expect(acknowledge).toHaveBeenCalledWith('n2');
    view.rerender(<AckCard api={api({ announcements: [ann({ acknowledgedByMe: true })] } as Partial<ChMessagesApi>)} />);
    expect(document.querySelector('[data-ch-ack-card]')).toBeNull();
  });

  it('a coach never sees it, and a search hides it', () => {
    render(<AckCard api={api({ announcements: [ann({})], viewer: { userId: 'me', role: 'coach' } } as Partial<ChMessagesApi>)} />);
    expect(document.querySelector('[data-ch-ack-card]')).toBeNull();
    render(<AckCard api={api({ announcements: [ann({})] } as Partial<ChMessagesApi>)} q="bus" />);
    expect(document.querySelector('[data-ch-ack-card]')).toBeNull();
    expect(ackCardTitle(1)).toBe('Needs your acknowledgement');
  });
});
