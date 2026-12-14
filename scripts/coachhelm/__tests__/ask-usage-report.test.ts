import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs script, scripts/ is outside tsconfig.
import { buildQueries, formatTable, PRESENCE_SQL } from '../ask-usage-report.mjs';

const BEFORE = { feedbackTable: false, ledgerMeasure: false };
const AFTER = { feedbackTable: true, ledgerMeasure: true };
const all = (q: Record<string, string>) => Object.values(q).join('\n');

describe('ask-usage-report (read-only, aggregates only)', () => {
  it('every query is a single SELECT: no write verb, no second statement', () => {
    for (const has of [BEFORE, AFTER]) {
      for (const [name, sql] of Object.entries(buildQueries(8, has) as Record<string, string>)) {
        expect(sql, name).toMatch(/^(select|with) /i);
        expect(sql, name).not.toMatch(/\b(insert|update|delete|drop|alter|create|truncate|grant)\b/i);
        expect(sql, name).not.toContain(';');
      }
    }
    expect(PRESENCE_SQL).toMatch(/^select /);
  });

  it('before the held migration it names neither the feedback table nor the ledger’s new columns', () => {
    const sql = all(buildQueries(8, BEFORE));
    expect(sql).not.toContain('golf_coachhelm_chat_feedback');
    for (const col of ['cache_read_tokens', 'cache_write_tokens', 'first_text_ms', 'stop_reason']) expect(sql).not.toMatch(new RegExp(`\\b${col}\\b(?! *')`));
    // The turn's own measure is read from ui_parts, which needs no migration.
    expect(sql).toContain("'data-turn-measure'");
  });

  it('after it, reads thumbs and the ledger measures', () => {
    const q = buildQueries(8, AFTER) as Record<string, string>;
    expect(q.thumbs).toContain('golf_coachhelm_chat_feedback');
    // Distinct raters beside rows, so one player rating many answers does not read as many players.
    expect(q.thumbs).toContain('count(distinct rater_user_id)');
    expect(q.ledger).toContain('cache_read_tokens');
  });

  it('returns no name, id or text column: only weeks, categories and numbers', () => {
    // A count of distinct raters is a number, not an id: take it out before looking for id columns.
    const sql = all(buildQueries(8, AFTER)).replaceAll('count(distinct rater_user_id)', 'count(*)');
    for (const column of ['content', 'title', 'first_name', 'last_name', 'full_name', 'email', 'message_id', 'rater_user_id', 'proposed_input']) expect(sql).not.toMatch(new RegExp(`\\b${column}\\b`));
  });

  it('takes a whole number of weeks only', () => {
    expect(() => buildQueries(0, BEFORE)).toThrow();
    expect(() => buildQueries(1.5, BEFORE)).toThrow();
    expect(() => buildQueries(Number.NaN, BEFORE)).toThrow();
    expect(buildQueries(12, BEFORE).turns).toContain("interval '11 weeks'");
  });

  it('formats rows as a table, and says when there are none', () => {
    expect(formatTable([])).toBe('  (none)');
    expect(formatTable([{ week: '2026-12-07', turns: 3, cost_usd: null }])).toBe('  week        turns  cost_usd\n  ----------  -----  --------\n  2026-12-07  3      -');
  });
});
