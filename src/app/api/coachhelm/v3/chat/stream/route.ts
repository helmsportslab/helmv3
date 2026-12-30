/**
 * CoachHelm chat: the streaming endpoint.
 *
 * The browser sends ONE thing: a new message, or the coach's decision on a waiting card, with the conversation id, a
 * per-turn idempotency key and the surface. The server owns the conversation: it loads the stored model messages,
 * appends, runs the turn (engine/turn.ts) and stores the exact result. Nothing the browser holds is replayed to the
 * model.
 *
 * What this file keeps from the route it replaces:
 *   auth + ownership   the coach comes from the session; the conversation must be theirs; RLS backs both.
 *   gates              CoachHelm on for the coach, the rate limit, and the daily budget before anything is created.
 *   idempotency        a retried `client_turn_id` that already has an answer is sent that answer, not a second run.
 *   leaving            a coach's answer is finished and stored whether or not their browser is still listening; `GET` picks it up again.
 *                      Only Stop (`DELETE`) ends it early.
 *   cost               reported tokens go to `golf_coachhelm_llm_calls` and the day's spend, after the response.
 *   errors             the coach reads a sentence they can act on; provider text never reaches the browser.
 *
 * What is gone: held text, the withheld card, the repair pass, the claims and cites blocks, the client-held thread and
 * everything that patched it (abandoned approvals, dangling tool calls).
 */
import type { NextRequest } from 'next/server';
import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import * as Sentry from '@sentry/nextjs';
import { getDetailedStats } from '@/app/golf/actions/stats-data';
import { filterForFigureWindow, loadPlayerPuttBands, loadPlayersFigures, playerFiguresOver, playerWindow, puttScopeRounds, teamFiguresOver } from '@/clubhouse/data/player-figures';
import { loadQualifierDetail, loadQualifierList } from '@/clubhouse/data/qualifiers';
import { loadRoster } from '@/clubhouse/data/roster';
import { loadRoundReview } from '@/clubhouse/data/round-review';
import { holeRounds } from '@/clubhouse/data/round-scope';
import { loadRoundsLibrary } from '@/clubhouse/data/rounds';
import { groupByPlayer, loadSeasonRounds, seasonStartDate } from '@/clubhouse/data/season';
import { loadRoundCache, loadSgRounds, loadSince } from '@/clubhouse/data/stats-common';
import { withRange, withTypes, type ChFilter } from '@/clubhouse/data/stats-filter';
import { isRoundLevelFallback, loadPlayerProfile } from '@/clubhouse/data/stats-player';
import { loadTeamStats } from '@/clubhouse/data/stats-team';
import { loadTeamRounds } from '@/clubhouse/data/team-rounds';
import { loadTeamStrokesGained } from '@/clubhouse/data/team-sg';
import { loadTournamentsHome, tourContext } from '@/clubhouse/data/tournaments';
import { classifyProviderFault, providerFaultSeverity } from '@/lib/admin/provider-fault';
import { drainCollapsedCount, shouldEmit } from '@/lib/admin/emit-throttle';
import { checkRateLimit, RATE_LIMITS } from '@/lib/auth/rate-limit';
import { AI_CONSENT_REFUSAL, hasAiConsent } from '@/lib/coachhelm/ai-consent';
import { readAiConsentForUsers, readPlayersWhoDeclinedAi } from '@/lib/coachhelm/ai-consent-admin';
import { isCoachHelmEnabledForCoach } from '@/lib/coachhelm/core/gate';
import { linkProposalsToMessage, runOwnerFor } from '@/lib/coachhelm/v3/chat/action-runs';
import { chatCoachOf } from '@/lib/coachhelm/v3/chat/chat-coach';
import { CoachContextError, resolveCoachChatContext, type CoachChatContext } from '@/lib/coachhelm/v3/chat/context';
import { firstTurnNotes, readStandingNotes, toneSentence } from '@/lib/coachhelm/v3/chat/context/notes';
import { turnContext } from '@/lib/coachhelm/v3/chat/context/screen-context';
import { CHAT_MAX_STEPS, MissingModelKeyError, anthropicModelClient, callPromptTokens, chatFeatures, onLongCard, profileFor, promptTokens, turnCostUsd, type UsageTotals } from '@/lib/coachhelm/v3/chat/engine/model';
import { CHAT_STREAM_CONTENT_TYPE, encodeChatEvent, eventsForStoredParts, pendingDecisionKeys, retryBegan, stillAnswering, type ChatErrorKind, type ChatEvent, type ChatScreenEcho } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { stopTurn } from '@/lib/coachhelm/v3/chat/engine/running';
import { leftOutNow, loadConversation, loadTurn, markRetried, markStopped, replayable, stopWasAsked, type LoadedConversation, type TurnRow, withWithdrawnWords } from '@/lib/coachhelm/v3/chat/engine/store';
import { chatTurnResponse, type TurnInput, type TurnSummary } from '@/lib/coachhelm/v3/chat/engine/turn';
import type { ChatSurface, PlayerChatContext, ScreenLoaders } from '@/lib/coachhelm/v3/chat/engine/tool';
import { groundingCheck } from '@/lib/coachhelm/v3/chat/grounding';
import { heldCommitFor } from '@/lib/coachhelm/v3/chat/held-runner';
import { instructionBlocks } from '@/lib/coachhelm/v3/chat/instructions';
import { titleFromAnswer, titleFromQuestion } from '@/lib/coachhelm/v3/chat/conversation-title';
import { claimUserTurn, conversationIdForTurn, createConversation, isUniqueViolation, discardEmptyConversation, getConversation, retitleConversation, touchConversation } from '@/lib/coachhelm/v3/chat/persistence';
import { runPlayerDecision, runPlayerTurn } from '@/lib/coachhelm/v3/chat/player-turn';
import { TEAM_FIGURES_KEY, type PlayerFigures } from '@/lib/coachhelm/v3/chat/read-tools';
import type { StatsScope, StatsWindow, TeamDistancePart } from '@/lib/coachhelm/v3/chat/screen-loaders';
import { toolsFor } from '@/lib/coachhelm/v3/chat/registry';
import { describeTurnError } from '@/lib/coachhelm/v3/chat/turn-error';
import { matchVerified, verifiedHint, type VerifiedMatch } from '@/lib/coachhelm/v3/chat/verified-answers';
import { sweepHeld, undoStopped } from '@/lib/coachhelm/v3/chat/undo-hold';
import { reserveBudget, settleSpend, recordSpend, type BudgetReservation } from '@/lib/coachhelm/v3/llm/budget';
import { buildChatLlmCallRow, ledgerMeasure } from '@/lib/coachhelm/v3/llm/chat-call-row';
import { CHAT_SUGGESTIONS_TASK, estimateCostUsd } from '@/lib/coachhelm/v3/llm/types';
import { writeChatLedgerRow } from '@/lib/coachhelm/v3/chat/ledger';
import { suggestionsModel } from '@/lib/coachhelm/v3/chat/engine/suggestions';
import { recordAi } from '@/lib/observability/metrics';
import { logServerError, logServerEvent } from '@/lib/server-error-logger';
import { costNotesOf, reportUnpriced } from '@/lib/coachhelm/v3/chat/cost-notes';
import { createAdminClient } from '@/lib/supabase/admin';
import { mapWithConcurrency } from '@/lib/supabase/bounded-query';
import { createClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/types/database';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describeError } from '@/lib/utils/describe-error';

export const maxDuration = 120;

// ── The Clubhouse screens' loaders, bound for the chat tools ─────────────────────────────────────────────────────────
// `src/lib` may not import `src/clubhouse`, and only a route file may import a screen's loader, so this is where the
// tools' `ScreenLoaders` meet the real functions. A figure the chat states is read through the loader the screen itself
// calls, for the same window: one number, one source. Each binding resolves to null when its loader throws, so a failed
// read is reported as failed and never as "no data".

type Sb = SupabaseClient<Database>;

const orNull = <A extends unknown[], R>(load: (...args: A) => Promise<R>) => async (...args: A): Promise<R | null> => {
  try {
    return await load(...args);
  } catch {
    return null;
  }
};

/** The Stats page's filter for a window, with the sheet's own filters laid over it when the coach asked for a kind of round or a stretch of days. */
function statsFilter(window: StatsWindow, scope?: StatsScope): ChFilter {
  const f = filterForFigureWindow(window);
  if (!scope) return f;
  const ranged = scope.from || scope.to ? withRange(f, scope.from ?? null, scope.to ?? null) : f;
  return scope.round_type ? withTypes(ranged, [scope.round_type]) : ranged;
}

/** `loadPlayersFigures` with the filter on. That loader takes a window and no filter, so this makes its reads and hands them to its own calculation. */
async function filteredFigures(sb: Sb, timezone: string, ids: string[], window: StatsWindow, scope: StatsScope): Promise<Map<string, PlayerFigures> | null> {
  if (ids.length === 0) return new Map();
  const f = statsFilter(window, scope);
  const start = seasonStartDate(new Date(), timezone);
  const loaded = await loadSgRounds(sb, ids, { surface: 'ask.player_figures', since: loadSince(f, start, timezone) });
  if (loaded.error) return null;
  const byPlayer = groupByPlayer(loaded.rounds);
  const cache = await loadRoundCache(sb, ids.flatMap((id) => holeRounds(playerWindow(byPlayer.get(id) ?? [], f, start)).map((r) => r.id)), 'ask.player_figures');
  if (cache.error) return null;
  const figures = new Map(ids.map((id) => [id, playerFiguresOver(byPlayer.get(id) ?? [], f, start, cache.byRound)]));
  if (ids.length >= 2) figures.set(TEAM_FIGURES_KEY, teamFiguresOver(loaded.rounds, ids, f, start, cache.byRound));
  return figures;
}

/** How many players' shots are read at once for a team table: a roster side by side would be a dozen seasons of shots in one go. */
const TEAM_SHOTS_AT_ONCE = 4;

/**
 * Every active player's strokes-to-hole-out cells: the rounds cut as the Stats page cuts the ones whose shots it reads (`puttScopeRounds`),
 * then the same `getDetailedStats` run over exactly those rounds. That action checks for itself that the signed-in coach may read each player.
 */
async function teamDistance(sb: Sb, who: { timezone: string; roster: ReadonlyArray<{ id: string }> }, window: StatsWindow, scope?: StatsScope): Promise<TeamDistancePart[] | null> {
  const f = statsFilter(window, scope);
  const start = seasonStartDate(new Date(), who.timezone);
  const ids = who.roster.map((p) => p.id);
  if (ids.length === 0) return [];
  const loaded = await loadSeasonRounds(sb, ids, { surface: 'ask.team_distance', since: loadSince(f, start, who.timezone) });
  if (loaded.error) return null;
  const byPlayer = groupByPlayer(loaded.rounds);
  return mapWithConcurrency(ids, TEAM_SHOTS_AT_ONCE, async (id): Promise<TeamDistancePart> => {
    const rounds = puttScopeRounds(byPlayer.get(id) ?? [], f, start);
    const days = rounds.map((r) => r.round_date.slice(0, 10)).sort();
    const part = { player_id: id, rounds: rounds.length, window_start: days[0] ?? null, window_end: days[days.length - 1] ?? null };
    if (rounds.length === 0) return { ...part, stats: {} };
    const stats = await getDetailedStats(id, rounds.map((r) => r.id)).catch(() => null);
    // The action answers a failed read with zeroed or round-level Stats, as the Stats page knows: neither is a player with no shots.
    return { ...part, stats: !stats || stats.roundsPlayed === 0 || isRoundLevelFallback(stats, rounds.length) ? null : stats };
  });
}

/** A coach's loaders: every screen of their team. */
function coachScreenLoaders(sb: Sb, who: { team_id: string; coach_id: string; timezone: string; roster: ReadonlyArray<{ id: string }>; ai_left_out?: ReadonlyArray<{ id: string }> }): ScreenLoaders {
  const teamId = who.team_id;
  const timezone = who.timezone;
  // A team figure is worked out without the players who said no to AI: taking them out of the finished average afterwards can't be done.
  const left = (who.ai_left_out ?? []).map((p) => p.id);
  const readable = { timezone, roster: who.roster.filter((p) => !left.includes(p.id)) };
  const without = left.length > 0 ? { excludePlayerIds: left } : {};
  return {
    playerFigures: orNull((ids, window, scope) => (scope ? filteredFigures(sb, timezone, ids, window, scope) : loadPlayersFigures(sb, { timezone }, ids, window))),
    puttBands: orNull((id, window) => loadPlayerPuttBands(sb, { timezone }, id, window)),
    teamStrokesGained: orNull((window) => loadTeamStrokesGained(sb, { timezone, playerIds: readable.roster.map((p) => p.id) }, window)),
    playerStats: orNull((playerId, w, scope) => loadPlayerProfile({ viewer: 'coach', teamId, playerId, window: w === 'season' ? 'season' : 'last10', filter: statsFilter(w, scope), ...without })),
    teamStats: orNull((w, scope) => loadTeamStats({ teamId, window: w === 'season' ? 'season' : 'last10', filter: statsFilter(w, scope), ...without })),
    teamDistance: orNull((w, scope) => teamDistance(sb, readable, w, scope)),
    roster: orNull(() => loadRoster({ teamId, coachId: who.coach_id })),
    teamRounds: orNull(() => loadTeamRounds({ teamId, ...without })),
    qualifierList: orNull(() => loadQualifierList({ role: 'coach', teamId, playerId: null })),
    qualifierBoard: orNull((qualifierId) => loadQualifierDetail({ role: 'coach', teamId, playerId: null, qualifierId })),
    roundReview: orNull((roundId) => loadRoundReview(roundId, { role: 'coach', teamId })),
    tournaments: orNull(async () => loadTournamentsHome(await tourContext({ role: 'coach', teamId }))),
  };
}

/**
 * A player's loaders: their own figures, and the pages a player sees. No team page, no roster and no team rounds are
 * bound at all, so no tool can reach a teammate's figure through one; the screens' own player views carry their own
 * privacy rule (a player's Stats page has no team column). `myRounds` is the player's own Rounds page, read for the
 * signed-in player's id and no other.
 */
function playerScreenLoaders(sb: Sb, who: { team_id: string; player_id: string; timezone: string }): ScreenLoaders {
  const teamId = who.team_id;
  const timezone = who.timezone;
  const own = (id: string) => id === who.player_id;
  return {
    playerFigures: orNull((ids, window, scope) => (scope ? filteredFigures(sb, timezone, ids.filter(own), window, scope) : loadPlayersFigures(sb, { timezone }, ids.filter(own), window))),
    puttBands: orNull(async (id, window) => (own(id) ? loadPlayerPuttBands(sb, { timezone }, id, window) : null)),
    playerStats: orNull(async (playerId, w, scope) => (own(playerId) ? loadPlayerProfile({ viewer: 'player', teamId, playerId, window: w === 'season' ? 'season' : 'last10', filter: statsFilter(w, scope) }) : null)),
    qualifierList: orNull(() => loadQualifierList({ role: 'player', teamId, playerId: who.player_id })),
    qualifierBoard: orNull((qualifierId) => loadQualifierDetail({ role: 'player', teamId, playerId: who.player_id, qualifierId })),
    myRounds: orNull(() => loadRoundsLibrary({ playerId: who.player_id, teamId })),
    // The Round page judges the round against the viewer; the tool has already checked the round is the player's own.
    roundReview: orNull((roundId) => loadRoundReview(roundId, { role: 'player', playerId: who.player_id, teamId })),
  };
}


/** Worst-case one-turn spend at the rates of the model the surface runs on, for the pre-flight gate only. What is billed is what the API reports. */
const turnCostEstimateUsd = (ledgerId: string): number => estimateCostUsd(ledgerId, 12000, 2500);

const Body = z
  .object({
    conversation_id: z.string().uuid().nullable().optional(),
    client_turn_id: z.string().min(1).max(128),
    surface: z.enum(['ask', 'quick_chat', 'practice_helper']).optional(),
    /** The coach's new message. */
    message: z.string().trim().min(1).max(8000).optional(),
    /**
     * About a waiting card, by its ledger key. With `approved`: the coach's answer to it. With `edits`: the coach changed fields on
     * it (`{ [field key]: value }`, the fields the card's `editable` lists), which plans the card again and calls no model.
     * `revision`: the revision of the card on the coach's screen, as its proposal part carries it.
     */
    decision: z
      .object({
        key: z.string().min(1).max(200),
        approved: z.boolean().optional(),
        edits: z.record(z.string().min(1).max(100), z.unknown()).optional(),
        revision: z.number().int().min(0).max(100_000).optional(),
      })
      .refine((d) => (d.approved === undefined) !== (d.edits === undefined), 'Send approved or edits, not both.')
      .refine((d) => d.edits === undefined || (Object.keys(d.edits).length <= 40 && JSON.stringify(d.edits).length <= 20_000), 'Too many edits.')
      .optional(),
    /**
     * "Approve all": confirm these waiting cards of one turn. They are written in the order they were proposed, after one shared Undo
     * window, and the first failure stops the batch (the cards after it wait again). `revision` as on a `decision`.
     */
    approve_all: z
      .object({ cards: z.array(z.object({ key: z.string().min(1).max(200), revision: z.number().int().min(0).max(100_000).optional() })).min(1).max(20) })
      .refine((a) => new Set(a.cards.map((c) => c.key)).size === a.cards.length, 'A card is listed twice.')
      .optional(),
    /** A tab still running the previous client sends its whole thread. Only its last user message is read, as the new message. */
    messages: z.array(z.unknown()).optional(),
    /**
     * Where the chat was opened from and what is selected there. Read only by the screen-context resolver, which checks every id against
     * the caller's own team before a word of it reaches the model; anything it cannot use is dropped, never an error.
     */
    screen: z.unknown().optional(),
    /**
     * A thing in an earlier answer that the coach tapped and is asking about: `{ evidence_ref, key }`. Resolved against the reads this
     * conversation has stored and nothing else (`engine/about.ts`); a reference that names nothing stored is ignored, never an error.
     */
    about: z.unknown().optional(),
    /** A player's open page only: the last few things said before this question (`earlier-words.ts`), cut to size there, never an error. */
    earlier: z.unknown().optional(),
    /** The message is a follow-up chip the coach tapped under the last answer: its position (0 first). Measurement only; the words are `message`. */
    chip: z.number().int().min(0).max(9).optional(),
  })
  .transform((body, ctx): { conversation_id: string | null; client_turn_id: string; surface: ChatSurface; input: TurnInput; screen: unknown; earlier: unknown } => {
    const base = { conversation_id: body.conversation_id ?? null, client_turn_id: body.client_turn_id, surface: (body.surface ?? 'ask') as ChatSurface, screen: body.screen ?? null, earlier: body.earlier ?? null };
    if (body.approve_all && !body.message && !body.decision) return { ...base, input: { kind: 'approve_all', cards: body.approve_all.cards.map((c) => ({ key: c.key, ...(c.revision === undefined ? {} : { revision: c.revision }) })) } };
    if (body.decision && !body.message && !body.approve_all) {
      const { key, approved, edits, revision } = body.decision;
      const seen = revision === undefined ? {} : { revision };
      return { ...base, input: edits !== undefined ? { kind: 'revise', key, edits, ...seen } : { kind: 'decision', key, approved: approved === true, ...seen } };
    }
    const text = body.message ?? lastUserText(body.messages);
    if (!text || body.decision || body.approve_all) {
      ctx.addIssue({ code: 'custom', message: 'Send a message or a decision.' });
      return z.NEVER;
    }
    return { ...base, input: { kind: 'message', text, ...(body.about === undefined || body.about === null ? {} : { about: body.about }), ...(body.chip === undefined ? {} : { chip: body.chip }) } };
  });

/**
 * A player's request with the thread id their Ask gave them (`player-<id>`, minted by `player-turn.ts`) read as no conversation:
 * a player's Ask stores none, and that id is not a conversation row's uuid, so the body check refused every follow-up question
 * and every Confirm with a 400 (found 11 Dec 2026 building player actions). Anything else is passed on untouched.
 */
function withoutPlayerThread(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const id = (raw as { conversation_id?: unknown }).conversation_id;
  return typeof id === 'string' && id.startsWith('player-') ? { ...(raw as object), conversation_id: null } : raw;
}

/** The last user message of a previous-client thread, if that is what the thread ends in. A thread ending in the assistant was that client's approval resubmit, which this server no longer takes. */
function lastUserText(messages: unknown[] | undefined): string | null {
  const last = messages?.[messages.length - 1] as { role?: unknown; parts?: unknown } | undefined;
  if (!last || last.role !== 'user' || !Array.isArray(last.parts)) return null;
  const text = last.parts
    .filter((p): p is { type: 'text'; text: string } => Boolean(p) && typeof p === 'object' && (p as { type?: unknown }).type === 'text' && typeof (p as { text?: unknown }).text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
  return text ? text.slice(0, 8000) : null;
}

/** A refused request: a sentence, and the kind the screen picks its notice by (`ChatErrorKind`). */
const refuse = (status: number, error: string, kind: ChatErrorKind | null, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...(kind ? { kind } : {}), ...extra }, { status });
/** 401 is a session that ended; 403 and "no active team" are an account that may not use this. */
const kindForStatus = (status: number): ChatErrorKind | null => (status === 401 ? 'signed_out' : status === 403 || status === 404 ? 'off' : null);

/** Log one failed model call. A provider or account fault is logged under a stable code so every retry of one outage is one incident. */
function logModelError(error: unknown, ledgerId: string): void {
  const fault = classifyProviderFault(error);
  const raw = describeError(error);
  recordAi({ feature: 'coachhelm_chat', action: 'v3.chat.stream.model', model: ledgerId, provider: fault?.provider, outcome: 'failure', errorCode: fault?.code, runtime: process.env.NEXT_RUNTIME ?? 'nodejs' });
  if (error instanceof MissingModelKeyError) {
    void logServerError('chat/stream: ANTHROPIC_API_KEY is not set; chat cannot answer', { action: 'v3.chat.stream.model', errorCode: 'missing_model_key', feature: 'coachhelm_chat' });
    return;
  }
  if (!fault) {
    void logServerError(`chat/stream: model error: ${raw}`, { action: 'v3.chat.stream.model' }, 'warning');
    return;
  }
  const throttleKey = `chat-stream-provider:${fault.code}`;
  if (!shouldEmit(throttleKey)) return;
  const collapsed = drainCollapsedCount(throttleKey);
  const { severity, skipSentry } = providerFaultSeverity(fault);
  void logServerError(
    `chat/stream: ${fault.summary}`,
    { action: 'v3.chat.stream.model', errorCode: fault.code, skipSentry, feature: 'coachhelm_chat', extra: { providerFaultKind: fault.kind, provider: fault.provider, providerMessage: raw.slice(0, 500), ...(collapsed > 0 ? { collapsed_count: collapsed } : {}) } },
    severity,
  );
}

/** Run work after the response is sent. `after` only exists inside a request; anywhere else (a test) it runs now. */
function later(work: () => Promise<unknown>): void {
  const run = () => work().catch(() => undefined);
  try {
    after(run);
  } catch {
    void run();
  }
}

/** A turn that already has an answer, sent again: the stored parts as the events that rebuild them. No model call. */
function storedTurnResponse(row: TurnRow, conversationId: string): Response {
  const parts = row.ui_parts ?? (row.content ? [{ type: 'text', text: row.content }] : []);
  const waiting = pendingDecisionKeys({ id: row.id, role: 'assistant', parts }).length > 0;
  const events: ChatEvent[] = [
    { type: 'message_start', conversation_id: conversationId, message_id: row.id, resumed: false },
    ...eventsForStoredParts(parts),
    { type: 'done', status: waiting ? 'awaiting_decision' : 'complete' },
  ];
  return new Response(events.map(encodeChatEvent).join(''), { headers: { 'content-type': CHAT_STREAM_CONTENT_TYPE, 'cache-control': 'no-cache, no-transform', 'x-conversation-id': conversationId } });
}

/**
 * What a request for a turn that already has rows should do. An answer that is stored is sent again (no model call). A question stored a
 * moment ago with no answer yet is the first request's, still working (so is one whose failed answer is being tried again): this one is
 * refused. A question stored long ago and never answered, or one whose answer failed, is a request that is over: its retry runs.
 */
function turnVerdict(rows: readonly TurnRow[], clientTurnId: string): { kind: 'replay'; row: TurnRow } | { kind: 'in_flight' } | { kind: 'run' } {
  const answer = rows.find((r) => r.role === 'assistant' && r.client_turn_id === clientTurnId);
  if (answer && answer.status !== 'failed') return { kind: 'replay', row: answer };
  const began = answer ? retryBegan(answer.ui_parts) : rows.find((r) => r.role === 'user' && r.client_turn_id === clientTurnId)?.created_at;
  return { kind: stillAnswering(began) ? 'in_flight' : 'run' };
}

/** The same question is being answered by an earlier request. The browser is told which chat that is, so it can pick the answer up. */
const inFlightRefusal = (conversationId: string): Response =>
  NextResponse.json({ error: 'That question is already being answered.', kind: 'rate' satisfies ChatErrorKind, reason: 'turn_in_flight' }, { status: 409, headers: { 'x-conversation-id': conversationId } });

/** No grant to send this person's data to Anthropic: nothing is read, created or sent. The screen offers the consent sheet. */
const consentRefusal = () => refuse(403, AI_CONSENT_REFUSAL, 'consent');

export async function POST(req: NextRequest) {
  const arrivedAt = Date.now();
  const supabase = await createClient();
  // One `getUser` (the auth server, not the cookie's copy) serves both the context and the person's own permission to send
  // their data to Anthropic (App Store 5.1.2(i)). A failed read is no user: the context then answers 401, and the consent is
  // no. The screen asks first; this is the check a request that skips the screen meets.
  const user = await supabase.auth.getUser().then(
    ({ data, error }) => (error ? null : (data?.user ?? null)),
    () => null,
  );
  const consented = hasAiConsent(user?.user_metadata);
  let ctx: CoachChatContext;
  try {
    ctx = await resolveCoachChatContext(supabase, { user });
  } catch (err) {
    // A player has no coach row: their own read-only Ask, on this route, with the role from the session. Only that denial comes here,
    // and the player turn confirms a player row and runs the team gate itself.
    if (err instanceof CoachContextError && err.reason === 'not_a_coach') {
      if (!consented) return consentRefusal();
      const body = Body.safeParse(withoutPlayerThread(await req.json().catch(() => null)));
      if (!body.success) return refuse(400, 'Bad request', null);
      const loaders = (who: PlayerChatContext) => playerScreenLoaders(supabase, who);
      // The player's answer to one of their own cards (owner, 11 Dec 2026): no model, their own ledger row, their own Confirm.
      if (body.data.input.kind !== 'message') return runPlayerDecision(supabase, body.data.input, loaders);
      return runPlayerTurn(supabase, { text: body.data.input.text, clientTurnId: body.data.client_turn_id, screen: body.data.screen, earlier: body.data.earlier, arrivedAt }, req.signal, loaders);
    }
    if (err instanceof CoachContextError) return refuse(err.status, err.message, kindForStatus(err.status));
    await logServerError('chat/stream: context resolution failed', { action: 'v3.chat.stream.ctx' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
  // Before the gate, the rate limit, the budget claim and any write: a request without permission changes nothing.
  if (!consented) return consentRefusal();

  // One wave of independent reads: the gate, the rate limit, the conversation and its rows. They are reads (the rate limit's own counter
  // aside), so a request any of them turns away has changed nothing. The verdicts are applied in a fixed order, so a coach is told the same
  // thing for the same fault. The budget is NOT read here: it is claimed (reserved) once every other check has passed, so a request that is
  // turned away claims nothing.
  const parsed = Body.safeParse(await req.json().catch(() => null));
  const earlyConversationId = parsed.success ? parsed.data.conversation_id : null;
  const admin = createAdminClient();
  const [helmGate, rl, existing, loadedOrError, saidNo] = await Promise.all([
    isCoachHelmEnabledForCoach(ctx.coach_id, undefined, ctx.team_id),
    checkRateLimit(`coachhelm:chat:${ctx.coach_id}`, RATE_LIMITS.COACHHELM_CHAT),
    earlyConversationId ? getConversation(supabase, earlyConversationId) : null,
    earlyConversationId ? loadConversation(supabase, earlyConversationId).catch((err: unknown) => (err instanceof Error ? err : new Error('history'))) : null,
    readPlayersWhoDeclinedAi(ctx.roster.map((p) => p.id), admin),
  ]);
  // A player who said no to AI has their rounds left out of every read this turn makes (`ai-left-out.ts`); one whose choice couldn't be read too.
  const leftOut = ctx.roster.flatMap((p) => (saidNo.declined.has(p.id) ? [{ id: p.id, name: p.name }] : saidNo.unread.has(p.id) ? [{ id: p.id, name: p.name, unread: true as const }] : []));
  if (leftOut.length > 0) ctx = { ...ctx, ai_left_out: leftOut };
  // CoachHelm switched off (globally, for the coach or for the team) answers nothing here either; the gate fails closed on a lookup error.
  if (!helmGate.effectivelyEnabled) return refuse(403, 'CoachHelm is off for your team.', 'off');
  if (!parsed.success) return refuse(400, 'Bad request', null);
  if (!rl.allowed) return refuse(429, 'Too many requests. Please slow down.', 'rate');

  const { input, client_turn_id: clientTurnId, surface } = parsed.data;
  let conversationId = parsed.data.conversation_id;
  // A conversation with no rows yet is assumed to have the model-message columns; the first write finds out and falls back if not.
  let loaded: LoadedConversation = { mode: 'columns', rows: [] };
  if (conversationId) {
    // A chat the coach deleted is gone: a message to it is refused, not quietly written into a chat nobody can see.
    if (!existing || existing.coach_id !== ctx.coach_id || existing.archived_at) return refuse(404, 'Conversation not found', 'gone');
    if (loadedOrError instanceof Error || !loadedOrError) {
      // Without the stored turns the model would answer with no memory of the conversation, and a Confirm could not find its card.
      await logServerError(`chat/stream: history could not be read: ${loadedOrError instanceof Error ? loadedOrError.message : 'none'}`, { action: 'v3.chat.stream.history' });
      return NextResponse.json({ error: 'Internal error' }, { status: 500 });
    }
    loaded = loadedOrError;
    // Idempotency: a turn that already has an answer is sent that answer again, as the same kind of stream a fresh one is.
    if (input.kind === 'message') {
      // The same question sent again while the first is still being answered (a second tab, a retry by the network) is not run a second
      // time; this early look only saves the claim below, which is what settles a race.
      const verdict = turnVerdict(loaded.rows, clientTurnId);
      if (verdict.kind === 'replay') return storedTurnResponse(verdict.row, conversationId);
      if (verdict.kind === 'in_flight') return inFlightRefusal(conversationId);
    }
  } else if (input.kind !== 'message') {
    return refuse(404, 'Conversation not found', 'gone');
  }

  // The roster could not be read, so nobody on it was asked about AI and no read could leave out a player who said no. Nothing is claimed,
  // stored or sent, for a question or a card: the coach tries again. An answer already stored is still sent above, as it calls no model.
  if (ctx.roster_failed) {
    await logServerError('chat/stream: the roster could not be read, so nobody’s choice about AI could be', { action: 'v3.chat.stream.roster' });
    return refuse(503, 'CoachHelm couldn’t load your roster. Try again.', null);
  }

  // The budget is claimed before anything is created, so an exhausted budget leaves no orphan conversation or user turn. The claim is the
  // check: it is one compare-and-swap on the day's row, so two turns that start together cannot both pass on the same remaining dollars. It is
  // settled for what the turn really cost when the turn ends (`recordTurn`). A decision is not gated: the card was offered under the budget,
  // and refusing its Confirm would strand an action the coach has already been shown.
  let claim: BudgetReservation | null = null;
  // The claim is settled exactly once, whichever way the request ends: an answer, a stop, a crash, or a fault before the model ran.
  let settled = false;
  const settleOnce = async (cost_usd: number): Promise<void> => {
    if (settled) return;
    settled = true;
    const reserved = claim?.reserved_usd ?? 0;
    if (reserved <= 0 && cost_usd <= 0) return;
    await settleSpend(admin, { coach_id: ctx.coach_id, task: 'coach_chat', reserved_usd: reserved, cost_usd, date: claim?.date }).catch(() => undefined);
  };
  if (input.kind === 'message') {
    const gate = await reserveBudget(admin, ctx.coach_id, turnCostEstimateUsd(profileFor(surface).ledgerId));
    claim = gate;
    if (!gate.allowed && gate.fallback_reason === 'budget_busy') {
      // Not the cap: the budget's bookkeeping could not take this turn's claim because other turns held it. Nothing was claimed; try again.
      return refuse(429, 'CoachHelm is busy with other questions from your program. Try again in a moment.', 'rate', { reason: 'budget_busy' });
    }
    if (!gate.allowed) {
      const message =
        gate.fallback_reason === 'budget_unresolved'
          ? 'CoachHelm could not verify your program’s analysis settings. Contact support — this is not something waiting will fix.'
          : gate.fallback_reason === 'budget_disabled'
            ? 'AI analysis is switched off for your program. An administrator can turn it on in coaching settings.'
            : 'You have reached today’s analysis limit for your program. It resets tomorrow.';
      // Switched off for the program is "off"; a limit reached (or settings that could not be checked) is "budget".
      return refuse(429, message, gate.fallback_reason === 'budget_disabled' ? 'off' : 'budget', { reason: gate.fallback_reason ?? 'budget_gated' });
    }
  }

  const isNewConversation = !conversationId;
  // Until the first answer is in, a chat is called by its question, cut at a word (never mid-word); the answer then names it.
  const placeholderTitle = input.kind === 'message' ? titleFromQuestion(input.text) : '';
  let createdHere = false;
  // The first answer this chat gets (a failed first attempt leaves only its question, so its retry is still the first answer).
  let firstAnswer = !loaded.rows.some((r) => r.role === 'assistant' && r.status !== 'failed');
  // A request this one lost the claim to (see below), answered without running the model.
  let turnRefusal: Response | null = null;
  try {
    if (!conversationId && input.kind === 'message') {
      // A new chat is made under an id derived from the turn's own key, so the primary key arbitrates two requests of one first turn: a
      // retry that raced the original, or a second tab. The one that does not create it finds it.
      const wanted = conversationIdForTurn(ctx.coach_id, clientTurnId);
      try {
        conversationId = (await createConversation(supabase, { id: wanted, coach_id: ctx.coach_id, title: placeholderTitle, surface: surface === 'player' ? null : surface })).id;
        createdHere = true;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        const made = await getConversation(supabase, wanted);
        if (!made || made.coach_id !== ctx.coach_id || made.archived_at) {
          turnRefusal = refuse(404, 'Conversation not found', 'gone');
        } else {
          conversationId = wanted;
          loaded = await loadConversation(supabase, wanted);
          firstAnswer = !loaded.rows.some((r) => r.role === 'assistant' && r.status !== 'failed');
        }
      }
    }
    if (!turnRefusal) {
      if (!conversationId) throw new Error('conversation id unresolved');
      // The question is stored by an insert on a unique key, and only the request that made the row goes on: the check for "already being
      // answered" above reads rows loaded before this, so on its own it let two sends of one turn both pass.
      if (input.kind === 'message') {
        const won = await claimUserTurn(supabase, { conversation_id: conversationId, content: input.text, client_turn_id: clientTurnId, ...(input.chip === undefined ? {} : { chip: input.chip }) });
        if (!won) {
          loaded = await loadConversation(supabase, conversationId);
          firstAnswer = !loaded.rows.some((r) => r.role === 'assistant' && r.status !== 'failed');
          const verdict = turnVerdict(loaded.rows, clientTurnId);
          if (verdict.kind === 'replay') turnRefusal = storedTurnResponse(verdict.row, conversationId);
          else if (verdict.kind === 'in_flight') turnRefusal = inFlightRefusal(conversationId);
          else {
            const failedTry = loaded.rows.find((r) => r.role === 'assistant' && r.client_turn_id === clientTurnId);
            if (failedTry) await markRetried(supabase, failedTry).catch(() => undefined);
          }
        }
      }
    }
  } catch (err) {
    // A chat made for this question whose question was not stored would sit in History with nothing in it (audit finding 5): it is taken back.
    if (createdHere && conversationId) await discardEmptyConversation(supabase, conversationId).catch(() => undefined);
    // The turn never ran: its claim goes back.
    await settleOnce(0);
    await logServerError(`chat/stream: the question could not be stored: ${describeError(err)}`, { action: 'v3.chat.stream.conv' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
  if (turnRefusal) {
    // Another request owns this turn: nothing of this one ran, so its claim goes back.
    await settleOnce(0);
    return turnRefusal;
  }
  if (!conversationId) {
    await settleOnce(0);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
  const convId: string = conversationId;
  try {
    // Before anything earlier is sent again: whoever wrote the messages this chat has read is asked about once more.
    loaded = await withWithdrawnWords(loaded, (ids) => readAiConsentForUsers(ids, admin));

    // Nothing that changes during a conversation's life is in the prompt: the policy block is the same for every team, the team block changes
    // only with the roster. Today's date, the screen the chat was opened from, the conversation's tone and (on a conversation's first
    // answered turn) the coach's standing notes open the coach's message as the app's note, and are stored with the turn.
    // A decision request sends none: its turn already has its line.
    const blocks = instructionBlocks(surface, ctx);
    // One tool list per surface, the same bytes on every request, so it is cached.
    const tools = toolsFor(surface, ctx);
    // Clubhouse is the only coach UI (Fairway retired, 2026-11-14), so the screen the browser names is told to the model and `find_in_app`
    // (which answers with Clubhouse addresses) is offered to every team.
    let turnNote: string | null = null;
    let screenEcho: ChatScreenEcho | null = null;
    // The plan on the coach's screen, once the resolver has found it to be their team's: what "this plan" means to the practice read.
    let openPlan: string | null = null;
    // One of the questions coaches ask most, matched from the words alone: the turn is told to read the saved answer first.
    let verified: VerifiedMatch | null = null;
    if (input.kind === 'message') {
      // Neither read throws; without the notes migration there are simply no notes and no tone.
      const [where, knows] = await Promise.all([turnContext(supabase, ctx, parsed.data.screen), readStandingNotes(supabase, ctx, isNewConversation ? null : convId)]);
      openPlan = where.screen?.plan?.id ?? null;
      screenEcho = where.screen?.place ? { screen: where.screen.screen, label: where.screen.place.name } : null;
      // "First" is the first turn that stays in the stored history: a failed first attempt leaves only its question behind, so its retry
      // still carries the notes. So does a turn with no earlier answer left to send, because none may be or those that may are too old: they took the notes with them.
      const firstTurn = !replayable(loaded, leftOutNow(ctx, loaded)).rows.some((r) => r.role === 'assistant' && r.status !== 'failed' && !r.past_replay);
      const line = [where.line, toneSentence(knows)].filter(Boolean).join(' ');
      // Only where the surface offers the read the sentence names.
      verified = tools.some((t) => t.name === 'get_verified_answer') ? matchVerified(input.text, ctx.roster) : null;
      turnNote = [firstTurn ? firstTurnNotes(knows, ctx) : null, line, verified ? verifiedHint(verified) : null].filter(Boolean).join('\n\n');
    }
    // The model this surface runs on. A coach's three surfaces share one, so a conversation never changes model between them.
    const profile = profileFor(surface);

    // Opaque and server-generated, never derived from who the coach or their players are: safe as Sentry's conversation key.
    Sentry.setConversationId(convId);
    // The next chat request finishes what a cut-off function left held. It has to be a request: the writes read the coach from the session.
    later(() => sweepHeld(supabase, { coach_id: ctx.coach_id, team_id: ctx.team_id, resolve: (row) => heldCommitFor(supabase, ctx, row, tools) }));

    const onFinished = (summary: TurnSummary) => {
      later(async () => {
        await touchConversation(supabase, convId).catch(() => undefined);
        // The first answer names the chat. Only for an answer (not a refusal or an error) and only while the coach has not renamed it.
        if (firstAnswer && summary.stop === 'complete' && summary.status === 'complete' && summary.refusalCategory === null && input.kind === 'message') {
          await retitleConversation(supabase, { conversation_id: convId, from: existing?.title ?? placeholderTitle, to: titleFromAnswer(input.text, summary.text) }).catch(() => undefined);
        }
        if (summary.messageId && summary.proposalKeys.length > 0) {
          await linkProposalsToMessage(supabase, { coach_id: ctx.coach_id, message_id: summary.messageId, idempotency_keys: summary.proposalKeys }).catch(() => undefined);
        }
        if (summary.error) logModelError(summary.error, profile.ledgerId);
        await recordTurn({ admin, ctx, conversationId: convId, summary, ledgerId: profile.ledgerId, surface, settle: settleOnce, verifiedAnswer: verified?.id ?? null });
      });
    };

    return chatTurnResponse(
      {
        model: anthropicModelClient,
        tools,
        system: { stable: blocks.policy, team: blocks.team },
        toolContext: { sb: supabase, who: ctx, conversationId: convId, surface, loaders: coachScreenLoaders(supabase, ctx), ...(openPlan ? { open: { plan_id: openPlan } } : {}) },
        tasks: { coachId: ctx.coach_id, teamId: ctx.team_id, timezone: ctx.timezone, defer: later },
        maxSteps: CHAT_MAX_STEPS,
        profile,
        features: chatFeatures(surface),
        turnNote,
        screen: screenEcho,
        // Not the request's signal: a phone that locks part-way comes back to the whole answer (`GET`). Stop is a request of its own.
        requestSignal: undefined,
        // A card's request has no question of its own to leave word on. Its card is taken back in the ledger, whichever process holds it.
        stoppable: { userId: ctx.user_id, arrivedAt, ...(input.kind === 'message' ? { askedToStop: () => stopWasAsked(supabase, { conversationId: convId, clientTurnId, since: arrivedAt }) } : {}) },
        store: { loaded, coachId: ctx.coach_id },
        clientTurnId,
        describeError: describeTurnError,
        // With the question: a number the coach typed ("under 75") is theirs to hear back, not a figure from nowhere.
        checkGrounding: groundingCheck,
        onFinished,
        onSuggested: (result) => later(() => recordSuggestions({ admin, ctx, conversationId: convId, ...result })),
      },
      input,
      { 'x-conversation-id': convId },
    );
  } catch (err) {
    // Anything that throws between the claim and the stream leaves nothing running: the claim goes back and the coach is told, as for a store fault.
    await settleOnce(0);
    if (createdHere) await discardEmptyConversation(supabase, convId).catch(() => undefined);
    await logServerError(`chat/stream: the turn could not start: ${describeError(err)}`, { action: 'v3.chat.stream.start' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

const TurnKey = z.string().min(1).max(128);

const StopBody = z.object({
  client_turn_id: TurnKey,
  conversation_id: z.string().uuid().nullish(),
  /** The cards the request was confirming, when it was a Confirm. */
  cards: z.array(z.string().min(1).max(200)).max(20).optional(),
});

/**
 * Stop: the person pressed it while their answer was being written. The turn ends where it is and what had arrived is stored. When this
 * process is not the one writing it, word is left on the question, and the one that is finds it there within a couple of seconds.
 * `stopped: false`: nothing was being written under that key (it had just finished, or it is a player's in another process, which is
 * not stored and so has nowhere to leave word).
 *
 * Stop while a card is going through takes the card back, as its Undo does (`undone` lists the ones it reached in time). It is done here,
 * in the ledger, and not by the browser one card at a time: the hold may not have begun yet, and a phone can lock the moment after.
 */
export async function DELETE(req: NextRequest) {
  const body = StopBody.safeParse(withoutPlayerThread(await req.json().catch(() => null)));
  if (!body.success) return refuse(400, 'Bad request', null);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return refuse(401, 'Unauthorized', 'signed_out');
  const { client_turn_id: turn, conversation_id: named, cards = [] } = body.data;
  const here = stopTurn(data.user.id, turn) !== null;
  if (here && cards.length === 0) return NextResponse.json({ stopped: true, undone: [] });
  try {
    const owner = await runOwnerFor(supabase, data.user.id);
    if (!owner) return NextResponse.json({ stopped: here, undone: [] });
    if (cards.length > 0) return NextResponse.json({ stopped: here, undone: await undoStopped(supabase, owner, cards) });
    return NextResponse.json({ stopped: owner.coach_id !== undefined && (await leaveWordToStop(supabase, owner.coach_id, turn, named ?? null)), undone: [] });
  } catch (err) {
    await logServerError(`chat/stream: Stop could not be carried out: ${describeError(err)}`, { action: 'v3.chat.stream.stop' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

/** The rows are read and written as the coach, so a key that is not in a chat of theirs finds nothing. */
async function leaveWordToStop(sb: Sb, coachId: string, turn: string, named: string | null): Promise<boolean> {
  // A first question stopped before its chat had a name in this browser: the name is made from the coach and the key.
  const conversationId = named ?? conversationIdForTurn(coachId, turn);
  const rows = await loadTurn(sb, conversationId, turn);
  const question = rows.find((r) => r.role === 'user');
  return question && turnVerdict(rows, turn).kind === 'in_flight' ? markStopped(sb, question) : false;
}

/**
 * What became of a question whose answer this browser stopped hearing: its line dropped, the phone was locked, the page was opened again.
 *
 *   200  the answer, as the stream that rebuilds it.
 *   202  still being written: ask again in a moment.
 *   404  nothing is coming. It was never stored, or its answer failed, and Try again asks it again.
 *
 * `turn` is the question's own key, `conversation` its chat; left out, the chat that a first question under that key makes. It reads the
 * turn's own rows and nothing else: no model is called, nothing is written, and it is not a question for the rate limit.
 */
export async function GET(req: NextRequest) {
  const asked = new URL(req.url).searchParams;
  const query = z.object({ turn: TurnKey, conversation: z.string().uuid().nullable() }).safeParse({ turn: asked.get('turn'), conversation: asked.get('conversation') });
  if (!query.success) return refuse(400, 'Bad request', null);
  const supabase = await createClient();
  const who = await chatCoachOf(supabase);
  if (who instanceof NextResponse) return who;
  const conversationId = query.data.conversation ?? conversationIdForTurn(who.coach_id, query.data.turn);
  try {
    const [chat, rows] = await Promise.all([getConversation(supabase, conversationId), loadTurn(supabase, conversationId, query.data.turn)]);
    if (!chat || chat.coach_id !== who.coach_id || chat.archived_at) return refuse(404, 'Conversation not found', 'gone');
    const verdict = turnVerdict(rows, query.data.turn);
    if (verdict.kind === 'replay') return storedTurnResponse(verdict.row, conversationId);
    if (verdict.kind === 'in_flight') return NextResponse.json({ answering: true }, { status: 202, headers: { 'cache-control': 'no-store', 'x-conversation-id': conversationId } });
    return refuse(404, 'No answer is coming.', 'lost');
  } catch (err) {
    await logServerError(`chat/stream: the turn could not be read: ${describeError(err)}`, { action: 'v3.chat.stream.pick_up' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

/**
 * Record the call that asked what to ask next: a ledger row under its own task key (`chat_suggestions`) and the same
 * key in the day's budget, so the feature's cost can be read apart from the answers'. `verified`: at least two
 * suggestions passed the checks and were shown. Where the database does not take the key yet (the held migration
 * 20261111090000) no row is written; the spend is still counted, under its own key. No suggestion text is recorded.
 */
async function recordSuggestions(args: { admin: ReturnType<typeof createAdminClient>; ctx: CoachChatContext; conversationId: string; usage: UsageTotals; kept: number; failed: boolean }): Promise<void> {
  const { admin, ctx, conversationId, usage, kept } = args;
  const cost = turnCostUsd(usage);
  const row = { ...buildChatLlmCallRow({ coachId: ctx.coach_id, conversationId, modelId: suggestionsModel().ledgerId, promptTokens: promptTokens(usage), completionTokens: usage.output, costUsd: cost, grounded: kept > 0 }), citations: null };
  // The row and the day's spend are written apart: a ledger that fails must not leave the spend uncounted.
  await writeChatLedgerRow(admin, row, CHAT_SUGGESTIONS_TASK, null).catch(() => undefined);
  await recordSpend(admin, { coach_id: ctx.coach_id, task: CHAT_SUGGESTIONS_TASK, cost_usd: cost }).catch(() => undefined);
}

/**
 * Record what the turn cost and how it went. Billed from REPORTED token counts: the pre-flight estimate charges a short
 * answer several times over. Carries model, latency, cost, cache use and the grounding check's result; no player name,
 * no prompt text, no database value.
 */
async function recordTurn(args: { admin: ReturnType<typeof createAdminClient>; ctx: CoachChatContext; conversationId: string; summary: TurnSummary; ledgerId: string; surface: ChatSurface; settle: (cost_usd: number) => Promise<void>; verifiedAnswer?: string | null }): Promise<void> {
  const { admin, ctx, conversationId, summary, ledgerId, surface, settle, verifiedAnswer = null } = args;
  const { usage } = summary;
  const input = promptTokens(usage);
  const cost = usage.calls.length === 0 ? 0 : input + usage.output > 0 ? turnCostUsd(usage) : turnCostEstimateUsd(ledgerId);
  // The turn's claim on the day's budget is settled for what it really cost, whatever happened: a turn that never reached the model (no
  // calls, so cost 0) gives its whole claim back, and the ledger row below failing does not leave the claim standing.
  await settle(cost);
  if (usage.calls.length === 0) return;
  // A model or an iteration type the rate table has no price for was charged at the dearest card: the ledger row says so, and so does an alert.
  const notes = costNotesOf(usage);
  reportUnpriced(notes, { feature: 'coachhelm_chat', action: 'v3.chat.stream.unpriced', conversationId });
  try {
    // The measurement columns (cache tokens, first word, surface, stop) are the held migration 20261211120000's; without it the ledger
    // writes the row without them (`chat/ledger.ts`) and the turn's own stored measure (`data-turn-measure`) still has them.
    await writeChatLedgerRow(
      admin,
      buildChatLlmCallRow({ coachId: ctx.coach_id, conversationId, modelId: ledgerId, promptTokens: input, completionTokens: usage.output, costUsd: cost, grounded: summary.grounded, unmatchedTokens: summary.unmatched, featuresDropped: summary.featuresDropped, measure: ledgerMeasure(summary, surface), turnEffort: summary.turnEffort, verifiedAnswer, costNotes: notes }),
      'coach_chat',
      null,
    );
  } catch {
    // Never fail a coach's answer because accounting hiccuped.
  }
  if (summary.status !== 'failed') {
    recordAi({ feature: 'coachhelm_chat', action: 'v3.chat.stream.model', model: ledgerId, outcome: 'success', durationMs: summary.totalMs, inputTokens: input, outputTokens: usage.output, runtime: process.env.NEXT_RUNTIME ?? 'nodejs' });
  }
  // A prompt past 100K tokens is billed at five times the rate: it should not happen, so it is said when it does.
  // (Only a model with a second rate card can be on it: Claude Haiku 5.5 past 100K prompt tokens.)
  const longest = Math.max(0, ...usage.calls.filter(onLongCard).map(callPromptTokens));
  if (longest > 0) {
    void logServerError('chat/stream: a request went over 100K prompt tokens and was billed on the long-prompt rate card', { action: 'v3.chat.stream.long_prompt', feature: 'coachhelm_chat', handled: true, skipSentry: true, extra: { conversationId, promptTokens: longest } }, 'warning');
  }
  // One line per turn for the eval: how long the coach waited for the first word, what the cache saved on each call, whether the figures matched the reads.
  await logServerEvent(
    'chat/stream: turn',
    {
      action: 'v3.chat.stream.turn',
      featureArea: 'coachhelm',
      skipSentry: true,
      extra: { conversationId, coachId: ctx.coach_id, status: summary.status, stop: summary.stop, firstTextMs: summary.firstTextMs, totalMs: summary.totalMs, calls: usage.calls, grounded: summary.grounded, unmatchedCount: summary.unmatched.length, refusalCategory: summary.refusalCategory, degraded: summary.degraded, featuresDropped: summary.featuresDropped, model: ledgerId, fallbackModel: summary.fallbackModel, turnEffort: summary.turnEffort, verifiedAnswer },
    },
    'info',
  ).catch(() => undefined);
}
