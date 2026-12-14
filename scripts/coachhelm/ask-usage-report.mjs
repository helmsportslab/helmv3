#!/usr/bin/env node
/**
 * scripts/coachhelm/ask-usage-report.mjs: how CoachHelm Ask is doing, week by week. READ-ONLY.
 *
 *   node scripts/coachhelm/ask-usage-report.mjs              the last 8 weeks, as text
 *   node scripts/coachhelm/ask-usage-report.mjs --weeks 12   more weeks
 *   node scripts/coachhelm/ask-usage-report.mjs --json       the same, as JSON
 *   node scripts/coachhelm/ask-usage-report.mjs --sql        print the queries and run nothing
 *
 * Every query is a SELECT of aggregates, run through `supabase db query --read-only ... --remote` against the linked
 * project (`scripts/db/query-json.mjs`): the database refuses a write in that session whatever the SQL says. What comes
 * back is counts, sums and percentiles by week, surface, status, tool or reason: no name, no id, no question or answer
 * text, no figure from a team's golf.
 *
 * Where it reads (and what it does before and after 20261211120000_coachhelm_ask_measure.sql is applied):
 *   - turns: golf_coachhelm_chat_messages (assistant rows) and the `data-turn-measure` part each turn now stores in its
 *     ui_parts (cost, cache tokens, first-word and total time, stop, retry, tools). Turns stored before that part existed
 *     count as `unmeasured`. Works before the migration.
 *   - chips: user rows whose ui_parts carry `data-ask-source` (the question came from a follow-up chip).
 *   - the ledger: golf_coachhelm_llm_calls (coach_chat, player_chat, chat_suggestions). Its cache and first-word columns
 *     are read only once the migration added them; a player's Ask is measured only here (it keeps no conversation).
 *   - task cards: golf_coachhelm_action_runs (by proposed_at), by status. "ignored" is a card still proposed an hour after it was shown.
 *   - thumbs: golf_coachhelm_chat_feedback, once the migration created it; before, the section says it is not there.
 */
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliGuard } from '../lib/cli-guard.mjs';
import { linkedQueryArgs, parseQueryRows } from '../db/query-json.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const LEDGER_MEASURE_COLUMNS = ['cache_read_tokens', 'cache_write_tokens', 'first_text_ms', 'surface', 'stop_reason'];

/** The window: Mondays, the current week included. */
const since = (weeks) => `date_trunc('week', now()) - interval '${weeks - 1} weeks'`;
const week = (col) => `to_char(date_trunc('week', ${col}), 'YYYY-MM-DD')`;
/** A row's `data-turn-measure` data, or null (a turn stored before it existed, or a ui_parts that is not a list). */
const MEASURE = `(select p -> 'data' from jsonb_array_elements(case when jsonb_typeof(m.ui_parts) = 'array' then m.ui_parts else '[]'::jsonb end) as p where p ->> 'type' = 'data-turn-measure' limit 1)`;

export const PRESENCE_SQL = `select to_regclass('public.golf_coachhelm_chat_feedback') is not null as feedback_table, (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'golf_coachhelm_llm_calls' and column_name in (${LEDGER_MEASURE_COLUMNS.map((c) => `'${c}'`).join(', ')}))::int as ledger_measure_columns`;

/**
 * The report's queries for a window of `weeks`. `has` says what the held migration added, so a query never names a table
 * or column that is not there. Pure, so the SQL is testable.
 *
 * @param {number} weeks
 * @param {{ feedbackTable: boolean, ledgerMeasure: boolean }} has
 * @returns {Record<string, string>}
 */
export function buildQueries(weeks, has) {
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 104) throw new Error('weeks must be a whole number from 1 to 104');
  const from = since(weeks);
  const q = {
    turns: `with t as (select m.created_at, m.status, m.cost_usd, coalesce(c.surface, 'unknown') as surface, ${MEASURE} as meas from public.golf_coachhelm_chat_messages m join public.golf_coachhelm_chat_conversations c on c.id = m.conversation_id where m.role = 'assistant' and m.created_at >= ${from}) select ${week('created_at')} as week, surface, status, coalesce(meas ->> 'stop', 'unmeasured') as stop, count(*)::int as turns, count(*) filter (where (meas ->> 'attempt')::int > 1)::int as retried, round(coalesce(sum(cost_usd), 0)::numeric, 4)::float as cost_usd from t group by 1, 2, 3, 4 order by 1, 2, 3, 4`,
    timing: `with t as (select m.created_at, ${MEASURE} as meas from public.golf_coachhelm_chat_messages m where m.role = 'assistant' and m.created_at >= ${from}), x as (select created_at, (meas ->> 'first_text_ms')::float as first_ms, (meas ->> 'total_ms')::float as total_ms, coalesce((meas ->> 'input_tokens')::float, 0) as input, coalesce((meas ->> 'cache_read_tokens')::float, 0) as cache_read, coalesce((meas ->> 'cache_write_tokens')::float, 0) as cache_write, coalesce((meas ->> 'cost_usd')::float, 0) as cost, jsonb_array_length(coalesce(meas -> 'features_dropped', '[]'::jsonb)) > 0 as dropped, meas ->> 'fallback_model' is not null as fell_back from t where meas is not null) select ${week('created_at')} as week, count(*)::int as measured_turns, round(percentile_cont(0.5) within group (order by first_ms)::numeric)::int as first_word_p50_ms, round(percentile_cont(0.9) within group (order by first_ms)::numeric)::int as first_word_p90_ms, round(percentile_cont(0.5) within group (order by total_ms)::numeric)::int as total_p50_ms, round(percentile_cont(0.9) within group (order by total_ms)::numeric)::int as total_p90_ms, round((sum(cache_read) / nullif(sum(input + cache_read + cache_write), 0))::numeric, 3)::float as cache_hit_share, round(sum(cost)::numeric, 4)::float as cost_usd, count(*) filter (where dropped)::int as features_dropped, count(*) filter (where fell_back)::int as fallback_model from x group by 1 order by 1`,
    tools: `with t as (select m.created_at, ${MEASURE} as meas from public.golf_coachhelm_chat_messages m where m.role = 'assistant' and m.created_at >= ${from}), calls as (select t.created_at, e ->> 'tool' as tool, e ->> 'outcome' as outcome from t cross join lateral jsonb_array_elements(case when jsonb_typeof(t.meas -> 'tools') = 'array' then t.meas -> 'tools' else '[]'::jsonb end) as e) select ${week('created_at')} as week, tool, count(*)::int as calls, count(*) filter (where outcome = 'ok')::int as ok, count(*) filter (where outcome = 'unavailable')::int as unavailable, count(*) filter (where outcome = 'error')::int as error, count(*) filter (where outcome = 'refused')::int as refused, count(*) filter (where outcome in ('invalid', 'unknown_tool'))::int as bad_call, count(*) filter (where outcome = 'proposed')::int as proposed, count(*) filter (where outcome = 'not_prepared')::int as not_prepared, round((count(*) filter (where outcome in ('error', 'invalid', 'unknown_tool', 'not_prepared'))::numeric / count(*)), 3)::float as error_rate from calls group by 1, 2 order by 1, 3 desc, 2`,
    chips: `select ${week('m.created_at')} as week, count(*)::int as questions, count(*) filter (where exists (select 1 from jsonb_array_elements(case when jsonb_typeof(m.ui_parts) = 'array' then m.ui_parts else '[]'::jsonb end) as p where p ->> 'type' = 'data-ask-source' and p -> 'data' ->> 'kind' = 'chip'))::int as from_chip from public.golf_coachhelm_chat_messages m where m.role = 'user' and m.created_at >= ${from} group by 1 order by 1`,
    ledger: has.ledgerMeasure
      ? `select ${week('created_at')} as week, task, coalesce(surface, 'unrecorded') as surface, coalesce(stop_reason, 'unrecorded') as stop, count(*)::int as calls, round(coalesce(sum(cost_usd), 0)::numeric, 4)::float as cost_usd, round((sum(cache_read_tokens)::numeric / nullif(sum(prompt_tokens + coalesce(cache_read_tokens, 0) + coalesce(cache_write_tokens, 0)), 0)), 3)::float as cache_hit_share, round(percentile_cont(0.5) within group (order by first_text_ms)::numeric)::int as first_word_p50_ms, round(percentile_cont(0.9) within group (order by first_text_ms)::numeric)::int as first_word_p90_ms, count(*) filter (where fallback_to_template)::int as failed_over from public.golf_coachhelm_llm_calls where task in ('coach_chat', 'player_chat', 'chat_suggestions') and created_at >= ${from} group by 1, 2, 3, 4 order by 1, 2, 3, 4`
      : `select ${week('created_at')} as week, task, count(*)::int as calls, round(coalesce(sum(cost_usd), 0)::numeric, 4)::float as cost_usd, coalesce(sum(prompt_tokens), 0)::bigint as prompt_tokens, coalesce(sum(completion_tokens), 0)::bigint as completion_tokens, count(*) filter (where fallback_to_template)::int as failed_over from public.golf_coachhelm_llm_calls where task in ('coach_chat', 'player_chat', 'chat_suggestions') and created_at >= ${from} group by 1, 2 order by 1, 2`,
    tasks: `select ${week('proposed_at')} as week, count(*)::int as cards, count(*) filter (where status in ('approved', 'completed', 'held', 'failed'))::int as confirmed, count(*) filter (where status in ('denied', 'cancelled'))::int as cancelled, count(*) filter (where status = 'proposed' and proposed_at < now() - interval '1 hour')::int as ignored, count(*) filter (where status = 'proposed' and proposed_at >= now() - interval '1 hour')::int as open, count(*) filter (where status = 'failed')::int as failed from public.golf_coachhelm_action_runs where proposed_at >= ${from} group by 1 order by 1`,
  };
  if (has.feedbackTable) {
    // Rows and distinct raters side by side: a player's row with no conversation is metrics only (its answer cannot be checked),
    // so one player rating many times must not read as many players. `checked`: rows tied to a stored answer.
    q.thumbs = `select ${week('created_at')} as week, case when coach_id is not null then 'coach' else 'player' end as rater, rating, coalesce(reason, 'none') as reason, count(*)::int as ratings, count(distinct rater_user_id)::int as raters, count(*) filter (where conversation_id is not null)::int as checked from public.golf_coachhelm_chat_feedback where created_at >= ${from} group by 1, 2, 3, 4 order by 1, 2, 3, 4`;
  }
  return q;
}

/** One read-only query against the linked project; rows, or a thrown error naming the section (never the SQL's values). */
function run(sql) {
  const raw = execFileSync(resolve(REPO_ROOT, 'node_modules/.bin/supabase'), linkedQueryArgs(sql), {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return parseQueryRows(raw);
}

/** Why a query failed, in one line, without the command (the SQL) the error repeats. */
function reasonOf(e) {
  const stderr = String(e?.stderr ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !/^Target:|new version|recommend updating/i.test(l));
  return (stderr.find((l) => /error|ERROR/.test(l)) ?? stderr[0] ?? String(e?.message ?? e).split('\n')[0]).slice(0, 200);
}

/** A small fixed-width table. */
export function formatTable(rows) {
  if (!rows.length) return '  (none)';
  // The CLI hands columns back sorted by name: the week first, then categories, then numbers.
  const keys = Object.keys(rows[0]);
  const numeric = (c) => rows.every((r) => r[c] === null || typeof r[c] === 'number');
  const cols = [...keys.filter((c) => c === 'week'), ...keys.filter((c) => c !== 'week' && !numeric(c)), ...keys.filter((c) => c !== 'week' && numeric(c))];
  const cell = (v) => (v === null || v === undefined ? '-' : String(v));
  const width = cols.map((c) => Math.max(c.length, ...rows.map((r) => cell(r[c]).length)));
  const line = (vals) => '  ' + vals.map((v, i) => v.padEnd(width[i])).join('  ').trimEnd();
  return [line(cols), line(width.map((w) => '-'.repeat(w))), ...rows.map((r) => line(cols.map((c) => cell(r[c]))))].join('\n');
}

const TITLES = {
  turns: 'Turns (assistant rows), by week, surface, status and how the turn ended',
  timing: 'Time and cache (measured turns): first word and total, p50 / p90 in ms; cache hit share of input tokens',
  tools: 'Tool calls, by week and tool (error_rate: error, bad call or not prepared, over calls)',
  chips: 'Questions, and how many came from a follow-up chip',
  ledger: 'Model-call ledger (coach_chat, player_chat, chat_suggestions)',
  tasks: 'Task cards: confirmed (approved, completed, held, failed), cancelled, ignored (still proposed after an hour)',
  thumbs: 'Thumbs on answers, by rater, rating and reason',
};

function main() {
  const cli = cliGuard({
    name: 'scripts/coachhelm/ask-usage-report.mjs',
    summary:
      'Weekly aggregates of how CoachHelm Ask is doing: turns, failures by reason, cost, cache hit share, first-word and total time, tool error rates, task cards and thumbs. SELECT-only against the linked Supabase project; prints aggregates only (no names, ids or text).',
    usage: '[--weeks <n>] [--json] [--sql]',
    options: [
      ['--weeks <n>', 'Weeks to report, the current one included (default 8, at most 104).'],
      ['--json', 'Print JSON instead of text tables.'],
      ['--sql', 'Print the queries (as if the held migration were applied) and run nothing.'],
    ],
    writes: false,
    secrets: 'the Supabase CLI login and the linked project (supabase/.temp), read-only',
  });
  void cli;
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--weeks');
  const weeks = at >= 0 ? Number(argv[at + 1]) : 8;

  if (argv.includes('--sql')) {
    const all = buildQueries(weeks, { feedbackTable: true, ledgerMeasure: true });
    console.log(`-- presence\n${PRESENCE_SQL};`);
    for (const [name, sql] of Object.entries(all)) console.log(`\n-- ${name}\n${sql};`);
    return;
  }

  const presence = run(PRESENCE_SQL)[0] ?? {};
  const has = { feedbackTable: presence.feedback_table === true, ledgerMeasure: Number(presence.ledger_measure_columns) === LEDGER_MEASURE_COLUMNS.length };
  const queries = buildQueries(weeks, has);
  const out = { generated_at: new Date().toISOString(), weeks, migration_20261211120000: has.feedbackTable && has.ledgerMeasure ? 'applied' : has.feedbackTable || has.ledgerMeasure ? 'partly applied' : 'not applied', sections: {} };
  for (const [name, sql] of Object.entries(queries)) {
    try {
      out.sections[name] = run(sql);
    } catch (e) {
      out.sections[name] = { error: reasonOf(e) };
    }
  }
  if (!has.feedbackTable) out.sections.thumbs = { note: 'golf_coachhelm_chat_feedback is not there yet (20261211120000 is held).' };

  if (argv.includes('--json')) {
    console.log(JSON.stringify(out, null, 2));
    return;
  }
  console.log(`CoachHelm Ask usage, last ${weeks} week(s), generated ${out.generated_at}`);
  console.log(`Migration 20261211120000 (thumbs table, ledger measures): ${out.migration_20261211120000}`);
  for (const [name, rows] of Object.entries(out.sections)) {
    console.log(`\n${TITLES[name] ?? name}`);
    if (Array.isArray(rows)) console.log(formatTable(rows));
    else console.log(`  ${rows.error ? `could not read: ${rows.error}` : rows.note}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
