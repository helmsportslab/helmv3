// This previously ran under `node --test`, which nothing invokes, so it
// never executed. Promoted to vitest after its stale path references were
// repaired (see the audit report, 2026-08-30).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve, relative } from 'node:path';

/**
 * Regression guard for Wave W4-surface (W4D) — admin tables + the WeekView
 * calendar get a usable <md mobile fallback.
 *
 * Audit reference:
 *   docs/operations/2026-05-28-ultra-audit-MASTER-synthesis.md — responsive /
 *   "data table escapes the viewport on mobile" findings. Wide admin tables
 *   (CoachIntelligenceCard, the CRM CoachTable, the three Business-Intelligence
 *   tables, and QualifierRoundBreakdown) used a single `min-w-[…]` <table>
 *   behind a horizontal scroller, which on a phone hides columns off-screen and
 *   drops actions behind the scroll. The fix keeps the rich desktop table
 *   (now `hidden md:block` / `hidden md:table`, still inside `overflow-x-auto`)
 *   and adds a `md:hidden` card-list fallback that renders one card per row
 *   carrying the SAME columns / values / actions. WeekView additionally gets a
 *   `md:hidden` vertical day-list companion (its grid needs an 800px min-width).
 *
 * Each targeted file MUST contain BOTH:
 *   1. a desktop table/grid gated to >= md  (`hidden md:block` or
 *      `hidden md:table`), and
 *   2. a `md:hidden` mobile fallback block.
 *
 * The test FAILS on regression — i.e. if any target loses either half (a raw
 * always-visible wide table with no mobile companion, or a mobile companion
 * that is no longer gated to <md).
 */

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

// Files that must expose both a >=md desktop view and a <md mobile fallback.
//
// CoachIntelligenceCard.tsx and BusinessIntelligenceTab.tsx were the legacy
// `/golf/admin` dashboard's own copies (src/app/golf/admin/components/**),
// deleted with that unreachable tree (next.config.mjs 308-redirects
// `/golf/admin` to `/admin`; Helm Bridge is the live admin surface now).
// Dropped from TARGETS rather than left dangling.
//
// The CRM's CoachTable is one table that reshapes itself, not a table and a
// card list side by side, so it has its own test below for the same rule.
const TARGETS = [
  'src/components/golf/calendar/WeekView.tsx',
];

// A desktop surface gated to the md breakpoint and up: either a block-level
// wrapper (`hidden md:block`) or a table that only becomes a table at md
// (`hidden md:table`).
const DESKTOP_GATE_RE = /hidden\s+md:(block|table)\b/;

// The <md mobile fallback marker.
const MOBILE_FALLBACK_RE = /\bmd:hidden\b/;

function stripComments(content) {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

test('every targeted admin table / WeekView ships a >=md desktop view AND a <md mobile fallback', async () => {
  const problems = [];

  for (const rel of TARGETS) {
    const full = join(REPO_ROOT, rel);
    let raw;
    try {
      raw = await readFile(full, 'utf8');
    } catch {
      problems.push(`${rel} — file is missing (did it move or get renamed?).`);
      continue;
    }
    const content = stripComments(raw);

    if (!DESKTOP_GATE_RE.test(content)) {
      problems.push(
        `${rel} — no desktop view gated to >= md found ` +
          `(expected a "hidden md:block" wrapper or a "hidden md:table" table). ` +
          `The wide table must be hidden on phones and replaced by the card fallback.`,
      );
    }

    if (!MOBILE_FALLBACK_RE.test(content)) {
      problems.push(
        `${rel} — no "md:hidden" mobile fallback found. Every targeted table ` +
          `needs a <md card-list (or day-list) companion carrying the same ` +
          `columns / values / actions.`,
      );
    }
  }

  if (problems.length > 0) {
    assert.fail(
      `Found ${problems.length} admin-tables-mobile regression(s).\n` +
        `Wave W4D requires each admin table + WeekView to ship BOTH a >=md ` +
        `desktop table/grid and a <md mobile fallback.\n\n` +
        problems.map((p) => `  - ${p}`).join('\n'),
    );
  }
});

test('WeekView mobile companion is a vertical day-list, not the 800px grid', async () => {
  // The desktop time-grid carries `min-w-[800px]`; the <md companion must NOT
  // reuse it. Assert the wide grid wrapper is gated behind `hidden md:block`
  // so it can never force a horizontal scroll on a phone.
  const rel = 'src/components/golf/calendar/WeekView.tsx';
  const content = stripComments(await readFile(join(REPO_ROOT, rel), 'utf8'));

  assert.match(
    content,
    /hidden\s+md:block\s+min-w-\[800px\]/,
    `${rel} — the 800px-wide time-grid wrapper must be gated behind ` +
      `"hidden md:block" so it never forces a horizontal scroll on <md. ` +
      `The <md surface is the md:hidden vertical day-list.`,
  );
});

test('the CRM coach table keeps every row whole on a phone, without a second copy of the list', async () => {
  // One table: below 1024px each data column goes, and the row itself says what the main ones said. The same rule as
  // above: nothing sits off the side of a phone, and no value or action is lost there.
  const rel = 'src/app/golf/admin/crm/components/CoachTable.tsx';
  const content = stripComments(await readFile(join(REPO_ROOT, rel), 'utf8'));
  const row = content.slice(content.indexOf('const CoachRow = memo('));

  const gate = /const columnClass = \(id: ColumnId\) => \((.*)\);/.exec(content)?.[1] ?? '';
  const classes = [...gate.matchAll(/'([^']*)'/g)].map((m) => m[1]).filter((c) => c !== 'conference');
  assert.ok(classes.length > 0 && classes.every((c) => /^max-(lg|xl):hidden$/.test(c)), `${rel}: every data column must be hidden below 1024px, found ${JSON.stringify(classes)}`);
  assert.match(content, /<Heading key=\{c\.id\}[^\n]*columnClass\(c\.id\)/, `${rel}: a heading must go with its column`);
  assert.match(row, /<td key=\{c\.id\} className=\{columnClass\(c\.id\)\}/, `${rel}: a cell must go with its column`);
  assert.doesNotMatch(content, /min-w-\[\d/, `${rel}: a fixed width would push the table past a phone's edge`);

  const phoneLine = /<span className="[^"]*\blg:hidden\b[^"]*">([\s\S]*?)<\/span>\s*<\/span>\s*<\/span>/.exec(row)?.[1] ?? '';
  assert.match(phoneLine, /StageWord/, `${rel}: on a phone the row must say the stage`);
  assert.match(phoneLine, /last contacted/, `${rel}: on a phone the row must say when they were last contacted`);
  assert.match(row, /<td onClick=\{\(e\) => e\.stopPropagation\(\)\}><CoachRowMenu /, `${rel}: the row's actions must stay on a phone`);
  // A group's heading counts only the columns on screen, or the names lose their room.
  assert.match(content, /colSpan=\{shownColumns \+ 2\}/, `${rel}: a group must span only the columns shown`);
});
