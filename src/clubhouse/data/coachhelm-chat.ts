
import { readAskKnows } from '@/lib/coachhelm/v3/chat/ask-knows';
import { resolvePlayerChatContext } from '@/lib/coachhelm/v3/chat/player-context';
import { readBucket } from '@/lib/coachhelm/v3/chat/player-allowance';
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { fromUntyped } from '@/lib/supabase/untyped';
import type { Database, Json } from '@/lib/types/database';
import { getCoachChatContext, getCoachProgramPulse } from '@/lib/coachhelm/v3/chat/request-cache';
import { coverageLine, generalOpeners } from '@/lib/coachhelm/v3/chat/program-pulse';
import { restoreUIMessages } from '@/lib/coachhelm/v3/chat/restore';
import { stampCreated } from './coachhelm-chat-days';
import { askForChatTeam, chatTeamColumnMissing, noteChatTeamMissing } from '@/lib/coachhelm/v3/chat/persistence';
import { teamLabelAmong } from '@/lib/golf/team-theme';
import { feedbackTableMissing, isFeedbackRating, isFeedbackReason, type AnswerRatingValue } from '@/lib/coachhelm/v3/chat/feedback';
import type { ChatMessage, ChatMessageStatus, ChatRole, ToolCallRecord, ToolResultRecord } from '@/lib/coachhelm/v3/chat/types';
import { isCountableRound } from '@/lib/golf/round-countable';
import { withCanonicalRoundTotal } from '@/lib/golf/round-total';
import { chLogServer } from '../lib/track-server';
import { loadAskDigestCard } from './ask-digest';
import { askLinkHref } from './coachhelm-chat-links';
import { countsForScoring, lastTenFloor } from './season';
import { pulseItemsThatStand, pulseMissing } from './coachhelm-shape';
import {
  buildAskSuggestions,
  buildPlayerSuggestions,
  conversationTitle,
  noRoundsFrom,
  pulseToFindings,
  type ChAskData,
  type ChAskLoad,
  type ChAskPulse,
  type ChAskTeam,
  type ChAskThread,
} from './coachhelm-chat-shape';

export type * from './coachhelm-chat-shape';

/**
 * Ask CoachHelm (Clubhouse P013, the Ask sub-tab of /golf/dashboard/coachhelm; docs/clubhouse/drafts/intelligence.md
 * section 3.5). The inputs are the ones the production Ask page reads (`loadChatTab`), through the same request-cached
 * getters the dashboard layout already resolved, so nothing is read twice:
 *
 *   - the chat context (team, zone, the active roster) and the program pulse (`getCoachChatContext`, `getCoachProgramPulse`);
 *   - the coach's conversations and the requested thread, which row-level security already limits to the coach's own.
 *
 * Only a coach reaches this loader (the route checks the session first). A read that fails says so, in its own field, and
 * is never drawn as "nothing": the context failing is `failed`, the pulse failing is `pulse: null`, the list failing is
 * `conversations.error`, a thread whose messages did not read is `threadFailed`.
 *
 * A coach on two teams sees both teams' chats in History, grouped by the team each was started for, and opening one brings the page to
 * its team (`FollowChatTeam`), because the tools read the active team's data. A chat from before chats kept their team has none.
 */

type Supabase = SupabaseClient<Database>;

const log = (what: string, err: unknown) => chLogServer('coachhelm.ask', what, err, 'coachhelm');

/** History lists this many chats, newest first; a thread opens with its newest this-many messages (the route pages older). */
const CONVERSATION_LIMIT = 100;
const MESSAGE_PAGE = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A chat's columns with its team, or without it where the held column (20261223230000) is not there yet. */
async function withChatTeam<R extends { data: unknown; error: { code: string; message: string } | null }>(columns: string, read: (columns: string) => PromiseLike<R>): Promise<R> {
  if (askForChatTeam()) {
    const res = await read(`${columns}, team_id`);
    if (!chatTeamColumnMissing(res.error)) return res;
    noteChatTeamMissing();
  }
  return read(columns);
}

interface ConversationRow {
  id: string;
  title: string | null;
  updated_at: string;
  team_id?: string | null;
}

/** The chats, each still with its team's id: `chatTeams` puts the names to them. */
async function readConversations(sb: Supabase): Promise<{ rows: ConversationRow[]; error: boolean }> {
  const res = await withChatTeam('id, title, updated_at', (columns) =>
    fromUntyped(sb, 'golf_coachhelm_chat_conversations')
      .select(columns)
      // A deleted chat is archived (soft delete, restorable by Undo): it leaves History at once.
      .is('archived_at', null)
      .order('pinned', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(CONVERSATION_LIMIT),
  );
  if (res.error) {
    log('conversations', res.error);
    return { rows: [], error: true };
  }
  return { rows: (res.data ?? []) as unknown as ConversationRow[], error: false };
}

/**
 * The names of the teams these chats belong to. Only a coach with another team's chats costs a read; a team whose name did not read (or
 * is no longer this coach's to read) is left out, and its chats are listed as chats without a team.
 */
async function chatTeams(sb: Supabase, active: { id: string; name: string; gender?: string | null }, ids: ReadonlyArray<string | null | undefined>): Promise<Map<string, ChAskTeam>> {
  const others = [...new Set(ids.filter((id): id is string => !!id && id !== active.id))];
  let teams = [active];
  if (others.length > 0) {
    const { data, error } = await sb.from('golf_teams').select('id, name, gender').in('id', others);
    if (error) log('chat teams', error);
    teams = [active, ...(data ?? [])];
  }
  return new Map(teams.map((t) => [t.id, { id: t.id, label: teamLabelAmong(t, teams) }]));
}

interface MessageRow {
  id: string;
  conversation_id: string;
  role: string;
  content: string | null;
  tool_calls: Json | null;
  tool_results: Json | null;
  cost_usd: number | null;
  created_at: string;
  client_turn_id: string | null;
  status: string | null;
  ui_parts: Json | null;
}

type ThreadRead = { kind: 'found'; thread: ChAskThread; teamId: string | null } | { kind: 'missing' } | { kind: 'failed' };

/**
 * The coach's own thumbs on one chat's answers (RLS: a rater reads only their own rows). A read that fails draws the thumbs empty,
 * which costs nothing but a rating the coach can give again; the table not being there yet (the held migration) is not logged.
 */
async function readRatings(sb: Supabase, conversationId: string): Promise<Record<string, AnswerRatingValue> | null> {
  const res = await fromUntyped(sb, 'golf_coachhelm_chat_feedback').select('message_id, rating, reason').eq('conversation_id', conversationId).limit(500);
  if (res.error) {
    if (!feedbackTableMissing(res.error)) log('ratings', res.error);
    return null;
  }
  const out: Record<string, AnswerRatingValue> = {};
  for (const row of (res.data ?? []) as Array<{ message_id?: unknown; rating?: unknown; reason?: unknown }>) {
    if (typeof row.message_id === 'string' && isFeedbackRating(row.rating)) out[row.message_id] = { rating: row.rating, reason: isFeedbackReason(row.reason) ? row.reason : null };
  }
  return out;
}

/** One conversation and its messages. A conversation that isn't there (or isn't this coach's: RLS hides it) is `missing`. */
async function readThread(sb: Supabase, id: string): Promise<ThreadRead> {
  // A deleted chat is gone from here too: its link reads as missing, as a send to it is refused as gone.
  const conv = await withChatTeam('id, title', (columns) => fromUntyped(sb, 'golf_coachhelm_chat_conversations').select(columns).eq('id', id).is('archived_at', null).maybeSingle());
  if (conv.error) {
    log('thread', conv.error);
    return { kind: 'failed' };
  }
  if (!conv.data) return { kind: 'missing' };
  const chat = conv.data as unknown as { id: string; title: string | null; team_id?: string | null };
  const [msgs, ratings] = await Promise.all([
    fromUntyped(sb, 'golf_coachhelm_chat_messages')
      .select('id, conversation_id, role, content, tool_calls, tool_results, cost_usd, created_at, client_turn_id, status, ui_parts')
      .eq('conversation_id', id)
      // The newest page, read newest first so a long chat keeps its latest turns under the row cap, then set oldest first.
      .order('created_at', { ascending: false })
      // One more than a page, to know whether there is anything older than the page that is drawn.
      .limit(MESSAGE_PAGE + 1),
    readRatings(sb, id),
  ]);
  if (msgs.error) {
    log('messages', msgs.error);
    return { kind: 'failed' };
  }
  const newestFirst = (msgs.data ?? []) as MessageRow[];
  const hasEarlier = newestFirst.length > MESSAGE_PAGE;
  // The extra row is the oldest: it is not drawn, and the cursor for "Earlier messages" is the oldest row that is.
  const page = hasEarlier ? newestFirst.slice(0, MESSAGE_PAGE) : newestFirst;
  const rows = [...page].reverse().map(
    (row): ChatMessage => ({
      id: row.id,
      conversation_id: row.conversation_id,
      role: row.role as ChatRole,
      content: row.content,
      tool_calls: (row.tool_calls as unknown as ToolCallRecord[] | null) ?? null,
      tool_results: (row.tool_results as unknown as ToolResultRecord[] | null) ?? null,
      cost_usd: row.cost_usd,
      created_at: row.created_at,
      client_turn_id: row.client_turn_id ?? null,
      status: (row.status as ChatMessageStatus | null) ?? null,
      ui_parts: Array.isArray(row.ui_parts) ? (row.ui_parts as unknown as Json[]) : null,
    }),
  );
  const oldest = rows[0];
  return {
    kind: 'found',
    teamId: chat.team_id ?? null,
    thread: {
      id: chat.id,
      title: conversationTitle(chat.title),
      messages: stampCreated(restoreUIMessages(rows, { steps: true }), rows),
      earlier: hasEarlier && oldest ? { before: oldest.created_at } : null,
      // A failed ratings read draws the thumbs empty (display only, logged in readRatings).
      ratings: ratings ?? {},
    },
  };
}

/**
 * Everything the Ask view draws. `conversationId` is `?c=`: a value that is not an id at all is a conversation that will
 * not open (`notFound`), never silently a new chat.
 */
export async function loadAskCoachHelm({ conversationId }: { conversationId?: string | null } = {}): Promise<ChAskLoad> {
  let ctx: Awaited<ReturnType<typeof getCoachChatContext>>;
  try {
    ctx = await getCoachChatContext();
  } catch (err) {
    log('context', err);
    return { status: 'failed' };
  }
  // A roster that did not read is empty because it could not be read, not because nobody is on the team: it is the context that
  // failed ("Ask couldn't load your program", with Try again), never "Add players to ask CoachHelm".
  if (ctx.roster_failed) {
    log('roster', new Error('the active roster did not read'));
    return { status: 'failed' };
  }
  if (ctx.roster.length === 0) return { status: 'noRoster', teamName: ctx.team_name };

  const asked = conversationId?.trim() || null;
  const wanted = asked && UUID.test(asked) ? asked : null;
  const sb = await createClient();
  const [pulse, conversations, thread, digest] = await Promise.all([
    getCoachProgramPulse(),
    readConversations(sb),
    wanted ? readThread(sb, wanted) : Promise.resolve(null),
    // The newest post-event digest (held table: null until it is applied, and null on a failed read).
    loadAskDigestCard(sb, ctx.coach_id, ctx.team_id, ctx.timezone),
  ]);

  const teams = await chatTeams(sb, { id: ctx.team_id, name: ctx.team_name, gender: ctx.gender }, [...conversations.rows.map((r) => r.team_id), thread?.kind === 'found' ? thread.teamId : null]);
  const teamOf = (id: string | null | undefined): ChAskTeam | null => (id ? (teams.get(id) ?? null) : null);

  // A pulse some of whose reads failed: an item made from a failed read is not drawn (no rounds read is "no player has a round"), the
  // coverage line and the counts behind the openers come from rounds that were not read, and what is left says what is missing.
  const missing = pulseMissing(pulse?.failed);
  const roundsFailed = !!pulse?.failed?.includes('rounds');
  const pulseData: ChAskPulse | null = pulse
    ? {
        findings: pulseToFindings(pulseItemsThatStand(pulse.items, pulse.failed), askLinkHref),
        coverage: roundsFailed ? null : coverageLine(pulse),
        // Formatted here, in the team's zone: a browser-side format of the same instant disagrees with the server render.
        asOfLabel: new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: ctx.timezone }).format(new Date(pulse.as_of)),
        ...(missing.length > 0 ? { missing } : {}),
      }
    : null;
  // The openers read the rounds counts; with the rounds unread they are the ones that assert nothing ("Brief me"), not "no rounds yet".
  const counted = pulse && roundsFailed ? { ...pulse, players_without_rounds: 0, players_with_recent_rounds: 0 } : pulse;

  const data: ChAskData = {
    coachId: ctx.coach_id,
    team: teams.get(ctx.team_id),
    teamName: ctx.team_name,
    timezone: ctx.timezone,
    nowIso: new Date().toISOString(),
    players: ctx.roster.map((p) => ({ id: p.id, name: p.name })),
    suggestions: counted
      ? buildAskSuggestions({ openers: generalOpeners(counted, ctx.team_name), recentCovered: counted.players_with_recent_rounds, rosterCount: ctx.roster.length })
      : buildAskSuggestions({ openers: [], recentCovered: 0, rosterCount: ctx.roster.length }),
    pulse: pulseData,
    noRounds: noRoundsFrom(pulse),
    setup: { rosterCount: ctx.roster.length, scheduledThisWeek: pulse && pulse.upcoming_week_events !== undefined ? pulse.upcoming_week_events > 0 : null },
    conversations: { list: conversations.rows.map((r) => ({ id: r.id, title: conversationTitle(r.title), updatedAt: r.updated_at, team: teamOf(r.team_id) })), error: conversations.error },
    thread: thread?.kind === 'found' ? { ...thread.thread, team: teamOf(thread.teamId) } : null,
    notFound: (!!asked && !wanted) || thread?.kind === 'missing',
    threadFailed: thread?.kind === 'failed',
    knows: await askKnows(sb, ctx, wanted),
    firstName: await coachFirstName(sb, ctx.coach_id),
    digest,
  };
  return { status: 'ready', data };
}

/** The greeting's name, from the coach's own row. A read that fails only costs the name: the greeting says "Coach". */
async function coachFirstName(sb: Awaited<ReturnType<typeof createClient>>, coachId: string): Promise<string | undefined> {
  const { data, error } = await sb.from('golf_coaches').select('full_name').eq('id', coachId).maybeSingle();
  if (error) {
    log('coach name', error);
    return undefined;
  }
  return data?.full_name?.trim().split(/\s+/)[0] || undefined;
}

/**
 * A player's own open focus areas for Ask's home. An empty list is an answer: the player has none. A read that failed is NOT that
 * answer, so it comes back as `undefined` and `focus` is left off the data ("not known"): the home draws no focus lines, and nothing
 * downstream can take a failed read for "this player has no focus areas".
 */
async function playerFocus(sb: Awaited<ReturnType<typeof createClient>>, playerId: string): Promise<ChAskData['focus']> {
  const { data, error } = await sb.from('golf_player_focus_areas').select('title, outcome_status').eq('player_id', playerId).eq('status', 'active').order('priority', { ascending: true }).limit(3);
  if (error) {
    log('player focus', error);
    return undefined;
  }
  return (data ?? []).map((f) => ({ text: f.title, ask: `How is ${f.title} going for me?`, trend: f.outcome_status === 'improved' ? 'up' : f.outcome_status === 'worsened' ? 'warn' : undefined }));
}

/** The newest rounds looked through for the openers: enough to find three that count behind a run of practice. */
const OWN_ROUNDS_READ = 40;

/**
 * The player's rounds of the last twelve months, as far as the openers need them: how many completed, and how many of those are in their
 * figures (the rounds "last 10" reads). A failed read counts none, and is logged: the home then offers only the week, never a question the
 * data may not answer.
 */
async function playerRounds(sb: Awaited<ReturnType<typeof createClient>>, playerId: string, timezone: string): Promise<{ all: number; counting: number }> {
  const { data, error } = await sb
    .from('golf_rounds')
    .select('id, round_type, holes_played, total_score, score_to_par, front_nine, back_nine, total_putts')
    .eq('player_id', playerId)
    .eq('status', 'completed')
    .eq('is_test', false)
    .gte('round_date', lastTenFloor(new Date(), timezone))
    .order('round_date', { ascending: false })
    .limit(OWN_ROUNDS_READ);
  if (error) {
    log('player rounds', error);
    return { all: 0, counting: 0 };
  }
  const rounds = data ?? [];
  return { all: rounds.length, counting: rounds.filter((r) => countsForScoring(r) && isCountableRound(withCanonicalRoundTotal(r))).length };
}

/** Tone and facts, only with Ask v2 on; a missing column or table (HM2 held) is null and the controls stay hidden. */
async function askKnows(sb: Awaited<ReturnType<typeof createClient>>, ctx: { coach_id: string; team_id: string }, conversationId: string | null): Promise<ChAskData['knows']> {

  const k = await readAskKnows(sb, { coachId: ctx.coach_id, teamId: ctx.team_id, conversationId }).catch((err: unknown) => {
    log('knows', err);
    return null;
  });
  return k ? { ...k, teamId: ctx.team_id } : null;
}

/** A player's Ask: new chat each visit until HM3, no team pulse, and only their own name. No bucket (HM4 held) is no Ask. */
export async function loadAskPlayer(): Promise<ChAskLoad> {
  const sb = await createClient();
  let ctx: Awaited<ReturnType<typeof resolvePlayerChatContext>>;
  try {
    ctx = await resolvePlayerChatContext(sb);
  } catch (err) {
    log('player context', err);
    return { status: 'failed', player: true };
  }
  const bucket = await readBucket(ctx.player_id, ctx.timezone);
  if (!bucket) {
    log('player bucket', new Error('the weekly Ask allowance did not read'));
    return { status: 'failed', player: true };
  }
  const [rounds, focus] = await Promise.all([playerRounds(sb, ctx.player_id, ctx.timezone), playerFocus(sb, ctx.player_id)]);
  return {
    status: 'ready',
    data: {
      teamName: ctx.team_name,
      timezone: ctx.timezone,
      nowIso: new Date().toISOString(),
      players: [],
      suggestions: buildPlayerSuggestions(rounds.all, rounds.counting),
      pulse: null,
      noRounds: false,
      conversations: { list: [], error: false },
      thread: null,
      notFound: false,
      threadFailed: false,
      role: 'player',
      allowance: bucket,
      // The player's context carries the display name only; 'You' is its stand-in for a profile with no name.
      firstName: ctx.roster[0]?.name && ctx.roster[0].name !== 'You' ? ctx.roster[0].name.split(' ')[0] : undefined,
      focus,
    },
  };
}
