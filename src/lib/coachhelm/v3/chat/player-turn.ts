import 'server-only';
import { after, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { checkRateLimit, RATE_LIMITS } from '@/lib/auth/rate-limit';
import { isCoachHelmEnabledForPlayer } from '@/lib/coachhelm/core/gate';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { CoachContextError } from './context';
import { turnContext } from './context/screen-context';
import { costNotesOf, reportUnpriced } from './cost-notes';
import { earlierBlock } from './earlier-words';
import { anthropicModelClient, chatFeatures, PLAYER_MAX_STEPS, profileFor, promptTokens, turnCostUsd } from './engine/model';
import { estimateCostUsd } from '@/lib/coachhelm/v3/llm/types';
import { CHAT_STREAM_CONTENT_TYPE, encodeChatEvent, type ChatEvent } from './engine/protocol';
import { chatTurnResponse, type TurnSummary } from './engine/turn';
import type { PlayerChatContext, ScreenLoaders } from './engine/tool';
import { groundingCheck } from './grounding';
import { instructionBlocks } from './instructions';
import { buildChatLlmCallRow, ledgerMeasure } from '@/lib/coachhelm/v3/llm/chat-call-row';
import { playerDecisionResponse, playerTaskDeps, sweepPlayerHeld, type PlayerDecision } from './player-actions';
import { PLAYER_CHAT_TASK } from '@/lib/coachhelm/v3/llm/types';
import { writeChatLedgerRow } from './ledger';
import { reservePlayerAllowance, settlePlayerSpend } from './player-allowance';
import { resolvePlayerChatContext } from './player-context';
import { toolsFor } from './registry';
import { describeTurnError } from './turn-error';

/** The ledger's refusal of a player's row has been logged by this process. */
let ledgerFaultSaid = false;
/** For tests: forget that the ledger fault was logged. */
export const resetPlayerLedgerFault = (): void => {
  ledgerFaultSaid = false;
};

/** Work after the response is sent: `after()` inside a request, or at once where there is no request scope (a test). */
function later(work: () => Promise<unknown>): void {
  try {
    after(work);
  } catch {
    void work();
  }
}

/**
 * A player's turn, on the same runner as a coach's (the role comes from the session, never the request). Reads, and the
 * player's own tasks (owner, 11 Dec 2026: reply to an event, acknowledge an announcement): a task call plans a card in the
 * player's own ledger row and the turn ends waiting for their Confirm, which `runPlayerDecision` answers. The week's
 * allowance is claimed before the model runs (a week with too little left answers "out" and calls nothing) and settled for
 * the real cost when the turn ends.
 *
 * Nothing is stored: `store` is null. The last few things said come with the question from the player's own open page, and
 * the model is given them as text the player sent (`earlier-words.ts`), never as its own turns or as figures. (Migration 20261101090200 is applied; the player-conversation table exists, but Ask does
 * not write to it yet.)
 */
export async function runPlayerTurn(
  sb: SupabaseClient<Database>,
  body: { text: string; clientTurnId: string; screen?: unknown; /** What the open page says came before, as sent. */ earlier?: unknown; /** When the request came in, so a Stop pressed since then ends it. */ arrivedAt: number },
  signal: AbortSignal,
  loadersFor: (who: PlayerChatContext) => ScreenLoaders,
): Promise<Response> {
  let ctx: PlayerChatContext;
  try {
    ctx = await resolvePlayerChatContext(sb);
  } catch (err) {
    const status = err instanceof CoachContextError ? err.status : 500;
    return NextResponse.json({ error: 'Ask could not load.', ...(status === 401 ? { kind: 'signed_out' } : status === 403 || status === 404 ? { kind: 'off' } : {}) }, { status });
  }
  // CoachHelm switched off for the player or their team answers nothing here, as for a coach. The gate fails closed on a lookup error.
  const helmGate = await isCoachHelmEnabledForPlayer(ctx.player_id);
  if (!helmGate.effectivelyEnabled) return NextResponse.json({ error: 'CoachHelm is off for your team.', kind: 'off' }, { status: 403 });
  const profile = profileFor('player');
  // The rate limit first, so a request it turns away claims nothing. Then the turn's estimate is claimed from the week's allowance BEFORE the
  // model runs, so two turns that start together cannot both spend the same last dollars; it is settled for the real cost when the turn ends.
  const rl = await checkRateLimit(`coachhelm:chat:player:${ctx.player_id}`, RATE_LIMITS.COACHHELM_CHAT);
  if (!rl.allowed) return NextResponse.json({ error: 'Too many requests. Please slow down.', kind: 'rate' }, { status: 429 });
  // A card the player confirmed whose function was cut off inside its Undo window is committed now, before anything else can fail.
  later(() => sweepPlayerHeld(sb, ctx, () => toolsFor('player', ctx)));
  const claim = await reservePlayerAllowance({ playerId: ctx.player_id, teamId: ctx.team_id, zone: ctx.timezone, usd: estimateCostUsd(profile.ledgerId, 12000, 2500) });
  if (!claim) return NextResponse.json({ error: 'Ask is off for your team.', kind: 'off' }, { status: 403 });
  if (claim.busy) return NextResponse.json({ error: 'Ask is busy. Try again in a moment.', kind: 'rate' }, { status: 429 });
  const conversationId = `player-${ctx.player_id}`;
  // The verdict, not the meter: a claim that took the week's last dollars reads `out` and still runs (and is settled).
  if (!claim.allowed) {
    const events: ChatEvent[] = [
      { type: 'message_start', conversation_id: conversationId, message_id: crypto.randomUUID(), resumed: false, started_at: new Date().toISOString() },
      { type: 'part', part: { type: 'data-allowance', id: 'allowance', data: { state: 'out' } } },
      { type: 'done', status: 'complete' },
    ];
    return new Response(events.map(encodeChatEvent).join(''), { headers: { 'content-type': CHAT_STREAM_CONTENT_TYPE } });
  }

  // The claim is settled exactly once, whichever way the request ends (an answer, a stop, a crash, a fault before the stream).
  let settled = false;
  const settleOnce = async (usd: number): Promise<void> => {
    if (settled) return;
    settled = true;
    await settlePlayerSpend({ playerId: ctx.player_id, teamId: ctx.team_id, week: claim.week, reserved_micros: claim.reserved_micros, usd }).catch(() => undefined);
  };
  try {
    return await startPlayerTurn();
  } catch (err) {
    // Anything that throws between the claim and the stream: nothing ran, so the whole claim goes back.
    await settleOnce(0);
    await logServerError(`player ask: the turn could not start: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'coachhelm.ask.player.start' });
    return NextResponse.json({ error: 'Ask could not load.' }, { status: 500 });
  }

  async function startPlayerTurn(): Promise<Response> {
    // The player's Ask runs on its own model profile.
    const blocks = instructionBlocks('player', ctx);
    // Today's date and the screen the player is on: the note that opens their message, never in the prompt.
    const context = await turnContext(sb, ctx, body.screen ?? null);
    const onFinished = (summary: TurnSummary) => {
      // The allowance and the ledger row run after the response is sent: the player was not waiting on a counter.
      const bookkeeping = async () => {
        const usd = summary.usage.calls.length === 0 ? 0 : turnCostUsd(summary.usage);
        // A turn that never reached the model gives its whole claim back.
        await settleOnce(usd);
        if (summary.usage.calls.length === 0) return;
        const notes = costNotesOf(summary.usage);
        reportUnpriced(notes, { feature: 'coachhelm_chat', action: 'v3.chat.player.unpriced', conversationId: body.clientTurnId });
        try {
          // The same row a coach's turn writes, with the player in place of the coach. A player's turn has no stored conversation,
          // so the row is keyed by the turn's own id (opaque, minted by the browser).
          const row = buildChatLlmCallRow({
            coachId: null,
            playerId: ctx.player_id,
            conversationId: body.clientTurnId,
            modelId: profile.ledgerId,
            promptTokens: promptTokens(summary.usage),
            completionTokens: summary.usage.output,
            costUsd: usd,
            grounded: summary.grounded,
            unmatchedTokens: summary.unmatched,
            featuresDropped: summary.featuresDropped,
            costNotes: notes,
            // A player's turn is stored nowhere else, so the ledger row is its only measurement (once the held migration is applied).
            measure: ledgerMeasure(summary, 'player'),
          });
          // Under the player's own task key where the database takes it; as `coach_chat`, as it always was, where it does not yet.
          await writeChatLedgerRow(createAdminClient(), row, PLAYER_CHAT_TASK, 'coach_chat');
        } catch (err) {
          // Said once per process: a ledger that refuses the row refuses every row, and one line is enough to act on.
          if (!ledgerFaultSaid) {
            ledgerFaultSaid = true;
            void logServerError(`player ask: llm ledger failed: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'coachhelm.ask.player' }, 'warning');
          }
        }
      };
      try {
        after(bookkeeping);
      } catch {
        void bookkeeping();
      }
    };

    return chatTurnResponse(
      {
        model: anthropicModelClient,
        tools: toolsFor('player', ctx),
        system: { stable: blocks.policy, team: blocks.team },
        toolContext: { sb, who: ctx, conversationId, surface: 'player', loaders: loadersFor(ctx) },
        tasks: playerTaskDeps(ctx, later),
        maxSteps: PLAYER_MAX_STEPS,
        profile,
        features: chatFeatures('player'),
        turnNote: context.line,
        earlier: earlierBlock(body.earlier),
        screen: context.screen?.place ? { screen: context.screen.screen, label: context.screen.place.name } : null,
        // Not stored, so there is nothing to come back to: it ends with its browser where the platform says that has gone, and with Stop.
        requestSignal: signal,
        stoppable: { userId: ctx.user_id, arrivedAt: body.arrivedAt },
        store: null,
        clientTurnId: body.clientTurnId,
        describeError: describeTurnError,
        checkGrounding: groundingCheck,
        onFinished,
      },
      { kind: 'message', text: body.text },
    );
  }
}

/**
 * A player's Confirm, Cancel or edit on one of their own cards. No model is called and no allowance is claimed: the card was
 * offered inside the turn that paid for it. The CoachHelm switch and the rate limit still apply, as to a question.
 */
export async function runPlayerDecision(sb: SupabaseClient<Database>, input: PlayerDecision, loadersFor: (who: PlayerChatContext) => ScreenLoaders): Promise<Response> {
  let ctx: PlayerChatContext;
  try {
    ctx = await resolvePlayerChatContext(sb);
  } catch (err) {
    const status = err instanceof CoachContextError ? err.status : 500;
    return NextResponse.json({ error: 'Ask could not load.', ...(status === 401 ? { kind: 'signed_out' } : status === 403 || status === 404 ? { kind: 'off' } : {}) }, { status });
  }
  const helmGate = await isCoachHelmEnabledForPlayer(ctx.player_id);
  if (!helmGate.effectivelyEnabled) return NextResponse.json({ error: 'CoachHelm is off for your team.', kind: 'off' }, { status: 403 });
  const rl = await checkRateLimit(`coachhelm:chat:player:${ctx.player_id}`, RATE_LIMITS.COACHHELM_CHAT);
  if (!rl.allowed) return NextResponse.json({ error: 'Too many requests. Please slow down.', kind: 'rate' }, { status: 429 });
  later(() => sweepPlayerHeld(sb, ctx, () => toolsFor('player', ctx)));
  return playerDecisionResponse({ sb, who: ctx, tools: toolsFor('player', ctx), loaders: loadersFor(ctx), defer: later }, input);
}
