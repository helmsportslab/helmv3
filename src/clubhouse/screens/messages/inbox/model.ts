import type { ChClock } from '../../../lib/clock-cookie';
import { dayDiff, parts, clock, monthDay, weekdayShort } from '../model-time';
import type { ChConv } from '../model';
import { firstName } from '../../../lib/names';
import { plural } from '../../../lib/plural';
import { PIN_LIMIT } from '../pin-limit';
import type { ChPins } from '../pinned';

export type ChConvFilter = 'all' | 'unread' | 'groups';

/** The three filters, in the order the well draws them (MSG-104). */
export const INBOX_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'groups', label: 'Groups' },
] as const satisfies ReadonlyArray<{ value: ChConvFilter; label: string }>;

/** Rail time: "2:31 PM", "Yesterday", "Sat", "Oct 8". */
export function railTime(iso: string | null, now: string, timeZone: string, hours: ChClock = '12'): string {
  if (!iso) return '';
  const d = dayDiff(parts(now, timeZone), parts(iso, timeZone));
  if (d <= 0) return clock(iso, timeZone, hours);
  if (d === 1) return 'Yesterday';
  if (d < 7) return weekdayShort(iso, timeZone);
  return monthDay(iso, timeZone);
}

/** Whether a conversation reads as unread: something new in it, or marked unread by the viewer. */
export function isUnread(c: Pick<ChConv, 'unread' | 'markedUnread'>): boolean {
  return c.unread > 0 || !!c.markedUnread;
}

export function filterConvs(convs: ChConv[], filter: ChConvFilter, q: string): ChConv[] {
  const s = q.trim().toLowerCase();
  return convs.filter((c) => (filter === 'unread' ? isUnread(c) : filter === 'groups' ? c.group : true) && (!s || c.title.toLowerCase().includes(s) || c.lastText.toLowerCase().includes(s)));
}

type ChTitled = Pick<ChConv, 'id' | 'title' | 'group' | 'channel' | 'memberCount' | 'creatorId'>;

/**
 * A second line for groups in the list that share a title ("26-27 Group Chat" twice): the member count, else who started
 * each, else a number in list order. Only the rows that collide get one, and only groups (a person's name is their own).
 * Returns id to hint; the row draws it after the title as " · {hint}".
 */
export function titleHints(convs: readonly ChTitled[], nameOf: (userId: string) => string | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const byTitle = new Map<string, ChTitled[]>();
  for (const c of convs) {
    if (!c.group || c.channel) continue;
    const key = c.title.trim().toLowerCase();
    byTitle.set(key, [...(byTitle.get(key) ?? []), c]);
  }
  for (const same of byTitle.values()) {
    if (same.length < 2) continue;
    const members = same.map((c) => `${c.memberCount} members`);
    const makers = same.map((c) => {
      const name = c.creatorId ? nameOf(c.creatorId) : undefined;
      return name ? `started by ${firstName(name)}` : '';
    });
    const distinct = (xs: string[]) => xs.every((x) => x) && new Set(xs).size === xs.length;
    const hints = distinct(members) ? members : distinct(makers) ? makers : members.map((m, i) => `${m}, ${i + 1} of ${same.length}`);
    same.forEach((c, i) => out.set(c.id, hints[i]!));
  }
  return out;
}

/**
 * A thread nobody has written in: no last message at all. The team's channel is never one (it is always listed), nor is
 * a thread whose last message didn't load (CH-7219): that is unknown, not empty.
 */
export function hasNoMessages(c: Pick<ChConv, 'lastText' | 'lastSenderId' | 'channel' | 'lastFailed'>): boolean {
  return !c.channel && !c.lastFailed && !c.lastText && c.lastSenderId === null;
}

/**
 * The list without threads that have no messages ("Test Assistant · No messages yet" is not a conversation; MSG-703 makes one
 * only so the viewer can write the first line). `keep` holds the ones that stay: the open thread, one made or opened this
 * session, a pinned one. They are listed with the "No messages yet" line, as the design's rail draws a new thread.
 */
export function withoutEmptyThreads<T extends Pick<ChConv, 'id' | 'lastText' | 'lastSenderId' | 'channel' | 'lastFailed'>>(convs: readonly T[], keep: (id: string) => boolean): T[] {
  return convs.filter((c) => !hasNoMessages(c) || keep(c.id));
}

/** The Pinned card's threads (06 S-MSG): the team's channel is always first, then the viewer's own pins, three faces in all. */
export function pinnedThreads<T extends { id: string; channel?: boolean }>(convs: readonly T[], pinIds: readonly string[]): T[] {
  const channel = convs.find((c) => c.channel);
  const own = pinIds.map((id) => convs.find((c) => c.id === id)).filter((c): c is T => !!c && c !== channel);
  return (channel ? [channel, ...own] : own).slice(0, 3);
}

/**
 * The pins as the menus and tiles see them (Q-11): the team's channel is always pinned, first, and takes one of the three
 * places, so with a channel on screen a person has two of their own to give. The channel itself has no Pin or Unpin; at
 * the limit, Pin is dimmed and a tap changes nothing. Without a channel the pins are returned as they were.
 */
export function pinsWithChannel(pins: ChPins | undefined, convs: readonly { id: string; channel?: boolean }[]): ChPins | undefined {
  const channel = convs.find((c) => c.channel);
  if (!pins || !channel) return pins;
  const own = pins.ids.filter((id) => id !== channel.id);
  const atLimit = pins.atLimit || own.length >= PIN_LIMIT - 1;
  return {
    ids: pins.ids,
    has: (id) => id === channel.id || pins.has(id),
    atLimit,
    toggle: (id) => {
      if (id === channel.id) return;
      if (atLimit && !pins.has(id)) return;
      pins.toggle(id);
    },
  };
}

/** The Pinned card's tile label (MSG-105): the channel and a group by the name their row in the list shows, a person by first name. */
export function pinLabel(c: Pick<ChConv, 'title' | 'group' | 'channel'>): string {
  return c.channel || c.group ? c.title : firstName(c.title);
}

/**
 * The line a pin's bubblet says (MSG-106): the latest message when someone else sent it, in a direct thread or a group,
 * with no sender prefix; nothing when it is the viewer's own or there is none.
 */
export function bubbletLine(c: Pick<ChConv, 'lastText' | 'lastSenderId'>, viewerId: string): string | null {
  const text = c.lastText.replace(/^Poll: /, '').trim();
  if (!text || c.lastSenderId === viewerId) return null;
  return text;
}

/** What a filter or a search that lists nothing says (MSG-108, MSG-115): the body under the Recent card's "Nothing here" header. */
export function nothingHere(filter: ChConvFilter, q: string): string {
  const term = q.trim();
  if (term) return `No results for “${term}”`;
  return filter === 'unread' ? 'No unread conversations right now.' : filter === 'groups' ? 'No groups right now.' : 'No conversations right now.';
}

/**
 * MSG-9, messages-34: how many new messages a row shows ("4 new"), or null. Every kind of conversation says its number,
 * so the rows add up to the line above the list (`inboxContextDesktop`) and to the menu's badge; only groups with two or
 * more said it before. A muted one (MSG-6: it asks for no attention) and one only marked unread (no number to give) say
 * nothing.
 */
export function newCountLabel(c: Pick<ChConv, 'unread' | 'muted'>): string | null {
  if (c.muted || c.unread < 1) return null;
  return `${c.unread > 99 ? '99+' : c.unread} new`;
}

/**
 * The line above the desktop list: "5 new in 2 chats", the same messages the rows and the menu's badge count
 * (messages-34; it counted chats beside a badge that counted messages, F-0021). With nothing new it says how many chats
 * only marked unread or muted ones hold, else how many conversations there are.
 */
export function inboxContextDesktop(convs: readonly Pick<ChConv, 'unread' | 'markedUnread' | 'muted'>[]): string {
  const fresh = convs.filter((c) => !c.muted && c.unread > 0);
  if (fresh.length) return `${fresh.reduce((n, c) => n + c.unread, 0)} new in ${plural(fresh.length, 'chat')}`;
  const unread = convs.filter(isUnread).length;
  return unread > 0 ? plural(unread, 'unread conversation') : plural(convs.length, 'conversation');
}

/** MSG-C12: the number a pinned tile draws on its coin; empty when the conversation was only marked unread (a dot). */
export function pinUnread(c: Pick<ChConv, 'unread'>): string {
  return c.unread > 99 ? '99+' : c.unread > 0 ? String(c.unread) : '';
}

/** A question mark that ends a sentence, never one inside a link ("…/stats?player=3"). */
const ASKS = /\?(?=["”’')\]]*(?:\s|$))/;

/**
 * Somebody asked this person something and has had no answer: the last message of a one-to-one conversation is the other
 * person's and it asks a question. Only one-to-one: in a group nothing says who was asked. A muted conversation asks for
 * no attention (MSG-6), and a former teammate can't be answered.
 */
export function awaitsReply(c: Pick<ChConv, 'group' | 'channel' | 'muted' | 'former' | 'lastText' | 'lastSenderId' | 'lastIsPoll'>, viewerId: string): boolean {
  if (c.group || c.channel || c.muted || c.former || c.lastIsPoll) return false;
  return !!c.lastSenderId && c.lastSenderId !== viewerId && ASKS.test(c.lastText);
}

/** The tag on that row: "Asked you", and from the next day on how long it has waited. */
export function askedLabel(lastAt: string | null, now: string, timeZone: string): string {
  const days = lastAt ? dayDiff(parts(now, timeZone), parts(lastAt, timeZone)) : 0;
  return days >= 1 ? `Asked you · waiting ${plural(days, 'day')}` : 'Asked you';
}

/** "2 questions for you", beside the line above the list; null when nobody is waiting. */
export function askedCount(convs: readonly ChConv[], viewerId: string): string | null {
  const n = convs.filter((c) => awaitsReply(c, viewerId)).length;
  return n ? `${plural(n, 'question')} for you` : null;
}

/**
 * MSG-7: what VoiceOver reads for an inbox row, in one breath: who, how many unread, what was said last and by whom,
 * when, and that it is muted. `preview` is the line the row draws (typing, the last message, or why there is none).
 */
export function convRowLabel(
  c: Pick<ChConv, 'title' | 'unread' | 'markedUnread' | 'muted' | 'lastIsPoll'>,
  parts: { hint?: string; sender?: string | null; preview: string; time?: string; asked?: string | null },
): string {
  const who = parts.hint ? `${c.title}, ${parts.hint}` : c.title;
  const unread = c.unread > 0 ? `${c.unread} unread` : c.markedUnread ? 'marked unread' : null;
  const text = c.lastIsPoll && !parts.preview.startsWith('Poll') ? `Poll: ${parts.preview}` : parts.preview;
  const said = parts.sender ? `${parts.sender}: ${text}` : text;
  return [who, unread, parts.asked || null, said, parts.time || null, c.muted ? 'muted' : null].filter(Boolean).join(', ');
}

/**
 * MSG-8: the conversation Option-Down opens on the desk: the next unread one after `fromId`, in the rail's own order
 * (pinned first, then recent), wrapping once. A muted conversation is skipped (it asks for no attention, MSG-6), and so
 * is the one already open. Null when nothing else is unread.
 */
export function nextUnreadId(
  convs: readonly Pick<ChConv, 'id' | 'unread' | 'markedUnread' | 'muted' | 'channel'>[],
  pinIds: readonly string[] | null | undefined,
  fromId: string | null,
): string | null {
  const pinned = pinIds ? pinnedThreads(convs, pinIds) : [];
  const order = [...pinned, ...convs.filter((c) => !pinned.includes(c))];
  const at = fromId ? order.findIndex((c) => c.id === fromId) : -1;
  for (let i = 1; i <= order.length; i++) {
    const c = order[(at + i + order.length) % order.length]!;
    if (c.id !== fromId && isUnread(c) && !c.muted) return c.id;
  }
  return null;
}
