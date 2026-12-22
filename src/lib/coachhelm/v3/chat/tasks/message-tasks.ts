/**
 * CoachHelm chat: closing a poll the coach sent.
 *
 *   close_poll   `closeGolfPoll` (golf/actions/message-polls.ts): voting ends now. Only the poll's own sender may close it
 *                (the action's rule, read first here). Nothing is sent; the poll card in the thread reads closed.
 *
 * The app has no way to reopen a poll, so the card says the Undo window is the only way back. The poll id comes from
 * `get_messages` with the thread's id.
 */
import 'server-only';
import { z } from 'zod';
import { closeGolfPoll } from '@/app/golf/actions/message-polls';
import { parsePollPayload, pollState, pollWaiting, tallyPoll } from '@/lib/golf/message-polls';
import { keyOf } from '../action-planners';
import type { ChatTool, TaskTool } from '../engine/tool';
import { NOTHING_SENT, coachOnly, done, failed, list, now, plural, settle, type StoredProposal } from './kit';

const CloseInput = z.strictObject({ poll_id: z.string().uuid().describe('From get_messages with the thread.') });
type CloseInput = z.infer<typeof CloseInput>;
const CloseStored = z.object({ poll_id: z.string().uuid(), question: z.string(), thread_id: z.string().uuid(), thread: z.string() });
const threadHref = (id: string) => `/golf/dashboard/messages?conversation=${id}`;

export const closePollTool: TaskTool<CloseInput, StoredProposal> = {
  kind: 'task',
  name: 'close_poll',
  description: 'Close a poll the coach sent, so nobody can vote any more. Nobody is told; the app cannot reopen it.',
  input: CloseInput,
  progress: () => 'Preparing to close the poll',
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const { data: m, error } = await ctx.sb.from('golf_messages').select('id, sender_id, kind, payload, is_deleted, conversation_id').eq('id', input.poll_id).maybeSingle();
    if (error) throw new Error('The poll could not be read just now. Try again in a moment.');
    const poll = m && m.kind === 'poll' && !m.is_deleted ? parsePollPayload(m.payload) : null;
    if (!m || !poll) throw new Error('That poll is not there any more. Read the thread again.');
    const { data: conv, error: convError } = await ctx.sb.from('golf_conversations').select('id, title, team_id, golf_conversation_participants(user_id)').eq('id', m.conversation_id).eq('team_id', who.team_id).maybeSingle();
    if (convError) throw new Error('The thread could not be read just now. Try again in a moment.');
    if (!conv || conv.team_id !== who.team_id) throw new Error('That poll is not in one of your team’s threads.');
    if (m.sender_id !== who.user_id) throw new Error('Only the person who sent a poll can close it, and this one is not yours.');
    const state = pollState(poll, Date.now());
    if (state !== 'open') throw new Error(`“${poll.question}” is already ${state === 'closed' ? 'closed' : 'over: its end time has passed'}.`);
    const members = ((conv.golf_conversation_participants ?? []) as Array<{ user_id: string }>).map((p) => p.user_id);
    const { data: votes, error: votesError } = await ctx.sb.from('golf_message_responses').select('message_id, user_id, choice').eq('message_id', m.id);
    if (votesError) throw new Error('The poll’s answers could not be read just now. Try again in a moment.');
    const tally = tallyPoll(poll, votes ?? [], m.id, who.user_id);
    const waitingIds = pollWaiting(tally, members).filter((id) => id !== who.user_id);
    const { data: players } = waitingIds.length ? await ctx.sb.from('golf_players').select('id, user_id').in('user_id', waitingIds) : { data: [] };
    const waiting = (players ?? []).flatMap((p) => {
      const name = who.roster.find((r) => r.id === p.id)?.name;
      return name ? [name] : [];
    });
    const unnamed = waitingIds.length - waiting.length;
    const title = conv.title ?? 'the thread';
    return {
      action: 'Close the poll',
      summary: `Close “${poll.question}” in ${title}.`,
      facts: [
        { label: 'Poll', value: poll.question },
        { label: 'Thread', value: title },
        { label: 'Answers so far', value: `${plural(tally.voterCount, 'person', 'people')}: ${poll.options.map((o) => `${o.label} ${tally.counts[o.id] ?? 0}`).join(', ')}` },
        { label: 'Cannot answer after this', value: waitingIds.length ? `${waiting.length ? list(waiting) : ''}${unnamed > 0 ? `${waiting.length ? ' and ' : ''}${plural(unnamed, 'other member')}` : ''}` : 'Nobody: everyone has answered.' },
        { label: 'Who is told', value: 'Nobody. The poll reads closed in the thread.' },
      ],
      affects: [],
      notifications: ['Nobody is told.'],
      missing: [],
      idempotency_key: keyOf(['close_poll', m.id]),
      ...NOTHING_SENT,
      visible_to: 'recipients',
      visible_note: 'Everyone in the thread sees the poll as closed, with its results.',
      undo: { window: true, after: 'None after the window: the app cannot reopen a poll.' },
      tool: 'close_poll',
      input: { poll_id: m.id, question: poll.question, thread_id: conv.id, thread: title, asked: input },
      planned_at: now(),
    };
  },
  commit: async (ctx, proposal) => {
    const name = 'close_poll';
    coachOnly(ctx);
    const parsed = CloseStored.safeParse(proposal.input);
    if (!parsed.success) return failed(name, 'This card could not be read back, so it was not run. Nothing was changed.', false, 'card_out_of_date');
    const s = parsed.data;
    return settle({
      action: name,
      nothing: 'Nothing was changed.',
      where: 'the thread in Messages',
      look: async () => {
        const { data, error } = await ctx.sb.from('golf_messages').select('payload').eq('id', s.poll_id).maybeSingle();
        if (error || !data) return null;
        return Boolean(parsePollPayload(data.payload)?.closedAt);
      },
      write: async () => closeGolfPoll(s.poll_id),
      receipt: () => done(name, `The poll “${s.question}” is closed.`, [{ kind: 'poll', count: 1, href: threadHref(s.thread_id), label: s.thread }]),
    });
  },
};

/** In a fixed order. Coach surfaces only; the registry defers it. */
export function messageTaskTools(): ChatTool[] {
  return [closePollTool] as ChatTool[];
}
