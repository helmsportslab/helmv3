/**
 * CoachHelm chat: deeper thinking for a "why" question, one turn at a time.
 *
 * A coach's surfaces run at effort `medium` (`engine/model.ts`). A question that asks for a cause ("why did scoring drop",
 * "what changed", "how come we three-putt so much") gets `high` for that turn; a look-up gets nothing extra. The level is
 * changed with the API's per-message effort (beta `mid-conversation-output-config-2026-07-01`; claude-api skill,
 * shared/model-migration.md, "Migrating to Claude Fable 5.1 from Claude Fable 5", New API features, 1): an
 * `output_config: { effort }` on a `role: 'system'` message in `messages`, so the request's own `output_config`, the tools
 * and the system blocks (the cached prefix) never change.
 *
 * Where it goes. The turn already sends one system message straight after the coach's words (the date, the screen, the
 * tone: `TurnDeps.turnNote`), and two system messages side by side break the API's placement rule for a message with
 * content (it must follow a user message). So the effort rides on that message (the SDK's own type says an
 * `output_config` is accepted on a system message that carries content); a turn with no note gets an effort-only message
 * with `content: []` in the same place, the documented shape. Placed straight after a user turn with new input, it sets
 * the level for the reply to that turn.
 *
 * The level then HOLDS until another such message changes it (same reference). So "for that turn only" means: the turn
 * after a raised one carries a message back to the profile's own level, and any other turn carries nothing. What level a
 * conversation stands at is read from its stored messages, never remembered elsewhere.
 *
 * The message is stored with the turn, as the note always was, and replayed byte for byte on every later turn (the
 * history is append-only). If the API rejects it (a 400 naming `output_config`), the loop gives up the `turn_effort`
 * group: every request of the rest of the turn is sent without any per-message effort, earlier turns' included, and the
 * turn's own message is stored without it, so what is replayed later is what this turn's thinking was produced against.
 *
 * Deciding "why" is a small set of patterns over the coach's own words: no model call, no cost, the same answer every
 * time. A cause word alone is not enough: the sentence must also be about how someone is playing (a score, strokes, a part
 * of the game, a round), so "why is practice at 3" or "what changed in the app" stay at `medium`. A miss costs a turn at
 * `medium`, which is what every turn ran at before.
 *
 * Compaction. When the server has summarised the conversation (a `compaction` block), the messages before it are no longer
 * read, so the level they set is unknown: a turn after one sends its level explicitly.
 */
import type { ChatFeatures, ModelMessage, ModelProfile } from './model';

export const TURN_EFFORT_BETA = 'mid-conversation-output-config-2026-07-01' as const;

export type TurnEffort = ModelProfile['effort'];

/** Asks for a cause, a change or a diagnosis. Matched against the lowercased question with curly quotes straightened. */
const WHY: readonly RegExp[] = [
  /\bwhy\b/,
  /\bhow come\b/,
  /\bwhat(?:'s| is| has)? changed\b/,
  /\bwhat(?:'s| is| has been) (?:causing|driving|behind)\b/,
  /\bwhat caused\b/,
  /\b(?:the )?reason (?:for|behind|that)\b/,
  /\bwhere (?:is|are|did|has|have) .{0,40}\b(?:losing|lost|dropping|dropped|leaking|bleeding) (?:strokes|shots)\b/,
  /\bexplain (?:the )?(?:drop|dip|slide|slump|change|difference|decline|jump|rise)\b/,
];

/**
 * How someone is playing: the sentence must name one of these for a cause word to count. Logistics (practice times, the
 * schedule, the app, a bus, a lineup page) have none of them.
 */
const PERFORMANCE = /\b(?:scor\w*|strokes?|shots?|sg|putt\w*|three[- ]putt\w*|3[- ]putt\w*|driv(?:e|er|es|ing)|off the tee|tee shots?|approach\w*|irons?|wedges?|chip\w*|pitch\w*|short game|bunkers?|sand saves?|scrambl\w*|up and downs?|rounds?|averag\w*|avg|gir|greens?|fairways?|birdies?|bogeys?|double bogeys?|pars?|over par|under par|handicap|stats?|numbers|form|slump\w*|struggl\w*|inconsisten\w*|consisten\w*|lost|lose|losing|won|win|winning|finish(?:ed)?|results?|performance|playing (?:well|badly|poorly|worse|better|bad))\b/;

/**
 * A request to write or do something, whose words may contain "why" ("draft a message telling the team why practice moved"):
 * the work is the writing, not a diagnosis. "Tell me why" is a question.
 */
const TASK_LEAD = /^(?:please\s+)?(?:draft|write|send|message|text|email|tell(?! me\b)|remind|announce|post|create|add|schedule|book|set|make|plan|build|log|record|save|note)\b/;

/** True when the coach's question asks why something is so (a cause, a change), as opposed to looking a figure up. */
export function isWhyQuestion(question: string): boolean {
  const q = question
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!q || TASK_LEAD.test(q)) return false;
  return WHY.some((re) => re.test(q)) && PERFORMANCE.test(q);
}

type SystemWithEffort = { role: 'system'; content?: unknown; output_config?: { effort?: unknown } | null };

const effortOf = (message: ModelMessage): TurnEffort | null => {
  if (message.role !== 'system') return null;
  const effort = (message as SystemWithEffort).output_config?.effort;
  return effort === 'low' || effort === 'medium' || effort === 'high' ? effort : null;
};

/** True when any message carries a per-message effort: the request then needs the beta header. */
export const carriesTurnEffort = (messages: readonly ModelMessage[]): boolean => messages.some((m) => effortOf(m) !== null);

const compacts = (message: ModelMessage): boolean => Array.isArray(message.content) && (message.content as Array<{ type?: unknown }>).some((b) => b?.type === 'compaction');

/**
 * The level the conversation stands at after these messages: the last per-message effort in them, null for the request's own,
 * or 'unknown' when the server has compacted the conversation after an effort was set (the message that set it is no longer read).
 */
export function standingEffort(messages: readonly ModelMessage[]): TurnEffort | null | 'unknown' {
  let compacted = false;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]!;
    const effort = effortOf(message);
    if (effort) return compacted ? 'unknown' : effort;
    if (compacts(message)) compacted = true;
  }
  return null;
}

/**
 * The per-message effort this turn should carry, or null for none. `why`: the coach asked for a cause. The profile's `whyEffort`
 * for a why, its own level otherwise; null when that is already where the conversation stands (nothing to send), or when the
 * feature is off.
 */
export function turnEffortFor(args: { why: boolean; profile: ModelProfile; features: ChatFeatures; history: readonly ModelMessage[] }): TurnEffort | null {
  if (!args.features.turnEffort) return null;
  const want = args.why ? args.profile.whyEffort : args.profile.effort;
  const standing = standingEffort(args.history) ?? args.profile.effort;
  // After a compaction the level is not known: say it.
  return standing !== 'unknown' && want === standing ? null : want;
}

/**
 * The turn's opening messages (the coach's message, then its system note when there is one) with the effort on them: on the note
 * when there is one, else as an effort-only system message after the coach's message. Unchanged when `effort` is null.
 */
export function withTurnEffort(asked: readonly ModelMessage[], effort: TurnEffort | null): ModelMessage[] {
  if (!effort) return [...asked];
  const last = asked.at(-1);
  if (last?.role === 'system') return [...asked.slice(0, -1), { ...last, output_config: { effort } } as ModelMessage];
  return [...asked, { role: 'system', content: [], output_config: { effort } } as ModelMessage];
}

/**
 * The messages without any per-message effort: what a request carries once the `turn_effort` group has been given up. An
 * effort-only message is left out whole; a note keeps its words and loses only the effort. Messages without one are the same
 * objects.
 */
export function withoutTurnEffort(messages: readonly ModelMessage[]): ModelMessage[] {
  const out: ModelMessage[] = [];
  for (const message of messages) {
    if (effortOf(message) === null && !(message.role === 'system' && 'output_config' in message)) {
      out.push(message);
      continue;
    }
    const { output_config: _effort, ...rest } = message as SystemWithEffort;
    const content = rest.content;
    if (content === undefined || (Array.isArray(content) && content.length === 0) || content === '') continue;
    out.push(rest as ModelMessage);
  }
  return out;
}
