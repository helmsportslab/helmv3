import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { CoachChatContext } from '../context';
import type { ChatSurface, ChatTool, PlayerChatContext } from '../engine/tool';
import { policyBlock, rulesBlock } from '../instructions';
import { modelToolsFor } from '../engine/model';
import { toolsFor } from '../registry';

vi.mock('server-only', () => ({}));

const coach: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 't1', team_name: 'Rini University', timezone: 'America/New_York', roster: [] };
const player: PlayerChatContext = { ...coach, player_id: 'p1' };

/** A tool as the model is sent it: name, description and the JSON Schema of its input (the engine's own conversion, engine/model.ts). */
const definition = (t: ChatTool) => JSON.stringify({ name: t.name, description: t.description, input_schema: z.toJSONSchema(t.input, { io: 'input', unrepresentable: 'any' }), ...(t.examples ? { input_examples: t.examples } : {}) });
const tokens = (chars: number) => Math.round(chars / 4);

/** The tools another worker owns and TOOLS only registers (CONTEXT's, `context/**` and `tasks/**`). Their size is theirs; it counts toward the whole prefix. */
const REGISTERED_FOR_OTHERS = new Set(['find_in_app', 'save_note', 'remove_note', 'send_event_reminder', 'record_attendance', 'update_event', 'cancel_event', 'set_focus_area_status', 'set_goal_state', 'mark_signal_handled', 'set_qualifier_coach_pick', 'set_task_reminder', 'dismiss_signal', 'log_focus_progress', 'record_focus_outcome']);

/**
 * The search tool's own definition, which the API writes into the prefix when anything is deferred. Not measurable from
 * here (it is the API's text, not ours), so it is charged at a generous fixed size.
 */
const SEARCH_TOOL_TOKENS = 250;

function sizeOf(surface: ChatSurface, who: CoachChatContext | PlayerChatContext) {
  const all = toolsFor(surface, who);
  // What the prefix holds: the tools loaded up front. A deferred tool (`DEFERRED_TOOLS`, tool search) is out of the prefix until
  // a turn finds it, and its own size is held by the test below, so a turn that loads one stays cheap.
  const tools = all.filter((t) => !t.deferred);
  const search = all.length > tools.length ? SEARCH_TOOL_TOKENS * 4 : 0;
  const chars = (list: ChatTool[]) => list.reduce((n, t) => n + definition(t).length, 0) + search;
  const toolChars = chars(tools);
  const ownChars = chars(tools.filter((t) => !REGISTERED_FOR_OTHERS.has(t.name)));
  const policyChars = policyBlock(surface).length;
  const rulesChars = rulesBlock(surface).length;
  return { tools: tools.length, toolTokens: tokens(toolChars), policyTokens: tokens(policyChars), total: tokens(toolChars + policyChars), rulesTokens: tokens(rulesChars), own: tokens(ownChars + rulesChars), largest: tools.map((t) => [t.name, tokens(definition(t).length)] as const).sort((a, b) => b[1] - a[1]).slice(0, 3) };
}

/**
 * The cached prefix is the tool definitions followed by the policy. Measured the same way (characters / 4, the engine's own schema
 * conversion) the previous stack was 26,063 with its 71 tools and tournaments on; the route's own note called it 39k in real tokens.
 *
 * Two ceilings. The tools this file's owner wrote, with the rules (`rulesBlock`), stay under the original 12,000: that is what keeps a new
 * tool or a long description from quietly undoing the work. Everything cached (those, the tools registered for CONTEXT, and the whole
 * policy with KNOWLEDGE's golf block and data map) stays under 21,000 (owner, 10 Nov: the model must know golf and where things are, and
 * a cached prefix is nearly free on this model).
 */
describe('the cached prefix: tool definitions and policy', () => {
  it.each([
    ['ask', coach],
    ['practice_helper', coach],
    ['quick_chat', coach],
    ['player', player],
  ] as const)('%s stays under 26,000 tokens, and its own tools and rules under 14,600', (surface, who) => {
    const size = sizeOf(surface, who);
    console.info(`prefix ${surface}: ${size.tools} tools, ${size.toolTokens} tokens of definitions + ${size.policyTokens} of policy (${size.rulesTokens} of rules, the rest golf and the data map) = ${size.total}; own tools and rules ${size.own}; largest ${size.largest.map(([n, t]) => `${n} ${t}`).join(', ')}`);
    // 12,300, the lead's allowance of 11 Nov 2026 (was 12,000, then 12,150), for the rules on how an answer is shaped, dates, bracketed
    // ids and "not tracked", and, after the first full eval run (44 of 99 answers broke a writing rule), the four-sentence limit, no
    // label or bold lead-in, no words before a read, and names as stored. Ask measured 12,285 before Tournaments' three tools
    // (get_tournaments, set_lineup and lock_lineup, about 420 tokens) were always on: the same brake, moved by what they weigh.
    // 14,600, 21 Dec 2026, on purpose (was 12,720): `work_out_stat` (about 1,230), which lets Ask count a stat no screen keeps, and the
    // rules that send it there instead of saying "missing" (about 300), after the reads by round type and the tournament tasks. Measured 14,421.
    expect(size.own).toBeLessThan(14_600);
    // 26,000 by the lead's decision of 10 Nov 2026 (was 21,000): the knowledge blocks carry what strokes gained means and the writing rules.
    expect(size.total).toBeLessThan(26_000);
  });

  it('a coach\'s Ask and quick chat stay clear of 24,000, where the next step is deferring rarely used tasks behind tool search', () => {
    for (const surface of ['ask', 'quick_chat'] as const) {
      const size = sizeOf(surface, coach);
      expect(size.own).toBeLessThan(14_600);
      expect(size.total).toBeLessThan(24_000);
    }
  });

  // Tool search (11 Dec 2026): the rarely used tasks and drafts are deferred, which is what freed room under the ceilings above. A
  // deferred definition is still sent with every request (the API searches it) and costs its full size on a turn that loads it, so
  // each one stays small, and the deferred set as a whole has a ceiling of its own.
  it('a deferred tool is small when a turn loads it, and the deferred set has its own ceiling', () => {
    const deferred = toolsFor('ask', coach).filter((t) => t.deferred);
    for (const tool of deferred) expect(tokens(definition(tool).length), tool.name).toBeLessThan(600);
    expect(tokens(deferred.reduce((n, t) => n + definition(t).length, 0))).toBeLessThan(9_000);
    expect(toolsFor('player', player).filter((t) => t.deferred)).toEqual([]);
  });

  it('every worked example a tool is sent passes that tool\'s own schema, as registered', () => {
    for (const surface of ['ask', 'player'] as const) {
      for (const tool of toolsFor(surface, surface === 'player' ? player : coach)) {
        for (const example of tool.examples ?? []) expect(tool.input.safeParse(example).success, `${tool.name}: ${JSON.stringify(example)}`).toBe(true);
      }
    }
    expect(toolsFor('ask', coach).find((t) => t.name === 'show_visual')?.examples?.length).toBe(3);
  });

  // The API checks each example against the JSON Schema it is SENT, not against the tool's own zod schema, and refuses the whole
  // request when one does not match (16 Dec 2026, production: "tools.14.custom: Example at index 0 is invalid", every coach's Ask
  // turn). The sent schema is the strict shape, where a field that may be absent is required and nullable, so the zod parse above
  // (which writes the missing nulls itself) passed while the API refused. This reads the sent definitions back as the API does.
  it('every worked example passes the JSON Schema the API is sent for that tool, on every surface', () => {
    for (const [surface, who] of [['ask', coach], ['practice_helper', coach], ['quick_chat', coach], ['player', player]] as const) {
      for (const sent of modelToolsFor(toolsFor(surface, who))) {
        const examples = (sent as { input_examples?: unknown[] }).input_examples ?? [];
        if (!examples.length) continue;
        const schema = z.fromJSONSchema(sent.input_schema as Parameters<typeof z.fromJSONSchema>[0]);
        examples.forEach((example, i) => expect(schema.safeParse(example).success, `${surface} ${sent.name} example ${i}: ${JSON.stringify(example)}`).toBe(true));
      }
    }
    const visual = modelToolsFor(toolsFor('ask', coach)).find((t) => t.name === 'show_visual') as { input_examples?: unknown[] } | undefined;
    expect(visual?.input_examples?.length).toBe(3);
  });

  it('the Ask tab and the practice helper send the same definitions, so they share one cache entry', () => {
    expect(toolsFor('ask', coach).map(definition)).toEqual(toolsFor('practice_helper', coach).map(definition));
    expect(policyBlock('ask')).toBe(policyBlock('practice_helper'));
    expect(policyBlock('ask')).toBe(policyBlock('quick_chat'));
  });

  it('the list is in the same order on every call', () => {
    expect(toolsFor('ask', coach).map((t) => t.name)).toEqual(toolsFor('ask', coach).map((t) => t.name));
  });
});
