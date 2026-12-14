import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { resolveCoachChatContext } from '@/lib/coachhelm/v3/chat/context';
import { heldCommitFor, playerHeldCommitFor } from '@/lib/coachhelm/v3/chat/held-runner';
import { resolvePlayerChatContext } from '@/lib/coachhelm/v3/chat/player-context';
import { toolsFor } from '@/lib/coachhelm/v3/chat/registry';
import type { RunOwner } from '@/lib/coachhelm/v3/chat/action-runs';
import type { ChatTool } from '@/lib/coachhelm/v3/chat/engine/tool';
import { cancelHeld, commitHeldNow, receiptFor, type HeldResolver } from '@/lib/coachhelm/v3/chat/undo-hold';

/** A commit runs the write and its fan-out here, as the stream route's release does. */
export const maxDuration = 60;

/**
 * One held action, the caller's own: Undo (DELETE), Open (POST ?now=1) and its receipt (GET). Another person's key is a 404, as a missing one is.
 * GET also finishes a row whose hold has ended: the client asks exactly when the ring ends, so a release that died in `after()` doesn't leave the card waiting.
 *
 * The caller is a coach, or a player answering one of their own cards (owner, 11 Dec 2026: a player's Ask may act). Each is found
 * by their own row from the session, and every ledger read and write is filtered by that owner and runs under their session.
 */
type Sb = Awaited<ReturnType<typeof createClient>>;
interface Who {
  sb: Sb;
  owner: RunOwner;
  /** Rebuilds a held row's write for this caller only, or null when this caller cannot (the context did not load). */
  resolver: () => Promise<HeldResolver | null>;
}

/** Every task a coach surface offers: the held row names its tool, not the surface that proposed it. */
function coachTaskTools(ctx: Parameters<typeof toolsFor>[1]): ChatTool[] {
  const seen = new Map<string, ChatTool>();
  for (const surface of ['ask', 'quick_chat', 'practice_helper'] as const) {
    for (const tool of toolsFor(surface, ctx)) if (tool.kind === 'task' && !seen.has(tool.name)) seen.set(tool.name, tool);
  }
  return [...seen.values()];
}

async function caller(): Promise<Who | null> {
  const sb = await createClient();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return null;
  const { data: coach, error } = await sb.from('golf_coaches').select('id').eq('user_id', auth.user.id).maybeSingle();
  if (error) return null;
  if (coach) {
    return {
      sb,
      owner: { coach_id: coach.id },
      resolver: async () => {
        const ctx = await resolveCoachChatContext(sb).catch(() => null);
        if (!ctx || ctx.coach_id !== coach.id) return null;
        const tools = coachTaskTools(ctx);
        return (row) => heldCommitFor(sb, ctx, row, tools);
      },
    };
  }
  const { data: player, error: playerError } = await sb.from('golf_players').select('id').eq('user_id', auth.user.id).maybeSingle();
  if (playerError || !player) return null;
  return {
    sb,
    owner: { player_id: player.id },
    resolver: async () => {
      const ctx = await resolvePlayerChatContext(sb).catch(() => null);
      if (!ctx || ctx.player_id !== player.id) return null;
      const tools = toolsFor('player', ctx).filter((t) => t.kind === 'task');
      return (row) => playerHeldCommitFor(sb, ctx, row, tools);
    },
  };
}

const none = () => NextResponse.json({ error: 'Not found' }, { status: 404 });

async function commit(who: Who, key: string, due_only: boolean): Promise<void> {
  const resolve = await who.resolver();
  if (!resolve) return;
  await commitHeldNow(who.sb, { ...who.owner, idempotency_key: key, due_only, resolve });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const who = await caller();
  if (!who) return none();
  const { key } = await params;
  const row = await receiptFor(who.sb, { ...who.owner, idempotency_key: key });
  if (!row) return none();
  if (row.status === 'held' && row.run_at && Date.parse(row.run_at) <= Date.now()) {
    await commit(who, key, true);
    return NextResponse.json((await receiptFor(who.sb, { ...who.owner, idempotency_key: key })) ?? row);
  }
  return NextResponse.json(row);
}

/** Open: commits early, then the client navigates. `now=1` is required, so nothing posts its way past the hold by accident. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const who = await caller();
  if (!who) return none();
  if (req.nextUrl.searchParams.get('now') !== '1') return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  const { key } = await params;
  const found = await receiptFor(who.sb, { ...who.owner, idempotency_key: key });
  if (!found) return none();
  if (found.status === 'held') await commit(who, key, false);
  const row = (await receiptFor(who.sb, { ...who.owner, idempotency_key: key })) ?? found;
  return NextResponse.json(row, { status: row.status === 'cancelled' ? 409 : 200 });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const who = await caller();
  if (!who) return none();
  const { key } = await params;
  const found = await receiptFor(who.sb, { ...who.owner, idempotency_key: key });
  if (!found) return none();
  const res = await cancelHeld(who.sb, { ...who.owner, idempotency_key: key });
  if (res === 'cancelled') return NextResponse.json({ status: 'cancelled' });
  if (res === 'late') return NextResponse.json({ status: 'late' }, { status: 409 });
  return NextResponse.json({ error: 'Could not undo' }, { status: 500 });
}
