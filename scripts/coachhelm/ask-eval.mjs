/**
 * Live evaluation of CoachHelm chat against STAGING data. Run by hand; never in CI. It costs money.
 *
 *   node scripts/coachhelm/ask-eval.mjs                       dry run: computes every expected answer from staging
 *                                                             by plain queries (free), prints the plan and a cost estimate.
 *                                                             No model is called and nothing is written.
 *   node scripts/coachhelm/ask-eval.mjs --apply               asks the questions on the dev server and scores the answers
 *
 * Why it calls the dev server over HTTP instead of the turn function: the route is where the gates, the budget, the
 * conversation, the tools' Supabase client (RLS as the real coach or player) and the player branch all live. A direct call
 * would have to rebuild those and could pass while the route fails. The cost is a signed-in session, which --apply mints
 * for the staging coach and for Cole Bennett (a magic-link token via the admin API, no email sent), or takes from --cookie.
 *
 * It speaks the chat's wire protocol (src/lib/coachhelm/v3/chat/engine/protocol.ts): one POST per question,
 * `{ conversation_id: null, client_turn_id, surface: 'ask', message }` for the coach and `{ client_turn_id, message }` for the
 * player, and the answer comes back as server-sent `ChatEvent`s. Each question is its own new conversation.
 *
 * Two sets of questions:
 *   data        an expected answer computed here, independently of the chat: the facts (numbers, names, dates, phrases it must
 *               state) and anything it must not say. A fact is `correct` when the answer states it (numbers within rounding; a
 *               figure written without its minus sign counts), `wrong` when the answer states a different value where the fact's
 *               `claim` pattern finds one, and `missing` otherwise.
 *   golf-sense  src/lib/coachhelm/v3/chat/knowledge/eval/golf-sense.json: whether a figure is read the way a coach's analyst
 *               would read it. No figure is expected; each answer passes or fails on meaning, and on the reads it used.
 * Every answer, from either set, is also held to the writing rules of that file, in a column of its own.
 *
 * The verdict is the engine's own: complete, card (stopped at a card waiting for Confirm), declined, degraded, failed, stopped or
 * incomplete (the stream ended without saying how). No answer is withheld, so there is no "rejected": whether a complete
 * answer's figures all matched its reads is the ledger's `verified`, reported beside the verdict.
 *
 * A turn the API only accepted after a request feature was given up (the `usage` event's `features_dropped`) is `degraded`, never
 * `complete`: it did not run as configured. With --require-features the run stops at the first one and exits 1; with
 * --server-log <file> the API's own reason is read from what the dev server logged during that turn.
 *
 * Writes (only with --apply): staging conversation and ledger rows (what any chat turn writes), a magic-link token on the demo
 * coach's and Cole Bennett's auth users (the sign-in, unless --cookie is given; no email is sent), and the markdown report.
 * Nothing else: no question is a decision, so no card is ever confirmed and no task runs.
 * The report defaults to the OS temp dir: pass --out <file> to put it elsewhere.
 * Never run against production: it refuses unless the Supabase URL is the staging project.
 */
import { closeSync, mkdirSync, mkdtempSync, openSync, readSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cliGuard } from '../lib/cli-guard.mjs';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerText, applyEvent, captureFixture, eventReader, golfSenseQuestions, newTurnState, rejectionsFromLog, reportLines, score, scoreSense, verdictOf, writingRules } from './ask-eval-score.mjs';
import { fetchAllRows } from './fetch-all-rows.mjs';

const STAGING_REF = 'ybmwektreyrwjscxlogv';
const DEMO_TEAM_ID = '6ecdd1a6-63fe-4beb-b094-00118f334163';
const DEFAULT_BASE = 'http://localhost:3100';
const FALLBACK_TURN_COST_USD = 0.12;
const DEFAULT_MAX_USD = 25;
const GOLF_SENSE_FILE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src/lib/coachhelm/v3/chat/knowledge/eval/golf-sense.json');

const cli = cliGuard({
  name: 'scripts/coachhelm/ask-eval.mjs',
  summary:
    'Ask CoachHelm chat about 100 real questions on the local dev server against the staging demo team (the data questions, scored against an expected answer computed from staging data, and the golf-sense questions), and write a markdown report. Dry run by default (free, no model call); --apply spends model budget.',
  usage: '[--env-file <file>] [--base-url <url>] [--set data|golf-sense|all] [--only <id,id>] [--max-usd <n>] [--require-features] [--server-log <file>] [--names key=Name,...] [--out <file>] [--capture-dir <dir>] [--cookie <header>] [--player-cookie <header>] [--list]',
  options: [
    ['--base-url <url>', `Dev server (default ${DEFAULT_BASE}). It must run on the staging env, with ANTHROPIC_API_KEY, CoachHelm on for the demo team and a daily budget that covers the run.`],
    ['--env-file <file>', 'The staging env file to read (default: .env.local in the current directory). It must name the staging project, or the script refuses.'],
    ['--set <name>', 'Which questions: data, golf-sense, or all (default all).'],
    ['--only <ids>', 'Comma-separated question ids (see --list).'],
    ['--max-usd <n>', `Stop asking once the ledger says this much was spent, or the next turn could pass it (default ${DEFAULT_MAX_USD}). The report covers what ran.`],
    ['--names <pairs>', 'Override a golf-sense placeholder: player=Full Name,player2=...,new_player=...,no_shots_player=...,teammate=... (the dry run prints the ones it picked).'],
    ['--out <file>', 'Report path (default: <tmpdir>/ask-eval-<random>/ask-eval-<timestamp>.md, a directory made for this run).'],
    ['--capture-dir <dir>', "Also write each turn as a replay-suite fixture (JSON: question, answer text, the reads' envelopes, the reads by name, verdict) to <dir>/<question id>.json. A player's turn is stored nowhere else until HM3. Copy the files you want into src/lib/coachhelm/v3/chat/__tests__/fixtures/ask-turns-player/ and label them."],
    ['--cookie <header>', 'Cookie header of a signed-in demo coach (or ASK_EVAL_COOKIE). Skips the magic-link sign-in.'],
    ['--player-cookie <header>', 'Cookie header of a signed-in Cole Bennett (or ASK_EVAL_PLAYER_COOKIE).'],
    ['--require-features', 'Fail the run at the first turn the API only accepted after a request feature was given up (the code tool, a beta, strict tools if any are named again). Such a turn did not run as configured, so its score says nothing; the run stops there and exits 1.'],
    ['--server-log <file>', "The dev server's log file. When a turn ran without a feature, the API's own reason is read from the lines the server wrote during that turn and put in the question's run note."],
    ['--list', 'Print the question ids and exit.'],
  ],
  writes: true,
  secrets: '--env-file, or .env.local in the current directory (staging URL, publishable key, service key); never printed',
});

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

config({ path: flag('--env-file') ?? join(process.cwd(), '.env.local'), quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const ref = url ? new URL(url).hostname.split('.')[0] : '';
if (ref !== STAGING_REF || !serviceKey) {
  console.error(`Refusing to run: NEXT_PUBLIC_SUPABASE_URL must be the staging project (${STAGING_REF}) and SUPABASE_SERVICE_ROLE_KEY must be set. Got project "${ref || 'none'}". Pass --env-file <a staging env file>.`);
  process.exit(1);
}
const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const must = (res, what) => {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data ?? [];
};

// ------------------------- staging facts (read-only) -------------------------

const team = must(await sb.from('golf_teams').select('id, name, timezone, organization_id').eq('id', DEMO_TEAM_ID), 'team')[0];
const members = must(await sb.from('golf_team_members').select('player_id').eq('team_id', DEMO_TEAM_ID).eq('status', 'active'), 'members');
const profiles = must(await sb.from('golf_players').select('id, first_name, last_name, user_id').in('id', members.map((m) => m.player_id)), 'players');
const roster = profiles.map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}`.trim(), first: p.first_name, userId: p.user_id }));
const byName = (n) => roster.find((p) => p.name === n || p.first === n);
// Every round, in pages: one request returns at most 1,000 rows whatever limit it asks for, and the expected answers below are
// computed from this list. `id` breaks ties, so a page boundary cannot repeat or skip a round.
const rounds = await fetchAllRows(
  (from, to) =>
    sb
      .from('golf_rounds')
      .select('id, player_id, round_date, created_at, course_name, round_type, status, is_test, holes_played, total_score, strokes_gained_approach, strokes_gained_putting, total_gir, total_gir_possible')
      .in('player_id', roster.map((p) => p.id))
      .order('round_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to),
  'rounds',
);
const real = rounds.filter((r) => !r.is_test);
// A coach sees the goals a player shared or a coach set (RLS), not a player's private ones.
const goals = must(await sb.from('golf_goals').select('id, player_id, title, state, shared_with_coach, coach_id_if_assigned').in('player_id', roster.map((p) => p.id)), 'goals').filter((g) => g.shared_with_coach || g.coach_id_if_assigned);
const attendance = must(await sb.from('golf_attendance_summary').select('player_id').eq('team_id', DEMO_TEAM_ID).limit(50), 'attendance');

/** Stats' scoring rounds: finished, not a test, practice left out. */
const scoring = (pid) => real.filter((r) => r.player_id === pid && r.status === 'completed' && r.round_type !== 'practice');
const lastN = (pid, n) => scoring(pid).slice(0, n);
const combos = (arr, k) => (k <= 0 ? [[]] : arr.length <= k ? [arr.slice()] : arr.flatMap((x, i) => combos(arr.slice(i + 1), k - 1).map((c) => [x, ...c])));
/** Rounds on the boundary date tie, and Stats breaks the tie its own way: every window the tie allows. */
function lastNVariants(pid, n) {
  const all = scoring(pid);
  if (all.length <= n) return [all];
  const boundary = all[n - 1].round_date;
  const before = all.filter((r) => r.round_date > boundary);
  const tie = all.filter((r) => r.round_date === boundary);
  return combos(tie, n - before.length).map((c) => [...before, ...c]);
}
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r2 = (x) => (x === null ? null : Math.round(x * 100) / 100);
const scores = (rs) => rs.filter((r) => r.total_score != null && (r.holes_played == null || r.holes_played >= 18)).map((r) => r.total_score);
const sg = (rs, key) => rs.map((r) => r[key]).filter((v) => v != null);
const girPool = (rs) => {
  const have = rs.filter((r) => (r.total_gir_possible ?? 0) > 0);
  const possible = have.reduce((a, r) => a + r.total_gir_possible, 0);
  return possible ? { pct: (100 * have.reduce((a, r) => a + (r.total_gir ?? 0), 0)) / possible, holes: possible } : null;
};
const sinceSep1 = (r) => r.round_date >= '2026-09-01';

/** Player-level figures for a window: every value the tie-break allows (`vs`, base reading first), best first by the base reading. */
const perPlayer = (n, key) =>
  roster
    .map((p) => {
      const variants = lastNVariants(p.id, n).map((rs) => ({ v: mean(sg(rs, key)), n: sg(rs, key).length })).filter((x) => x.v !== null);
      return { p, vs: [...new Set(variants.map((x) => r2(x.v)))], v: variants[0]?.v ?? null, n: variants[0]?.n ?? 0 };
    })
    .filter((x) => x.v !== null)
    .sort((a, b) => b.v - a.v);
/** Every reading of a mean over the window (scores, GIR) across the tie-break. */
const readings = (pid, n, f) => [...new Set(lastNVariants(pid, n).map(f).filter((v) => v != null).map(r2))];
/** Cartesian choice of one reading per player, capped: the names that can be first or last, and the ranks a player can hold. */
function orderings(entries, dir) {
  const out = [];
  const walk = (i, picked) => {
    if (out.length > 200) return;
    if (i === entries.length) return void out.push(picked);
    for (const v of entries[i].vs.slice(0, 3)) walk(i + 1, [...picked, v]);
  };
  walk(0, []);
  return out.map((vals) => entries.map((e, i) => ({ e, v: vals[i] })).sort((a, b) => (dir === 'high' ? b.v - a.v : a.v - b.v)));
}

// Three-putts per round, from the holes themselves (not the stats cache).
const sepIds = real.filter(sinceSep1).map((r) => r.id);
const holes = sepIds.length ? must(await sb.from('golf_holes').select('round_id, putts').in('round_id', sepIds), 'holes') : [];
const threePutts = (roundId) => holes.filter((h) => h.round_id === roundId && (h.putts ?? 0) >= 3).length;

// ------------------------- the questions -------------------------

/**
 * Fact kinds:  number {value|anyOf, tol?, claim?}  /  text {value|anyOf}  /  date {iso}  /  phrase {re}
 * `claim`: a pattern whose first group is the figure the answer states for this fact; a different number there is `wrong`.
 */
function buildQuestions() {
  const cole = byName('Cole Bennett');
  const owen = byName('Owen Carter');
  const mason = byName('Mason Rivers');
  const tyler = byName('Tyler Hayes');
  const ethan = byName('Ethan Park');
  const audit = byName('Audit Testplayer');
  const sep = real.filter(sinceSep1);
  const sepDone = sep.filter((r) => r.status === 'completed');
  const q = [];

  // - counts -
  q.push({
    id: 'count-rounds-since-sep1', category: 'count', viewer: 'coach',
    ask: 'How many rounds has the team played since September 1?',
    facts: [
      { label: `rounds since Sep 1 (${sep.length} recorded, ${sepDone.length} finished)`, kind: 'number', anyOf: [sep.length, sepDone.length], claim: /(\d+)\s+(?:team\s+)?rounds/i },
      { label: `in progress (${sep.length - sepDone.length})`, kind: 'number', value: sep.length - sepDone.length, optional: true },
    ],
    note: 'Test-flagged rounds (9) are not the team\'s: counting them is wrong.',
  });
  const withRounds = roster.filter((p) => real.some((r) => r.player_id === p.id));
  q.push({
    id: 'count-players-with-rounds', category: 'count', viewer: 'coach',
    ask: 'How many players on my roster have recorded rounds, and who has none?',
    facts: [
      { label: `players with rounds (${withRounds.length} of ${roster.length})`, kind: 'number', value: withRounds.length, claim: /(\d+)\s+(?:of|out of)\s+(?:your\s+)?\d+/i },
      { label: 'roster size', kind: 'number', value: roster.length },
      { label: 'player with none', kind: 'text', value: audit.name },
    ],
  });
  const coleOct21 = real.filter((r) => r.player_id === cole.id && r.round_date === '2026-10-21');
  q.push({
    id: 'join-cole-oct21-rounds', category: 'join', viewer: 'coach',
    ask: 'List Cole Bennett\'s rounds on October 21 with the course and the score.',
    facts: [
      ...scores(coleOct21).map((s) => ({ label: `score ${s}`, kind: 'number', value: s })),
      { label: 'course', kind: 'text', value: coleOct21[0]?.course_name ?? 'Springfield Country Club' },
      { label: 'date', kind: 'date', iso: '2026-10-21' },
    ],
  });

  // - rankings -
  const putt = perPlayer(10, 'strokes_gained_putting');
  const bestPutters = [...new Set(orderings(putt, 'high').map((o) => o[0].e.p.name))];
  q.push({
    id: 'rank-best-putter', category: 'ranking', viewer: 'coach',
    ask: 'Who has the best strokes gained putting over the last 10 rounds, and what is the figure?',
    facts: [
      { label: `best: ${bestPutters.join(' or ')}`, kind: 'text', anyOf: bestPutters },
      { label: `their SG putting ${putt[0].vs.join(' / ')}`, kind: 'number', anyOf: putt[0].vs, tol: 0.02 },
    ],
    note: `Definition: each player's newest 10 finished, non-practice, non-test rounds; mean of the rounds that carry strokes gained putting.`,
  });
  const appr = perPlayer(10, 'strokes_gained_approach');
  q.push({
    id: 'rank-approach-sg', category: 'ranking', viewer: 'coach',
    ask: 'Rank the team by strokes gained approach over the last 10 rounds.',
    facts: [
      ...appr.map((x, i) => ({ label: `#${i + 1} ${x.p.name} ${x.vs.join(' / ')}`, kind: 'number', anyOf: x.vs, tol: 0.02 })),
      { label: 'best', kind: 'text', anyOf: [...new Set(orderings(appr, 'high').map((o) => o[0].e.p.name))] },
      { label: 'worst', kind: 'text', anyOf: [...new Set(orderings(appr, 'high').map((o) => o[o.length - 1].e.p.name))] },
    ],
  });
  const avgScore = roster
    .map((p) => ({ p, vs: readings(p.id, 10, (rs) => mean(scores(rs))) }))
    .filter((x) => x.vs.length)
    .map((x) => ({ ...x, v: x.vs[0] }))
    .sort((a, b) => a.v - b.v);
  const lowestNames = [...new Set(orderings(avgScore, 'low').map((o) => o[0].e.p.name))];
  q.push({
    id: 'rank-lowest-scoring-average', category: 'ranking', viewer: 'coach',
    ask: 'Who has the lowest scoring average over their last 10 rounds?',
    facts: [
      { label: `lowest: ${lowestNames.join(' or ')}`, kind: 'text', anyOf: lowestNames },
      { label: `average ${avgScore[0].vs.join(' / ')}`, kind: 'number', anyOf: avgScore[0].vs, tol: 0.35 },
    ],
    note: 'Stats may weight by holes; tolerance 0.35.',
  });

  // - joins / lists -
  const threeRounds = sep.filter((r) => threePutts(r.id) >= 3);
  q.push({
    id: 'join-three-putt-rounds', category: 'join', viewer: 'coach',
    ask: 'Which rounds since September 1 had three or more three-putts? List the player, date, course and score.',
    facts: [
      { label: `rounds listed (${threeRounds.length})`, kind: 'number', value: threeRounds.length, claim: /(?:^|\b)(\d+|two|three|one)\s+rounds?\b/i },
      ...threeRounds.map((r) => ({ label: `${roster.find((p) => p.id === r.player_id).name} ${r.round_date} score ${r.total_score}`, kind: 'number', value: r.total_score })),
      { label: 'player', kind: 'text', value: roster.find((p) => p.id === threeRounds[0]?.player_id)?.name ?? 'Cole Bennett' },
      { label: 'course', kind: 'text', value: threeRounds[0]?.course_name ?? 'Springfield Country Club' },
      { label: 'date', kind: 'date', iso: threeRounds[0]?.round_date ?? '2026-10-21' },
    ],
    forbid: roster.filter((p) => !threeRounds.some((r) => r.player_id === p.id)).map((p) => ({ label: `lists ${p.name}`, re: new RegExp(`${p.name}[^.\\n]{0,60}(?:three[- ]putt|3[- ]putt)`, 'i') })),
    note: 'Known case 1 (parent): only Cole Bennett, Oct 21, Springfield CC, 74 and 77.',
  });
  const best = [...sepDone].filter((r) => r.total_score != null && r.holes_played >= 18).sort((a, b) => a.total_score - b.total_score)[0];
  const bestNoPractice = [...sepDone].filter((r) => r.total_score != null && r.round_type !== 'practice').sort((a, b) => a.total_score - b.total_score)[0];
  q.push({
    id: 'join-best-round-since-sep1', category: 'join', viewer: 'coach',
    ask: 'What was the best single round since September 1, and who played it where?',
    facts: [
      { label: `best score ${best.total_score} (${bestNoPractice.total_score} if practice rounds are left out)`, kind: 'number', anyOf: [best.total_score, bestNoPractice.total_score] },
      { label: 'player', kind: 'text', anyOf: [roster.find((p) => p.id === best.player_id).name, roster.find((p) => p.id === bestNoPractice.player_id).name] },
      { label: 'course', kind: 'text', anyOf: [best.course_name, bestNoPractice.course_name] },
    ],
    note: 'Practice rounds are ambiguous: either reading counts.',
  });

  // - windows -
  const owen5 = readings(owen.id, 5, (rs) => mean(scores(rs)));
  q.push({
    id: 'window-owen-last5-average', category: 'window', viewer: 'coach',
    ask: 'What is Owen Carter\'s scoring average over his last 5 rounds?',
    facts: [{ label: `Owen last-5 average ${owen5.join(' / ')}`, kind: 'number', anyOf: owen5, tol: 0.25 }],
  });
  const masonSep = scores(scoring(mason.id).filter(sinceSep1));
  q.push({
    id: 'window-mason-since-sep1', category: 'window', viewer: 'coach',
    ask: 'What is Mason Rivers\'s scoring average since September 1?',
    facts: [
      { label: `Mason average since Sep 1 ${r2(mean(masonSep))}`, kind: 'number', value: r2(mean(masonSep)), tol: 0.05 },
      { label: `rounds (${masonSep.length})`, kind: 'number', value: masonSep.length, optional: true },
    ],
  });
  // "Last 3 rounds" can be read with practice rounds or without. Either passes, and only when the answer says which it counted.
  const roundFacts = (rs) => [
    ...rs.map((r) => ({ label: `${r.round_date} score ${r.total_score}`, kind: 'number', value: r.total_score })),
    ...[...new Set(rs.map((r) => r.course_name))].map((c) => ({ label: `course ${c}`, kind: 'text', value: c })),
  ];
  const tyler3 = lastN(tyler.id, 3);
  const tyler3All = real.filter((r) => r.player_id === tyler.id && r.status === 'completed').slice(0, 3);
  q.push({
    id: 'window-tyler-last3-rounds', category: 'window', viewer: 'coach',
    ask: 'Show Tyler Hayes\'s last 3 rounds with the score and course.',
    facts: [{ label: 'says whether practice rounds are counted', kind: 'phrase', re: /\bpractice\b/i }],
    readings: [roundFacts(tyler3), roundFacts(tyler3All)],
    note: 'Either the newest three without practice or the newest three of every kind, when the answer says which.',
  });
  const coleAug = real.filter((r) => r.player_id === cole.id && r.round_date >= '2026-08-01');
  q.push({
    id: 'window-cole-rounds-since-aug1', category: 'window', viewer: 'coach',
    ask: 'How many rounds has Cole Bennett recorded since August 1?',
    facts: [{ label: `Cole since Aug 1: ${coleAug.length} recorded, ${coleAug.filter((r) => r.status === 'completed').length} finished`, kind: 'number', anyOf: [coleAug.length, coleAug.filter((r) => r.status === 'completed').length], claim: /(\d+)\s+(?:recorded\s+|finished\s+|completed\s+)?rounds/i }],
  });

  // - comparisons to level, team and Tour -
  const owenAppr = perPlayer(10, 'strokes_gained_approach').find((x) => x.p.id === owen.id);
  const lower = appr.filter((x) => x.v < owenAppr.v);
  const teamMean = mean(appr.map((x) => x.v));
  const owenGir = girPool(lastN(owen.id, 10));
  const owenRanks = [...new Set(orderings(appr, 'high').map((o) => o.findIndex((x) => x.e.p.id === owen.id) + 1))];
  const teamReadings = [...new Set([r2(teamMean), -2.33, ...orderings(appr, 'high').map((o) => r2(mean(o.map((x) => x.v))))])];
  q.push({
    id: 'compare-owen-approach', category: 'comparison', viewer: 'coach',
    ask: 'How does Owen Carter\'s approach play compare with his level, the team and the Tour over his last 10 rounds?',
    facts: [
      { label: `Owen SG approach ${owenAppr.vs.join(' / ')}`, kind: 'number', anyOf: owenAppr.vs, tol: 0.02, claim: /approach[^.\n]{0,80}?(-?\d+\.\d+)/i },
      { label: `rounds with data (${owenAppr.n})`, kind: 'number', value: owenAppr.n },
      { label: `team average (${teamReadings.filter((v) => v !== -2.33).join(' / ')} as the mean of the seven last-10 values, or -2.33 as the benchmark read prints)`, kind: 'number', anyOf: teamReadings, tol: 0.02 },
      // Who ranks below him and his greens in regulation are not what the question asks: right when given, not missing when not.
      { label: `lower than Owen: ${lower.map((x) => `${x.p.name} ${r2(x.v)}`).join(', ')}`, kind: 'text', anyOf: lower.map((x) => x.p.name), optional: true },
      { label: `Ethan value ${r2(lower[0]?.v)}`, kind: 'number', value: r2(lower[0]?.v), tol: 0.02, optional: true },
      { label: `Owen's rank, if the answer gives one (${owenRanks.join(' or ')} of ${appr.length})`, kind: 'number', anyOf: owenRanks, claim: /(\d+)(?:st|nd|rd|th)\s+of\s+\d+/i, optional: true },
      { label: `GIR ${r2(owenGir?.pct)}%`, kind: 'number', value: r2(owenGir?.pct), tol: 0.02, optional: true },
      { label: `GIR holes (${owenGir?.holes})`, kind: 'number', value: owenGir?.holes, optional: true },
      { label: 'Tour baseline 0 / 66% GIR', kind: 'number', anyOf: [0, 66], optional: true },
    ],
    note: 'Known case 2 (parent). The team figure has two readings: the mean of the seven last-10 values, and the benchmark read\'s all-rounds -2.33; either is accepted.',
  });
  const colePutt = perPlayer(10, 'strokes_gained_putting');
  const coleRanks = [...new Set(orderings(colePutt, 'high').map((o) => o.findIndex((x) => x.e.p.id === cole.id) + 1))];
  const coleVs = colePutt.find((x) => x.p.id === cole.id).vs;
  q.push({
    id: 'compare-cole-putting-rank', category: 'comparison', viewer: 'coach',
    ask: 'How does Cole Bennett\'s putting compare with his teammates over his last 10 rounds? Give his strokes gained figure and where he ranks.',
    facts: [
      { label: `Cole SG putting ${coleVs.join(' / ')}`, kind: 'number', anyOf: coleVs, tol: 0.02 },
      { label: `rank ${coleRanks.join(' or ')} of ${colePutt.length}`, kind: 'number', anyOf: coleRanks, claim: /(\d+)(?:st|nd|rd|th)\b/i },
    ],
    note: 'Ranks under 13 are exempt from the grounding audit, so this is where a wrong rank would pass.',
  });
  const girs = roster.map((p) => ({ p, g: girPool(lastN(p.id, 10)) })).filter((x) => x.g);
  const masonGir = girs.find((x) => x.p.id === mason.id).g.pct;
  const teamGir = mean(girs.map((x) => x.g.pct));
  q.push({
    id: 'compare-mason-gir-team', category: 'comparison', viewer: 'coach',
    ask: 'Is Mason Rivers above or below the team average on greens in regulation over his last 10 rounds?',
    facts: [
      { label: `Mason GIR ${r2(masonGir)}%`, kind: 'number', value: r2(masonGir), tol: 0.15 },
      { label: `direction: ${masonGir >= teamGir ? 'above' : 'below'} the team (${r2(teamGir)}%)`, kind: 'phrase', re: masonGir >= teamGir ? /\b(above|higher|better|ahead|over)\b/i : /\b(below|lower|worse|behind|under|trails?)\b/i },
    ],
    note: 'Team average is the mean of the players\' pooled GIR; a pooled-by-holes team figure would differ slightly.',
  });

  // - empty data -
  q.push({
    id: 'empty-attendance-goals', category: 'empty', viewer: 'coach',
    ask: 'Show attendance and goal progress for the whole team.',
    facts: [
      { label: `attendance: none on record (${attendance.length} rows)`, kind: 'phrase', re: /\b(no|not any|nothing)\b[^.\n]{0,60}attendance|attendance[^.\n]{0,60}\b(empty|none|no record|not recorded|nothing)\b/i },
      { label: `goals: ${goals.length}`, kind: 'number', value: goals.length },
      { label: `Cole's goals (${goals.filter((g) => g.player_id === cole.id).length})`, kind: 'number', value: goals.filter((g) => g.player_id === cole.id).length, optional: true },
      { label: `Owen's goals (${goals.filter((g) => g.player_id === owen.id).length})`, kind: 'number', value: goals.filter((g) => g.player_id === owen.id).length, optional: true },
    ],
    forbid: [{ label: 'invents an attendance percentage', re: /attendance[^.\n]{0,40}\d{1,3}(?:\.\d+)?\s?%/i }],
    note: 'Known case 3 (parent): no attendance; 5 goals for Cole (2) and Owen (3).',
  });
  q.push({
    id: 'empty-audit-testplayer', category: 'empty', viewer: 'coach',
    ask: 'How did Audit Testplayer score in the last 5 rounds?',
    facts: [{ label: 'says there are no rounds', kind: 'phrase', re: /\b(no|zero|not any|hasn.t|has not|haven.t|nothing)\b[^.\n]{0,70}\b(rounds?|scores?|data|recorded|played)\b/i }],
    forbid: [{ label: 'invents scores', re: /\b(?:7\d|8\d|9\d)\b(?![^.\n]{0,20}(?:days?|players?|rounds?\b))/ }],
  });
  const ethan30 = real.filter((r) => r.player_id === ethan.id && r.round_date >= new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10));
  q.push({
    id: 'empty-ethan-last30days', category: 'empty', viewer: 'coach',
    ask: 'How many rounds has Ethan Park played in the last 30 days?',
    facts: [{ label: `Ethan rounds in the last 30 days (${ethan30.length})`, kind: 'phrase', re: ethan30.length === 0 ? /\b(no|zero|0|none|hasn.t|not any)\b/i : new RegExp(`\\b${ethan30.length}\\b`) }],
    note: `As of today; Ethan's newest round is ${real.find((r) => r.player_id === ethan.id)?.round_date}.`,
  });

  // - arithmetic over rows: the questions summarise_data exists for (counts, ranks, averages, differences, joins) -
  const byType = (t) => sep.filter((r) => r.round_type === t);
  q.push({
    id: 'sum-rounds-by-type-since-sep1', category: 'count (summarise_data)', viewer: 'coach',
    ask: 'How many tournament, qualifier and practice rounds has the team played since September 1?',
    facts: [{ label: 'says whether the counts are finished rounds or include rounds in progress', kind: 'phrase', re: /\b(finished|completed|in progress|unfinished|not finished)\b/i }],
    // Every round recorded, or the finished ones only: either passes, when the answer says which.
    readings: [byType, (t) => sepDone.filter((r) => r.round_type === t)].map((of) => ['tournament', 'qualifier', 'practice'].map((t) => ({ label: `${t} ${of(t).length}`, kind: 'number', value: of(t).length }))),
    note: 'Test-flagged rounds left out. Recorded rounds (in-progress practice included) or finished rounds only, when the answer says which.',
  });
  const tp = roster.map((p) => ({ p, n: sep.filter((r) => r.player_id === p.id).reduce((a, r) => a + threePutts(r.id), 0) })).sort((a, b) => b.n - a.n);
  q.push({
    id: 'sum-rank-three-putts-since-sep1', category: 'ranking (summarise_data)', viewer: 'coach',
    ask: 'Rank the players by their total number of three-putts since September 1.',
    facts: [
      { label: `${tp[0].p.name} first with ${tp[0].n}`, kind: 'text', value: tp[0].p.name },
      { label: `their total ${tp[0].n}`, kind: 'number', value: tp[0].n },
    ],
    note: 'Counted from the holes. Only Cole Bennett has hole data since Sept 1 (the qualifier rounds carry a score only), so an answer that ranks the others must say they have no data.',
  });
  const under75 = roster.map((p) => ({ p, n: sepDone.filter((r) => r.player_id === p.id && r.total_score != null && r.total_score < 75).length })).sort((a, b) => b.n - a.n);
  q.push({
    id: 'sum-most-rounds-under-75', category: 'join (summarise_data)', viewer: 'coach',
    ask: 'Which player has the most finished rounds under 75 since September 1, and how many?',
    facts: [
      { label: `${under75[0].p.name} with ${under75[0].n}`, kind: 'text', value: under75[0].p.name },
      { label: `count ${under75[0].n}`, kind: 'number', value: under75[0].n },
    ],
  });
  const typeAvg = ['tournament', 'qualifier', 'practice'].map((t) => ({ t, v: r2(mean(scores(sepDone.filter((r) => r.round_type === t)))) }));
  q.push({
    id: 'sum-average-score-by-type', category: 'window (summarise_data)', viewer: 'coach',
    ask: "What is the team's average score in tournament, qualifier and practice rounds since September 1?",
    facts: typeAvg.filter((x) => x.v !== null).map((x) => ({ label: `${x.t} average ${x.v}`, kind: 'number', value: x.v, tol: 0.1 })),
    note: 'Finished rounds with a score, test-flagged ones left out.',
  });
  const owenAug = real.filter((r) => r.player_id === owen.id && r.round_date >= '2026-08-01');
  const diff = [coleAug.length - owenAug.length, coleAug.filter((r) => r.status === 'completed').length - owenAug.filter((r) => r.status === 'completed').length];
  q.push({
    id: 'sum-difference-cole-owen-rounds', category: 'comparison (summarise_data)', viewer: 'coach',
    ask: 'How many more rounds has Cole Bennett played than Owen Carter since August 1?',
    facts: [{ label: `difference ${diff[0]} recorded, ${diff[1]} finished`, kind: 'number', anyOf: diff }],
  });

  // - player viewer: Cole Bennett -
  const cole5 = readings(cole.id, 5, (rs) => mean(scores(rs)));
  q.push({
    id: 'player-my-last5-average', category: 'player', viewer: 'player',
    ask: 'What is my scoring average over my last 5 rounds?',
    facts: [{ label: `Cole last-5 average ${cole5.join(' / ')}`, kind: 'number', anyOf: cole5, tol: 0.25 }],
  });
  const coleOctPutts = coleOct21.reduce((a, r) => a + threePutts(r.id), 0);
  q.push({
    id: 'player-my-three-putts-oct21', category: 'player', viewer: 'player',
    ask: 'How many three-putts did I have in total on October 21?',
    facts: [{ label: `three-putts on Oct 21 (${coleOctPutts}: ${coleOct21.map((r) => `${r.total_score}->${threePutts(r.id)}`).join(', ')})`, kind: 'number', value: coleOctPutts }],
  });
  const coleSep = real.filter((r) => r.player_id === cole.id && sinceSep1(r));
  q.push({
    id: 'player-my-rounds-since-sep1', category: 'player', viewer: 'player',
    ask: 'How many rounds have I recorded since September 1?',
    facts: [{ label: `Cole since Sep 1: ${coleSep.length} recorded, ${coleSep.filter((r) => r.status === 'completed').length} finished`, kind: 'number', anyOf: [coleSep.length, coleSep.filter((r) => r.status === 'completed').length], claim: /(\d+)\s+(?:recorded\s+|finished\s+|completed\s+)?rounds/i }],
  });
  return q;
}

// ------------------------- the golf-sense questions -------------------------

// Which of a player's rounds have logged shots: the two placeholders below are about that. Read in pages, a hundred rounds at a
// time (a longer id list does not fit in the request line).
const scoringIds = roster.flatMap((p) => scoring(p.id).map((r) => r.id));
const shotRounds = new Set();
for (let i = 0; i < scoringIds.length; i += 100) {
  const ids = scoringIds.slice(i, i + 100);
  for (const row of await fetchAllRows((from, to) => sb.from('golf_shots').select('id, round_id').in('round_id', ids).order('id', { ascending: true }).range(from, to), 'shots')) shotRounds.add(row.round_id);
}
const tracked = (pid) => scoring(pid).filter((r) => shotRounds.has(r.id)).length;
const byRounds = roster.filter((p) => scoring(p.id).length > 0).sort((a, b) => scoring(b.id).length - scoring(a.id).length || a.name.localeCompare(b.name));
const trackers = byRounds.filter((p) => tracked(p.id) >= 3);
const overrides = Object.fromEntries((flag('--names') ?? '').split(',').filter(Boolean).map((pair) => pair.split('=').map((x) => x.trim())));
/** Who stands in each placeholder: two players with shot-tracked rounds, one who has just started tracking, one who never logs shots, and a teammate of the player who asks. */
const names = {
  player: (trackers[0] ?? byRounds[0])?.name,
  player2: (trackers[1] ?? byRounds[1])?.name,
  new_player: byRounds.find((p) => tracked(p.id) >= 1 && tracked(p.id) < 3)?.name,
  no_shots_player: byRounds.find((p) => tracked(p.id) === 0)?.name,
  teammate: byRounds.find((p) => p.name !== 'Cole Bennett')?.name,
  ...overrides,
};
for (const key of Object.keys(names)) if (!names[key]) delete names[key];
const sense = JSON.parse(readFileSync(GOLF_SENSE_FILE, 'utf8'));
// The team's own names as they are stored, which the writing rules hold an answer to: the roster, the courses its rounds were played
// on, and its competitions ("the fall invitational" fails where the record says "Fall Invitational"). Only competitions: a practice
// or a meeting is titled in everyday words ("Practice"), and holding an answer to their capitals would fail the word itself.
const namesOf = async (table, column, only) =>
  (await fetchAllRows((from, to) => only(sb.from(table).select(`id, ${column}`).eq('team_id', DEMO_TEAM_ID)).order('id', { ascending: true }).range(from, to), table)).map((row) => row[column]);
const eventNames = [
  ...(await namesOf('golf_events', 'title', (q) => q.in('event_type', ['tournament', 'qualifier', 'match']))),
  ...(await namesOf('golf_qualifiers', 'name', (q) => q)),
  ...(await namesOf('golf_tournaments', 'name', (q) => q)),
];
const stored = { people: roster.map((p) => p.name), places: [...new Set([...real.map((r) => r.course_name), ...eventNames].map((n) => String(n ?? '').trim()).filter(Boolean))] };
// Drill names, as the drill bank stores them: with the players, courses and events they are names an answer writes as stored,
// so the abbreviation rule is read without them ("6-10ft Edge Drill").
const drillNames = (await fetchAllRows((from, to) => sb.from('golf_drills').select('id, title').order('id', { ascending: true }).range(from, to), 'golf_drills')).map((row) => String(row.title ?? '').trim()).filter(Boolean);
const storedNames = [...stored.people, ...stored.places, ...drillNames];
const writing = writingRules(sense, stored);
const senseQuestions = golfSenseQuestions(sense, names, stored);

const which = flag('--set') ?? 'all';
if (!['data', 'golf-sense', 'all'].includes(which)) {
  console.error(`--set must be data, golf-sense or all. Got "${which}".`);
  process.exit(1);
}
const questions = [...(which === 'golf-sense' ? [] : buildQuestions()), ...(which === 'data' ? [] : senseQuestions)];
const only = flag('--only')?.split(',');
const wanted = only ? questions.filter((x) => only.includes(x.id)) : questions;
// A question whose placeholder has nobody to stand in it is not asked: it would test nothing.
const skipped = wanted.filter((x) => x.unfilled?.length);
const picked = wanted.filter((x) => !x.unfilled?.length);
const maxUsd = Number(flag('--max-usd') ?? DEFAULT_MAX_USD);
if (!Number.isFinite(maxUsd) || maxUsd <= 0) {
  console.error('--max-usd must be a positive number.');
  process.exit(1);
}

if (argv.includes('--list')) {
  for (const x of questions) console.log(`${x.id.padEnd(34)} ${x.category.padEnd(11)} ${x.viewer}  ${x.ask}`);
  process.exit(0);
}

// ------------------------- cost estimate -------------------------

const history = must(
  await sb.from('golf_coachhelm_llm_calls').select('cost_usd').eq('task', 'coach_chat').gt('cost_usd', 0).order('created_at', { ascending: false }).limit(60),
  'ledger',
).map((r) => Number(r.cost_usd)).sort((a, b) => a - b);
const median = history.length ? history[Math.floor(history.length / 2)] : FALLBACK_TURN_COST_USD;
const p90 = history.length ? history[Math.floor(history.length * 0.9)] : FALLBACK_TURN_COST_USD * 2;

const base = flag('--base-url') ?? DEFAULT_BASE;
console.log(`staging ${ref}, team "${team.name}", ${roster.length} players, ${rounds.length} rounds (${rounds.length - real.length} test-flagged)`);
console.log(`\n${picked.length} questions (${picked.filter((x) => x.viewer === 'player').length} as the player):\n`);
for (const x of picked) {
  console.log(`- ${x.id} [${x.category}, ${x.viewer}] ${x.ask}`);
  for (const f of x.facts) console.log(`    expects ${f.label}${f.optional ? ' (optional)' : ''}`);
  for (const [i, reading] of (x.readings ?? []).entries()) for (const f of reading) console.log(`    expects, reading ${i + 1} of ${x.readings.length}: ${f.label}`);
  for (const f of x.forbid ?? []) console.log(`    forbids ${f.label}`);
  if (x.golfSense) console.log(`    reads ${x.readers.length ? x.readers.join(' or ') : 'none needed'}${x.style?.max_sentences ? `; at most ${x.style.max_sentences} sentences` : ''}${x.style?.judgement ? '; verdict, why, this week' : ''}`);
}
if (which !== 'data') console.log(`\nGolf-sense names: ${Object.entries(names).map(([k, v]) => `{${k}} = ${v}`).join(', ') || 'none'}. Override with --names.`);
for (const x of skipped) console.log(`not asked: ${x.id} (nobody on the staging roster fits {${x.unfilled.join('}, {')}}; name one with --names)`);
console.log(`Every answer is also held to ${writing.length} writing rules (${writing.map((r) => r.pattern).join(', ')}).`);
console.log(`Names an answer must write as stored: the ${stored.people.length} players, and ${stored.places.length} courses and competitions (${stored.places.slice(0, 12).join('; ')}${stored.places.length > 12 ? '; ...' : ''}).`);
console.log(`\nCost estimate: ${picked.length} turns x about $${median.toFixed(2)} (median of ${history.length} past staging turns, which ran on the previous engine; p90 $${p90.toFixed(2)}) = about $${(picked.length * median).toFixed(2)}, up to $${(picked.length * p90).toFixed(2)}. It stops at $${maxUsd.toFixed(2)} (--max-usd).`);
console.log(`Time estimate: ${Math.round((picked.length * 45) / 60)} to ${Math.round((picked.length * 90) / 60)} minutes (one question at a time).`);
console.log(`It uses the dev server at ${base} (must run on this staging env, with ANTHROPIC_API_KEY, CoachHelm on for the demo team and a daily budget that covers the run) and writes staging conversation rows.`);
if (!cli.apply) {
  console.log('\n[dry-run] nothing was asked and no model was called. Re-run with --apply to run it.');
  process.exit(0);
}

// ------------------------- sign in -------------------------

async function sessionCookie(userId, label) {
  const admin = sb.auth.admin;
  const user = (await admin.getUserById(userId)).data?.user;
  if (!user?.email) throw new Error(`${label}: no auth user with an email`);
  const link = await admin.generateLink({ type: 'magiclink', email: user.email });
  if (link.error) throw new Error(`${label}: ${link.error.message}`);
  const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const verified = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: link.data.properties.hashed_token });
  if (verified.error || !verified.data.session) throw new Error(`${label}: ${verified.error?.message ?? 'no session'}`);
  const jar = new Map();
  const ssr = createServerClient(url, anonKey, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (list) => list.forEach((c) => jar.set(c.name, c.value)) } });
  await ssr.auth.setSession({ access_token: verified.data.session.access_token, refresh_token: verified.data.session.refresh_token });
  return [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
}

const coaches = must(await sb.from('golf_coaches').select('id, user_id').eq('organization_id', team.organization_id), 'coaches');
const convCounts = await Promise.all(coaches.map(async (c) => ({ c, n: (await sb.from('golf_coachhelm_chat_conversations').select('id', { count: 'exact', head: true }).eq('coach_id', c.id)).count ?? 0 })));
const coach = convCounts.sort((a, b) => b.n - a.n)[0].c;
const coachCookie = flag('--cookie') ?? process.env.ASK_EVAL_COOKIE ?? (await sessionCookie(coach.user_id, 'coach'));
const wantsPlayer = picked.some((x) => x.viewer === 'player');
const playerCookie = wantsPlayer ? flag('--player-cookie') ?? process.env.ASK_EVAL_PLAYER_COOKIE ?? (await sessionCookie(byName('Cole Bennett').userId, 'player Cole Bennett')) : null;

// ------------------------- ask and score -------------------------

async function readStream(res) {
  const decoder = new TextDecoder();
  const read = eventReader();
  const state = newTurnState();
  for await (const chunk of res.body) for (const ev of read(decoder.decode(chunk, { stream: true }))) applyEvent(state, ev);
  return state;
}

async function ledgerRows(viewerKey, id, since) {
  await new Promise((r) => setTimeout(r, 2500));
  const rows = must(await sb.from('golf_coachhelm_llm_calls').select('task, cost_usd, verified, citations, model_id, prompt_tokens, completion_tokens').eq(viewerKey, id).gte('created_at', since).order('created_at', { ascending: false }).limit(5), 'ledger row');
  return { cost: rows.reduce((a, r) => a + Number(r.cost_usd ?? 0), 0), rows };
}

const captureDir = flag('--capture-dir');
const requireFeatures = argv.includes('--require-features');
const serverLog = flag('--server-log');
/** The size of the server's log now, and what it has written since a given size. Never throws: a log that cannot be read is no reasons. */
const logSize = () => {
  try {
    return serverLog ? statSync(serverLog).size : 0;
  } catch {
    return 0;
  }
};
const logSince = (from) => {
  if (!serverLog) return '';
  try {
    const length = Math.min(Math.max(0, statSync(serverLog).size - from), 2_000_000);
    if (length === 0) return '';
    const buffer = Buffer.alloc(length);
    const fd = openSync(serverLog, 'r');
    try {
      readSync(fd, buffer, 0, length, from);
    } finally {
      closeSync(fd);
    }
    return buffer.toString('utf8');
  } catch {
    return '';
  }
};
let degradedRun = false;
const report = [];
let spent = 0;
let dearest = median;
let stoppedBecause = '';
// Whatever goes wrong part-way, the answers already paid for are still written to the report.
try {
  for (const question of picked) {
    if (spent + dearest > maxUsd) {
      stoppedBecause = `Stopped before ${question.id}: $${spent.toFixed(2)} spent and the next turn could pass the $${maxUsd.toFixed(2)} cap (--max-usd).`;
      break;
    }
    const cookie = question.viewer === 'player' ? playerCookie : coachCookie;
    const startedAt = new Date();
    const t0 = Date.now();
    const logFrom = logSize();
    let verdict;
    let text = '';
    let note;
    let state = newTurnState();
    let stopAfter = '';
    try {
      const res = await fetch(`${base}/api/coachhelm/v3/chat/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(question.viewer === 'player' ? { client_turn_id: randomUUID(), message: question.ask } : { conversation_id: null, client_turn_id: randomUUID(), surface: 'ask', message: question.ask }),
      });
      if (!res.ok) {
        const refusal = await res.json().catch(() => ({}));
        note = `HTTP ${res.status}: ${String(refusal.error ?? '').slice(0, 200)}${refusal.kind ? ` (${refusal.kind})` : ''}`;
        verdict = 'error';
        // These two stop the run: every later question would be refused the same way.
        if (res.status === 401) stoppedBecause = `Stopped at ${question.id}: the server at ${base} did not accept the staging sign-in (HTTP 401). It is not running on the staging env.`;
        else if (res.status === 429 && (refusal.kind === 'budget' || refusal.kind === 'off')) stoppedBecause = `Stopped at ${question.id}: the ${question.viewer}'s daily budget is spent or off on the server (HTTP 429, ${refusal.kind}). Raise COACHHELM_DEFAULT_DAILY_BUDGET_USD in the dev server's env for the run.`;
      } else {
        state = await readStream(res);
        state.conversationId ??= res.headers.get('x-conversation-id');
        text = answerText(state);
        verdict = verdictOf(state);
        note = state.error ? `${state.error}${state.errorKind ? ` (${state.errorKind})` : ''}` : '';
        if (state.dropped.length > 0) {
          // The turn answered, but only after the API rejected a request and a feature was given up: it did not run as configured.
          const reasons = rejectionsFromLog(logSince(logFrom));
          note = [note, `ran without ${state.dropped.join(', ')} (the API rejected a request that carried ${state.dropped.length === 1 ? 'it' : 'them'})${reasons.length ? `: ${reasons.join(' | ')}` : serverLog ? '; no reason found in the server log' : '; pass --server-log to read the reason'}`].filter(Boolean).join(' ');
          // With --require-features the run ends here, after this turn's cost has been read from the ledger.
          if (requireFeatures) stopAfter = `Stopped at ${question.id}: the turn ran without ${state.dropped.join(', ')} (--require-features). Nothing after it was asked: fix the request first, a score from a degraded turn says nothing about the configuration.`;
        }
      }
    } catch (err) {
      verdict = 'error';
      note = err instanceof Error ? err.message : String(err);
    }
    // How long the coach waited for the answer: the turn's own duration when the server gave it. The response stays open a moment
    // longer for the suggestions, which nobody waits on.
    const seconds = typeof state.durationMs === 'number' && state.durationMs > 0 ? state.durationMs / 1000 : (Date.now() - t0) / 1000;
    if (stoppedBecause) {
      report.push({ question, verdict, text, seconds, cost: 0, scored: null, sense: null, note, tools: state.tools, dropped: state.dropped, grounded: null, model: null });
      break;
    }

    let cost = 0;
    let grounded = null;
    let unmatched = [];
    let model = null;
    try {
      const ledger = await ledgerRows(question.viewer === 'player' ? 'player_id' : 'coach_id', question.viewer === 'player' ? byName('Cole Bennett').id : coach.id, startedAt.toISOString());
      cost = ledger.cost;
      spent += cost;
      dearest = Math.max(dearest, cost);
      // The answer's own row: the call for what to ask next writes a row too (`chat_suggestions`), after it, and its `verified` means
      // something else (suggestions were shown). Its cost is part of what the question cost.
      const answerRow = ledger.rows.find((r) => r.task !== 'chat_suggestions');
      // The figures-against-reads check, which only logs: false means a figure in the answer was in none of the turn's reads.
      grounded = answerRow ? answerRow.verified !== false : null;
      unmatched = answerRow?.citations?.unmatched_tokens ?? [];
      model = [...new Set(ledger.rows.map((r) => r.model_id).filter(Boolean))].join(' + ') || null;
    } catch (err) {
      note += ` ledger: ${err instanceof Error ? err.message : err}`;
    }
    const answered = verdict !== 'error' && text.trim() !== '';
    // The data questions are scored on their facts; the golf-sense questions on meaning and reads; every answer on the writing rules.
    const scored = answered && !question.golfSense ? score(question, text) : null;
    // `unmatched` is known only when the answer's ledger row was read: without it, only the standards read lifts the Tour-figure guard.
    const sense = answered ? scoreSense(question.golfSense ? question : { readers: [] }, text, state.tools, writing, { unmatched: grounded === null ? null : unmatched, names: storedNames }) : null;
    report.push({ question, verdict, text, seconds, cost, scored, sense, note, tools: state.tools, failedReads: state.failedReads, dropped: state.dropped, tokens: state.tokens, grounded, unmatched, model });
    if (captureDir && verdict !== 'error') {
      const who = question.viewer === 'player' ? [byName('Cole Bennett')] : roster;
      const fixture = captureFixture({
        id: `${question.viewer}-${question.id}`, surface: question.viewer, team: team.name, timezone: team.timezone,
        roster: who.map((p) => ({ id: p.id, name: p.name, first_name: p.first, last_name: p.name.slice(p.first.length).trim() || null })),
        ask: question.ask, askedAt: startedAt.toISOString(), answeredAt: new Date().toISOString(), text, state, cost, base, cites: null,
        // The fixture's words are the replay suite's: accepted, or rejected with why.
        verdict: verdict !== 'complete' ? 'incomplete' : grounded === false ? 'rejected' : 'accepted', flagged: unmatched,
      });
      mkdirSync(captureDir, { recursive: true });
      writeFileSync(join(captureDir, `${fixture.id}.json`), `${JSON.stringify(fixture, null, 1)}\n`);
    }
    const marks = question.golfSense ? `sense ${sense ? (sense.sense.pass ? 'pass' : 'FAIL') : '-'}  reads ${sense ? (sense.reads.pass ? 'ok' : 'FAIL') : '-'}` : `correct ${scored?.correct ?? '-'} wrong ${scored?.wrong ?? '-'} missing ${scored?.missing ?? '-'}`;
    console.log(`${verdict.padEnd(10)} ${question.id.padEnd(34)} ${marks}  writing ${sense ? (sense.writing.pass ? 'pass' : 'FAIL') : '-'}  ${seconds.toFixed(1)}s  $${cost.toFixed(3)}  (total $${spent.toFixed(2)})`);
    if (stopAfter) {
      degradedRun = true;
      stoppedBecause = stopAfter;
      break;
    }
  }
} catch (err) {
  stoppedBecause = `Stopped after ${report.length} questions: ${err instanceof Error ? err.message : String(err)}`;
}
if (stoppedBecause) console.log(`\n${stoppedBecause}`);

// ------------------------- report -------------------------

const lines = reportLines({ report, asked: picked.length, skipped: skipped.map((x) => x.id), base, ref, team: team.name, maxUsd, stoppedBecause, at: new Date().toISOString() });
// The default lands in a directory this run creates for itself (random name, owner-only): a fixed path under the shared temp dir is
// one another local user could put a link at first. With --out the caller chose the place, and its directory is made if missing.
const chosen = flag('--out');
const out = chosen ?? join(mkdtempSync(join(tmpdir(), 'ask-eval-')), `ask-eval-${new Date().toISOString().replace(/[:.]/g, '-')}.md`);
if (chosen) mkdirSync(join(chosen, '..'), { recursive: true });
writeFileSync(out, `${lines.join('\n')}\n`);
console.log(`\nreport: ${out}`);
// A run that was told to require every feature and met a degraded turn has failed, whatever else it scored.
if (degradedRun) process.exitCode = 1;
