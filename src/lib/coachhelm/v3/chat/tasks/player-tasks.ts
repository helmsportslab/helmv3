/**
 * CoachHelm chat: what a player's own Ask can do (owner, 11 Dec 2026: "players should be able to act, starting with RSVP").
 *
 *   rsvp_event                 `respondToEvent` (golf/actions/calendar-events.ts), the action Calendar's and Home's Going /
 *                              Maybe / Can't go buttons call. Going, maybe or not going; the action reads the player from the
 *                              session and applies every rule Calendar does (class meetings, invite-only meetings, the
 *                              deadline, a started or cancelled event, active membership).
 *   acknowledge_announcement   `acknowledgeAnnouncement` (golf/actions/communication.ts), the action Home's and Team Hub's
 *                              "Got it" calls. Only an announcement that asks for acknowledgement and that the player has not
 *                              acknowledged yet, read with Team Hub's own player read (`get_player_hub_announcements`).
 *
 * Every card waits for the player's own Confirm, then the same 8 second Undo window a coach's card has, exactly like a coach's
 * task (`engine/tasks.ts`); the ledger row is the player's (migration 20261211130000). Nothing here takes a player id from the
 * model: there is no player id in either input, the plan reads the player from the session's context, and the app's actions read
 * them from the session again when they write. A note on a reply is not offered: the app has no player note on an RSVP, and the
 * database clears one a player writes (20261203120000).
 *
 * Not built here, deliberately: answering a poll. A vote is written by the browser itself (`use-message-responses.ts`, an upsert
 * on `golf_message_responses`), so there is no server path of the app's own to call, and a second way to vote would be a second
 * set of rules. That waits for the vote to move into a shared server function.
 */
import 'server-only';
import { z } from 'zod';
import { acknowledgeAnnouncement } from '@/app/golf/actions/communication';
import { respondToEvent } from '@/app/golf/actions/calendar-events';
import { repliesCloseAt } from '@/lib/calendar/reply-lock';
import { formatNoticeWhen } from '@/lib/calendar/timezone';
import { keyOf } from '../action-planners';
import { CoachContextError } from '../context';
import { isPlayerContext, type ChatTool, type PlayerChatContext, type TaskTool, type ToolContext } from '../engine/tool';
import { NOTHING_SENT, done, failed, list, now, settle, type StoredProposal } from './kit';

/** A player's task is a player's: a coach's context is refused before anything is read. */
export function playerOnly(ctx: ToolContext): PlayerChatContext {
  if (!isPlayerContext(ctx.who)) throw new CoachContextError('Only a player can do that, for themselves.', 403);
  return ctx.who;
}

/** The stored card names the player it was planned for; a commit in anyone else's session refuses it. */
function samePlayer(ctx: ToolContext, stored: { player_id: string }): boolean {
  return isPlayerContext(ctx.who) && ctx.who.player_id === stored.player_id;
}

// ---------------------------------------------------------------------------------------------------------------------
// rsvp_event
// ---------------------------------------------------------------------------------------------------------------------

const REPLY = { going: 'accepted', maybe: 'tentative', not_going: 'declined' } as const;
type Reply = keyof typeof REPLY;
const REPLY_WORDS: Record<Reply, string> = { going: 'Going', maybe: 'Maybe', not_going: 'Not going' };
const STATUS_WORDS: Record<string, string> = { accepted: 'Going', tentative: 'Maybe', declined: 'Not going', pending: 'No reply yet' };

const RsvpInput = z.strictObject({
  event_id: z.string().uuid().describe('From get_schedule.'),
  reply: z.enum(['going', 'maybe', 'not_going']),
});
type RsvpInput = z.infer<typeof RsvpInput>;
const RsvpStored = z.object({ event_id: z.string().uuid(), player_id: z.string().min(1), status: z.enum(['accepted', 'tentative', 'declined']), reply: z.enum(['going', 'maybe', 'not_going']), title: z.string(), when: z.string() });

/** The reasons Calendar refuses a reply, said before a card is offered. `respondToEvent` checks them all again when it writes. */
function closedReason(e: { status: string | null; start_time: string; end_time: string | null; all_day: boolean | null; rsvp_deadline: string | null }, at: number, timeZone: string): string | null {
  if (e.status === 'cancelled') return 'This event has been cancelled, so replies are closed.';
  const closes = repliesCloseAt(e, timeZone);
  if (closes !== null && closes <= at) return 'This event has already started, so replies are locked.';
  if (e.rsvp_deadline && Date.parse(e.rsvp_deadline) < at) return 'The reply deadline for this event has passed.';
  return null;
}

export const rsvpEventTool: TaskTool<RsvpInput, StoredProposal> = {
  kind: 'task',
  name: 'rsvp_event',
  description: 'Reply to one of your team\'s events for the player: going, maybe or not going. Shows them a card to confirm; their coaches see the reply.',
  input: RsvpInput,
  progress: (i) => (i.reply === 'not_going' ? 'Preparing your reply: not going' : i.reply === 'maybe' ? 'Preparing your reply: maybe' : 'Preparing your reply: going'),
  plan: async (ctx, input) => {
    const me = playerOnly(ctx);
    const { data: event, error } = await ctx.sb
      .from('golf_events')
      .select('id, title, team_id, start_time, end_time, all_day, location, status, rsvp_deadline, requires_rsvp, event_type')
      .eq('id', input.event_id)
      .maybeSingle();
    if (error) throw new Error('The event could not be read just now. Try again in a moment.');
    if (!event || event.team_id !== me.team_id) throw new Error('That event is not on your team\'s calendar. Read the schedule again.');
    if (event.event_type === 'class') throw new Error('Class meetings do not take replies.');
    const closed = closedReason(event, Date.now(), me.timezone);
    if (closed) throw new Error(closed);
    const { data: mine, error: mineError } = await ctx.sb.from('golf_event_attendance').select('status').eq('event_id', event.id).eq('player_id', me.player_id).maybeSingle();
    if (mineError) throw new Error('Your reply could not be read just now. Try again in a moment.');
    const status = REPLY[input.reply];
    const before = mine?.status ?? 'pending';
    if (before === status) throw new Error(`You are already down as ${REPLY_WORDS[input.reply].toLowerCase()} for ${event.title}. Nothing needs changing.`);
    const when = formatNoticeWhen(event.start_time, event.all_day, me.timezone);
    const words = REPLY_WORDS[input.reply];
    return {
      action: `Reply ${words.toLowerCase()}`,
      summary: `Reply ${words.toLowerCase()} to ${event.title}, ${when}.`,
      facts: [
        { label: 'Event', value: event.title },
        { label: 'When', value: `${when}${event.location ? ` at ${event.location}` : ''}` },
        { label: 'Your reply', value: before === 'pending' ? words : `${words} (was ${STATUS_WORDS[before] ?? 'No reply yet'})` },
        ...(event.rsvp_deadline ? [{ label: 'Replies close', value: formatNoticeWhen(event.rsvp_deadline, false, me.timezone) }] : []),
        { label: 'Who sees it', value: 'Your coaches see your reply on the event. Teammates see only the totals.' },
        { label: 'Who is told', value: 'The coach who made the event gets a note in the app.' },
      ],
      affects: [{ kind: 'event', id: event.id, label: event.title }],
      notifications: ['The coach who made the event gets a note in the app.'],
      missing: [],
      idempotency_key: keyOf(['rsvp_event', event.id, status]),
      ...NOTHING_SENT,
      // No `visible_to`: its words are a coach's ("Coaches only", players never see it), and the player sees their own reply.
      visible_note: 'Your coaches see your reply on the event, and the coach who made it gets a note in the app. Teammates see only the totals.',
      undo: { window: true, after: 'Change your reply in Calendar until replies close.' },
      tool: 'rsvp_event',
      input: { event_id: event.id, player_id: me.player_id, status, reply: input.reply, title: event.title, when, asked: input },
      planned_at: now(),
    };
  },
  commit: async (ctx, proposal) => {
    const name = 'rsvp_event';
    const parsed = RsvpStored.safeParse(proposal.input);
    if (!parsed.success) return failed(name, 'This card could not be read back, so it was not run. Nothing was changed.', false, 'card_out_of_date');
    const s = parsed.data;
    if (!samePlayer(ctx, s)) return failed(name, 'This card is not yours to confirm. Nothing was changed.', false);
    const words = REPLY_WORDS[s.reply].toLowerCase();
    return settle({
      action: name,
      nothing: 'Nothing was changed.',
      where: 'Calendar',
      look: async () => {
        const { data, error } = await ctx.sb.from('golf_event_attendance').select('status').eq('event_id', s.event_id).eq('player_id', s.player_id).maybeSingle();
        if (error) return null;
        return data?.status === s.status;
      },
      write: async () => respondToEvent(s.event_id, s.status),
      // Calendar's own refusals (a deadline, a started or cancelled event, a class meeting, not on the team): said as the action says them.
      refusal: (answer) => (answer.code && answer.code !== 'write_failed' ? (answer.error ?? null) : null),
      receipt: () => done(name, `You are down as ${words} for ${s.title}, ${s.when}.`, [{ kind: 'rsvp', count: 1, id: s.event_id, href: `/golf/dashboard/calendar?event=${s.event_id}`, label: s.title }]),
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// acknowledge_announcement
// ---------------------------------------------------------------------------------------------------------------------

const AckInput = z.strictObject({
  title: z.string().trim().min(1).max(200).optional().describe('Words from its title, as they said them. Leave out when they did not say which.'),
});
type AckInput = z.infer<typeof AckInput>;
const AckStored = z.object({ announcement_id: z.string().uuid(), player_id: z.string().min(1), title: z.string() });

type HubAnnouncement = { id: string; title: string; created_at: string | null };

/** Team Hub's own read of the player's announcements: the ones that ask for acknowledgement and are not acknowledged yet. Null when it could not be read. */
async function waitingForMe(ctx: ToolContext, me: PlayerChatContext): Promise<HubAnnouncement[] | null> {
  const { data, error } = await ctx.sb.rpc('get_player_hub_announcements', { p_team_id: me.team_id, p_player_id: me.player_id });
  if (error) return null;
  if (data == null) return [];
  if (!Array.isArray(data)) return null;
  return (data as Array<Record<string, unknown>>)
    .filter((a) => a && typeof a.id === 'string' && a.requires_acknowledgement === true && a.has_player_acknowledged !== true)
    .map((a) => ({ id: a.id as string, title: typeof a.title === 'string' && a.title.trim() ? a.title.trim() : 'Post from your coach', created_at: typeof a.created_at === 'string' ? a.created_at : null }))
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
}

const quoted = (titles: readonly string[]) => list(titles.map((t) => `“${t}”`));

export const acknowledgeAnnouncementTool: TaskTool<AckInput, StoredProposal> = {
  kind: 'task',
  name: 'acknowledge_announcement',
  description: 'Acknowledge an announcement from the coach that asks the player to, for the player. Shows them a card to confirm; their coaches see it.',
  input: AckInput,
  progress: () => 'Preparing your acknowledgement',
  plan: async (ctx, input) => {
    const me = playerOnly(ctx);
    const waiting = await waitingForMe(ctx, me);
    if (!waiting) throw new Error('Your announcements could not be read just now. Try again in a moment.');
    if (waiting.length === 0) throw new Error('No announcement is waiting for you to acknowledge.');
    const wanted = input.title?.toLowerCase();
    const matches = wanted ? waiting.filter((a) => a.title.toLowerCase().includes(wanted)) : waiting;
    if (matches.length === 0) throw new Error(`None of the announcements waiting for you matches that. Waiting: ${quoted(waiting.map((a) => a.title))}.`);
    if (matches.length > 1) throw new Error(`More than one announcement is waiting for you: ${quoted(matches.map((a) => a.title))}. Ask which one.`);
    const a = matches[0]!;
    return {
      action: 'Acknowledge',
      summary: `Acknowledge “${a.title}”.`,
      facts: [
        { label: 'Announcement', value: a.title },
        ...(a.created_at ? [{ label: 'Posted', value: formatNoticeWhen(a.created_at, true, me.timezone) }] : []),
        { label: 'Who sees it', value: 'Your coaches see that you acknowledged it, and when.' },
        { label: 'Who is told', value: 'Nobody gets a notification.' },
      ],
      affects: [],
      notifications: ['Nobody gets a notification.'],
      missing: [],
      idempotency_key: keyOf(['acknowledge_announcement', a.id]),
      ...NOTHING_SENT,
      visible_note: 'Your coaches see that you acknowledged it, and when. Nobody gets a notification.',
      undo: { window: true, after: 'Once saved, an acknowledgement cannot be taken back in the app.' },
      tool: 'acknowledge_announcement',
      input: { announcement_id: a.id, player_id: me.player_id, title: a.title, asked: input },
      planned_at: now(),
    };
  },
  commit: async (ctx, proposal) => {
    const name = 'acknowledge_announcement';
    const parsed = AckStored.safeParse(proposal.input);
    if (!parsed.success) return failed(name, 'This card could not be read back, so it was not run. Nothing was changed.', false, 'card_out_of_date');
    const s = parsed.data;
    if (!samePlayer(ctx, s)) return failed(name, 'This card is not yours to confirm. Nothing was changed.', false);
    return settle({
      action: name,
      nothing: 'Nothing was changed.',
      where: 'Team Hub',
      look: async () => {
        const { data, error } = await ctx.sb.from('golf_announcement_acknowledgements').select('id').eq('announcement_id', s.announcement_id).eq('player_id', s.player_id).maybeSingle();
        if (error) return null;
        return Boolean(data);
      },
      write: async () => acknowledgeAnnouncement(s.announcement_id),
      receipt: () => done(name, `You acknowledged “${s.title}”.`, [{ kind: 'acknowledgement', count: 1, id: s.announcement_id, href: '/golf/dashboard/team-hub', label: s.title }]),
    });
  },
};

/** A player's tasks, in one fixed order (the order is part of the player's cached prefix: a new one goes at the end). */
export function playerTaskTools(): ChatTool[] {
  return [rsvpEventTool, acknowledgeAnnouncementTool] as ChatTool[];
}
