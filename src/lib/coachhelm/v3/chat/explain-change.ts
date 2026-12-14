/**
 * CoachHelm chat: `explain_change`, the "why did this change" read.
 *
 * It splits a scoring change, this window against the window before it (the Stats page's own previous window), into parts the
 * server works out and the model only quotes:
 *
 *   a player   the scoring average's change, and strokes gained by area over the same two windows (off the tee, approach, around
 *              the green, putting). Each area's part is its change in strokes a round, so a gain of 0.4 on approach is 0.4 strokes off
 *              the score. What the areas do not account for (the courses played, rounds without strokes gained) is one more part,
 *              "other", so the parts add up to the change.
 *   the team   each player's part of the team's change, and strokes gained by area pooled over the team. A player's part is their
 *              share of the team's rounds times their average, this window less the previous one, so the parts add up exactly to the
 *              pooled change of the players who have both windows. Team Stats' own change (the same players on both sides) is set
 *              beside it when Team Stats can be read.
 *
 * Every figure comes from the Stats loader (`playerStats`, its `compare` and `sgCompare`) for the window asked; nothing is read here
 * that the Stats page does not read. Ranked by size, largest first. A Measurement per part.
 */
import { z } from 'zod';
import type { ReadTool, ToolContext, ToolResult } from './engine/tool';
import { readFigure, nowIso, type Measurement, type ToolEnvelope } from './provenance';
import { failed, nameOf, ownOrOne, round, say, sgAgainst, teamOf, withText, wordsFor } from './reader-kit';
import { screenLoaders, type PlayerStatsScreen, type StatsSgWindow } from './screen-loaders';

const CHANGE_WINDOWS = ['last5', 'last10', 'last20'] as const;
type ChangeWindow = (typeof CHANGE_WINDOWS)[number];
const WINDOW_WORDS: Record<ChangeWindow, string> = { last5: 'last 5 rounds', last10: 'last 10 rounds', last20: 'last 20 rounds' };
const AREAS = [
  ['tee', 'sg_tee', 'off the tee'],
  ['approach', 'sg_approach', 'approach'],
  ['around', 'sg_around_green', 'around the green'],
  ['putting', 'sg_putting', 'putting'],
] as const;
const SOURCE = 'Stats page';
/** How many players' Stats pages are read at once for the team. */
const AT_ONCE = 4;

type Entity = Measurement['entity'];

export interface ChangePart {
  /** What the part is: an area of the game, a player, or "other". */
  key: string;
  label: string;
  /** Strokes a round this part moved the score by: positive is worse (more strokes), negative better. */
  strokes: number;
}

/** A player's scoring change split into strokes gained areas and the rest. Pure. Null when either window has no scoring average. */
export function playerChange(page: Pick<PlayerStatsScreen, 'extra'>): { change: number; last: number; previous: number; lastRounds: number; previousRounds: number; sgRounds: { last: number; previous: number } | null; parts: ChangePart[] } | null {
  const c = page.extra.compare;
  const score = c?.rows.find((r) => r.label === 'Scoring avg');
  if (!c || !score || score.last === null || score.previous === null) return null;
  const change = score.last - score.previous;
  const sg = page.extra.sgCompare ?? null;
  const parts: ChangePart[] = [];
  if (sg) {
    for (const [k, id, words] of AREAS) {
      const a = sg.last[k];
      const b = sg.previous[k];
      // A gain in strokes gained is strokes off the score.
      if (a !== null && b !== null) parts.push({ key: id, label: words, strokes: -(a - b) });
    }
  }
  if (parts.length) parts.push({ key: 'other', label: 'not in strokes gained (the courses played, rounds without strokes gained)', strokes: change - parts.reduce((s, p) => s + p.strokes, 0) });
  return { change, last: score.last, previous: score.previous, lastRounds: c.lastRounds, previousRounds: c.previousRounds, sgRounds: sg ? { last: sg.last.rounds, previous: sg.previous.rounds } : null, parts: ranked(parts) };
}

const ranked = (parts: ChangePart[]): ChangePart[] => [...parts].sort((a, b) => Math.abs(b.strokes) - Math.abs(a.strokes));

export interface TeamPlayerWindow {
  id: string;
  name: string;
  last: number;
  previous: number;
  lastRounds: number;
  previousRounds: number;
  sg: { last: StatsSgWindow; previous: StatsSgWindow } | null;
}

/**
 * The team's pooled scoring change over the players who have both windows, split exactly into each player's part, and strokes
 * gained by area pooled the same way (each area over the players who have it in both windows). Pure.
 */
export function teamChange(players: readonly TeamPlayerWindow[]): { change: number; last: number; previous: number; players: ChangePart[]; areas: ChangePart[] } | null {
  const both = players.filter((p) => p.lastRounds > 0 && p.previousRounds > 0);
  const nLast = both.reduce((s, p) => s + p.lastRounds, 0);
  const nPrev = both.reduce((s, p) => s + p.previousRounds, 0);
  if (!both.length || nLast === 0 || nPrev === 0) return null;
  const last = both.reduce((s, p) => s + p.lastRounds * p.last, 0) / nLast;
  const previous = both.reduce((s, p) => s + p.previousRounds * p.previous, 0) / nPrev;
  const parts = both.map((p) => ({ key: p.id, label: p.name, strokes: (p.lastRounds * p.last) / nLast - (p.previousRounds * p.previous) / nPrev }));
  const areas: ChangePart[] = [];
  for (const [k, id, words] of AREAS) {
    const pool = (side: 'last' | 'previous') => {
      const have = both.filter((p) => p.sg && p.sg.last[k] !== null && p.sg.previous[k] !== null && p.sg.last.rounds > 0 && p.sg.previous.rounds > 0);
      const n = have.reduce((s, p) => s + p.sg![side].rounds, 0);
      return n > 0 ? have.reduce((s, p) => s + p.sg![side].rounds * (p.sg![side][k] as number), 0) / n : null;
    };
    const a = pool('last');
    const b = pool('previous');
    if (a !== null && b !== null) areas.push({ key: id, label: words, strokes: -(a - b) });
  }
  // Each area is pooled over its own players and rounds, so the areas alone need not add up to the change: the rest is said as its own part.
  if (areas.length) areas.push({ key: 'other', label: 'not in strokes gained (the courses played, players or rounds without strokes gained)', strokes: last - previous - areas.reduce((s, x) => s + x.strokes, 0) });
  return { change: last - previous, last, previous, players: ranked(parts), areas: ranked(areas) };
}

/**
 * Runs `fn` over `items`, `n` at a time, keeping their order, within `budgetMs`: once the budget is spent (or the turn is stopped) no
 * new batch starts and a load still running is given up, so its item comes back as `late`. Each Stats page is about twenty reads.
 */
async function inBatches<T, R>(items: readonly T[], n: number, budgetMs: number, signal: AbortSignal | undefined, fn: (t: T) => Promise<R>): Promise<Array<{ item: T; value: R | null; late: boolean }>> {
  const deadline = Date.now() + budgetMs;
  const out: Array<{ item: T; value: R | null; late: boolean }> = [];
  for (let i = 0; i < items.length; i += n) {
    const batch = items.slice(i, i + n);
    const left = deadline - Date.now();
    if (left <= 0 || signal?.aborted) {
      out.push(...batch.map((item) => ({ item, value: null, late: true })));
      continue;
    }
    const LATE = Symbol('late');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<typeof LATE>((resolve) => (timer = setTimeout(() => resolve(LATE), left)));
    const got = await Promise.all(batch.map((item) => Promise.race([fn(item), late]).then((v) => (v === LATE ? { item, value: null, late: true } : { item, value: v as R, late: false }))));
    clearTimeout(timer);
    out.push(...got);
  }
  return out;
}
/** How long the team read may spend on the players' Stats pages before it answers with the ones it has. */
const TEAM_BUDGET_MS = 20_000;

const partWords = (p: ChangePart): string => `${p.label} ${say(p.strokes, '', 2, true)}`;
const changeFigure = (entity: Entity, id: string, label: string, strokes: number, n: number, method: string): Measurement =>
  readFigure({ metric_id: id, metric_label: label, unit: 'strokes', value: round(strokes, 2), entity, window_start: null, window_end: null, sample_size: n, sample_unit: 'rounds', source: SOURCE, method, direction: 'lower_better' });

type Input = { player_id?: string; window: ChangeWindow };

async function runExplain(ctx: ToolContext, input: Input): Promise<ToolResult> {
  const load = screenLoaders(ctx).playerStats;
  if (!load) return failed('the Stats page', 'The Stats page is not connected to this chat.');
  const words = WINDOW_WORDS[input.window];
  const who = teamOf(ctx);
  // A player's own read is always theirs; a coach's is one player when named, else the team.
  const playerId = ownOrOne(ctx, input.player_id);

  if (playerId) {
    const page = await load(playerId, input.window).catch(() => null);
    if (!page) return failed('the Stats page', 'The Stats page could not be read.');
    const name = nameOf(ctx, playerId);
    const entity: Entity = { kind: 'player', id: playerId, label: name };
    const got = playerChange(page);
    if (!got) {
      const env: ToolEnvelope = { summary: `${name}: no earlier window to compare ${words} with.`, measurements: [], series: [], coverage: 'empty', coverage_note: 'Stats has no previous window here (fewer than three earlier rounds), so there is no change to explain.', as_of: nowIso(), window_label: words };
      return withText(env, [], wordsFor(ctx));
    }
    const against = sgAgainst(ctx, page.sgBaseline);
    const measurements = [
      changeFigure(entity, 'scoring_average_change', 'Scoring avg, change against the previous window', got.change, got.lastRounds, 'explain_change_player'),
      ...got.parts.map((p) => changeFigure(entity, `score_change_from_${p.key}`, `Part of the scoring change: ${p.label}`, p.strokes, got.sgRounds?.last ?? got.lastRounds, 'explain_change_player')),
    ];
    const lines = [
      `${name}, scoring average, ${words} against the ${got.previousRounds} rounds before: ${say(got.last, '', 1)} against ${say(got.previous, '', 1)}, a change of ${say(got.change, '', 2, true)} strokes a round (positive is more strokes).`,
      got.parts.length
        ? `Where it came from, largest first, in strokes a round on the score (strokes gained measured ${against}, over ${got.sgRounds?.last} and ${got.sgRounds?.previous} rounds with it): ${got.parts.map(partWords).join('; ')}. The parts add up to the change.`
        : 'Strokes gained by area is not on both windows, so the change cannot be split by area.',
    ];
    const env: ToolEnvelope = { summary: `${name}: why scoring changed, ${words} against the window before.`, measurements, series: [], detail: { kind: 'change_breakdown', player_id: playerId, change: round(got.change, 2), last: got.last, previous: got.previous, parts: got.parts.map((p) => ({ ...p, strokes: round(p.strokes, 2) })) }, coverage: got.parts.length ? 'complete' : 'partial', coverage_note: got.parts.length ? null : 'No strokes gained on both windows.', as_of: nowIso(), window_label: words };
    return withText(env, lines, wordsFor(ctx));
  }

  // The team: every active player's Stats page for the window, read a few at a time.
  const roster = who.roster;
  const loaded = await inBatches(roster, AT_ONCE, TEAM_BUDGET_MS, ctx.signal, (p) => load(p.id, input.window).catch(() => null));
  const pages = loaded.map((x) => ({ p: x.item, page: x.value }));
  const late = loaded.filter((x) => x.late).map((x) => x.item.name);
  const unread = loaded.filter((x) => !x.value && !x.late).map((x) => x.item.name);
  const missed = [unread.length ? `Could not read: ${unread.join(', ')}.` : null, late.length ? `Not read in time: ${late.join(', ')}.` : null].filter(Boolean).join(' ');
  const windows: TeamPlayerWindow[] = pages.flatMap(({ p, page }) => {
    const c = page?.extra.compare;
    const score = c?.rows.find((r) => r.label === 'Scoring avg');
    if (!page || !c || !score || score.last === null || score.previous === null) return [];
    return [{ id: p.id, name: p.name, last: score.last, previous: score.previous, lastRounds: c.lastRounds, previousRounds: c.previousRounds, sg: page.extra.sgCompare ?? null }];
  });
  const got = teamChange(windows);
  const team: Entity = { kind: 'team', id: who.team_id, label: who.team_name };
  if (!got) {
    const env: ToolEnvelope = { summary: `${who.team_name}: no player has ${words} and a window before it.`, measurements: [], series: [], coverage: missed ? 'partial' : 'empty', coverage_note: missed || 'No change to explain.', as_of: nowIso(), window_label: words };
    return withText(env, [], wordsFor(ctx));
  }
  const teamPage = screenLoaders(ctx).teamStats ? await screenLoaders(ctx).teamStats!(input.window).catch(() => null) : null;
  const shown = teamPage?.figures.find((f) => f.key === 'score')?.delta ?? null;
  const nLast = windows.reduce((s, p) => s + p.lastRounds, 0);
  const measurements = [
    changeFigure(team, 'scoring_average_change', 'Team scoring avg, change against the previous window (players with both windows, pooled)', got.change, nLast, 'explain_change_team'),
    ...got.players.map((p) => changeFigure({ kind: 'player', id: p.key, label: p.label }, 'score_change_contribution', 'Part of the team’s scoring change', p.strokes, windows.find((w) => w.id === p.key)?.lastRounds ?? 0, 'explain_change_team')),
    ...got.areas.map((a) => changeFigure(team, `score_change_from_${a.key}`, `Part of the team’s scoring change: ${a.label}`, a.strokes, nLast, 'explain_change_team')),
  ];
  const against = sgAgainst(ctx, teamPage?.sgBaseline);
  const lines = [
    `${who.team_name}, scoring average, ${words} against each player's window before, ${windows.length} players with both, rounds pooled: ${say(got.last, '', 1)} against ${say(got.previous, '', 1)}, a change of ${say(got.change, '', 2, true)} strokes a round (positive is more strokes).${shown === null ? '' : ` Team Stats shows ${say(shown, '', 1, true)}; it may differ, because Team Stats pairs the rounds differently.`}`,
    `Each player's part, largest first (their share of the rounds times their average; the parts add up to the change): ${got.players.map(partWords).join('; ')}.`,
    got.areas.length ? `By area of the game, strokes gained ${against} pooled over the players who have it in both windows, in strokes a round on the score, with the rest as its own part so they add up to the change: ${got.areas.map(partWords).join('; ')}.` : 'Strokes gained by area is not on both windows for enough players to split the change by area.',
  ];
  const env: ToolEnvelope = { summary: `${who.team_name}: why scoring changed, ${words} against the window before.`, measurements, series: [], detail: { kind: 'change_breakdown', change: round(got.change, 2), team_stats_change: shown, players: got.players.map((p) => ({ player_id: p.key, player: p.label, strokes: round(p.strokes, 2) })), areas: got.areas.map((a) => ({ ...a, strokes: round(a.strokes, 2) })) }, coverage: missed ? 'partial' : 'complete', coverage_note: missed ? `${missed} They are left out.` : null, as_of: nowIso(), window_label: words };
  return withText(env, lines, wordsFor(ctx));
}

export const explainChange: ReadTool<Input> = {
  kind: 'read',
  name: 'explain_change',
  description: 'Why scoring changed, this window against the one before: the change split into strokes gained areas and, for the team (no player_id), each player\'s part, largest first. Quote its parts.',
  input: z.object({ player_id: z.string().uuid().optional(), window: z.enum(CHANGE_WINDOWS).default('last10') }),
  progress: () => 'Working out what changed',
  run: runExplain,
};
