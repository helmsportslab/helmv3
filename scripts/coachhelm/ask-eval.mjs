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
 * for the demo coach and one demo player (scripts/clubhouse/audit/session.mjs, which refuses every other account; no email is sent),
 * or takes from --cookie.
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
 * coach's and the demo player's auth users (the sign-in, unless --cookie is given; no email is sent), and the markdown report.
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
import { cliGuard } from '../lib/cli-guard.mjs';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoUsers, mintState } from '../clubhouse/audit/session.mjs';
import { coachSees, dataQuestions, scoringRounds } from './ask-eval-questions.mjs';
import { answerText, applyEvent, captureFixture, eventReader, golfSenseQuestions, newTurnState, rejectionsFromLog, reportLines, score, scoreCard, scoreSense, verdictOf, writingRules } from './ask-eval-score.mjs';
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
    ['--player-cookie <header>', 'Cookie header of the signed-in demo player the dry run names (or ASK_EVAL_PLAYER_COOKIE).'],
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
// Every round, in pages: one request returns at most 1,000 rows whatever limit it asks for, and the expected answers below are
// computed from this list. `id` breaks ties, so a page boundary cannot repeat or skip a round.
const rounds = await fetchAllRows(
  (from, to) =>
    sb
      .from('golf_rounds')
      .select('id, player_id, team_id, round_date, created_at, course_name, round_type, status, is_test, holes_played, total_score, strokes_gained_approach, strokes_gained_putting, total_gir, total_gir_possible')
      .in('player_id', roster.map((p) => p.id))
      .order('round_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to),
  'rounds',
);
const real = rounds.filter((r) => !r.is_test);
// Who asks: demo accounts only, and only those of this team alone (scripts/clubhouse/audit/session.mjs holds that rule). The player
// is the one with the most rounds.
const accounts = await demoUsers();
const coachUser = accounts.find((u) => u.role === 'coach');
const playerUser = accounts.find((u) => u.role === 'player');
const asker = roster.find((p) => p.userId === playerUser?.userId);
if (!coachUser || !asker) {
  console.error(`Refusing to run: staging has no demo ${coachUser ? 'player' : 'coach'} of "${team.name}" who can be signed in.`);
  process.exit(1);
}
const coach = must(await sb.from('golf_coaches').select('id').eq('user_id', coachUser.userId), 'coach')[0];
/** The rounds either of them may read: what the questions, the names and the placeholders are drawn from. */
const seen = real.filter(coachSees(DEMO_TEAM_ID));
const readable = real.filter((r) => coachSees(DEMO_TEAM_ID)(r) || r.player_id === asker.id);
// A coach sees the goals a player shared or a coach set (RLS), not a player's private ones.
const goals = must(await sb.from('golf_goals').select('id, player_id, title, state, shared_with_coach, coach_id_if_assigned').in('player_id', roster.map((p) => p.id)), 'goals').filter((g) => g.shared_with_coach || g.coach_id_if_assigned);
const attendance = must(await sb.from('golf_attendance_summary').select('player_id').eq('team_id', DEMO_TEAM_ID).limit(50), 'attendance');
/** The rows of a table for these rounds, in pages, a hundred rounds at a time (a longer id list does not fit in the request line). */
async function rowsOfRounds(table, columns, ids) {
  const rows = [];
  for (let i = 0; i < ids.length; i += 100) {
    const some = ids.slice(i, i + 100);
    rows.push(...(await fetchAllRows((from, to) => sb.from(table).select(columns).in('round_id', some).order('id', { ascending: true }).range(from, to), table)));
  }
  return rows;
}
const holes = await rowsOfRounds('golf_holes', 'id, round_id, hole_number, par, score, putts', readable.map((r) => r.id));
const shots = await rowsOfRounds('golf_shots', 'id, round_id, hole_id, shot_type, distance_to_hole_before, distance_unit_before, distance_to_hole_after, distance_unit_after, result, lie_after', readable.filter((r) => r.player_id === roster.find((p) => p.name === 'Owen Carter')?.id).map((r) => r.id));
/** Stats' scoring rounds the coach can see. */
const scoring = (pid) => scoringRounds(seen, pid);

// ------------------------- the golf-sense questions -------------------------

// Which of a player's rounds have logged shots: two of the placeholders below are about that.
const shotRounds = new Set((await rowsOfRounds('golf_shots', 'id, round_id', roster.flatMap((p) => scoring(p.id).map((r) => r.id)))).map((row) => row.round_id));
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
  teammate: byRounds.find((p) => p.id !== asker.id)?.name,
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
const stored = { people: roster.map((p) => p.name), places: [...new Set([...readable.map((r) => r.course_name), ...eventNames].map((n) => String(n ?? '').trim()).filter(Boolean))] };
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
// The team's own day: the questions with "in the last 30 days" are asked, and answered, by it.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: team.timezone || 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const questions = [...(which === 'golf-sense' ? [] : dataQuestions({ teamId: DEMO_TEAM_ID, today, askerId: asker.id, roster, rounds: real, holes, shots, goals, attendance, tests: rounds.length - real.length })), ...(which === 'data' ? [] : senseQuestions)];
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
console.log(`staging ${ref}, team "${team.name}", ${roster.length} players, ${rounds.length} rounds (${rounds.length - real.length} test-flagged, ${real.length - seen.length} played for another team and out of the coach's reach)`);
console.log(`asked as the demo coach, and as ${asker.name} for the player's questions.`);
console.log(`\n${picked.length} questions (${picked.filter((x) => x.viewer === 'player').length} as the player):\n`);
for (const x of picked) {
  console.log(`- ${x.id} [${x.category}, ${x.viewer}] ${x.ask}`);
  for (const f of x.facts) console.log(`    expects ${f.label}${f.optional ? ' (optional)' : ''}`);
  for (const [i, reading] of (x.readings ?? []).entries()) for (const f of reading) console.log(`    expects, reading ${i + 1} of ${x.readings.length}: ${f.label}`);
  for (const f of x.forbid ?? []) console.log(`    forbids ${f.label}`);
  if (x.card) console.log(`    expects the ${x.card} card; nobody confirms it`);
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

/** A fresh session for one demo account, as a Cookie header. session.mjs refuses any other account. */
const cookieOf = async (user) => (await mintState({ role: user.role, email: user.email, base })).state.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
const coachCookie = flag('--cookie') ?? process.env.ASK_EVAL_COOKIE ?? (await cookieOf(coachUser));
const wantsPlayer = picked.some((x) => x.viewer === 'player');
const playerCookie = wantsPlayer ? flag('--player-cookie') ?? process.env.ASK_EVAL_PLAYER_COOKIE ?? (await cookieOf(playerUser)) : null;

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
      const ledger = await ledgerRows(question.viewer === 'player' ? 'player_id' : 'coach_id', question.viewer === 'player' ? asker.id : coach.id, startedAt.toISOString());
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
    // A question that should end at a card may say nothing beside it: the card is its answer.
    const scored = question.golfSense || verdict === 'error' ? null : question.card ? scoreCard(question, text, state) : answered ? score(question, text) : null;
    // `unmatched` is known only when the answer's ledger row was read: without it, only the standards read lifts the Tour-figure guard.
    const sense = answered ? scoreSense(question.golfSense ? question : { readers: [] }, text, state.tools, writing, { unmatched: grounded === null ? null : unmatched, names: storedNames }) : null;
    report.push({ question, verdict, text, seconds, cost, scored, sense, note, tools: state.tools, failedReads: state.failedReads, dropped: state.dropped, tokens: state.tokens, grounded, unmatched, model });
    if (captureDir && verdict !== 'error') {
      const who = question.viewer === 'player' ? [asker] : roster;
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
