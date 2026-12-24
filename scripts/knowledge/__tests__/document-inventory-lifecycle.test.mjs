import { describe, it, expect } from 'vitest';
import {
  categorise,
  deadSectionRefs,
  headingsIn,
  lifecycle,
  hasFinding,
  renderCategorySection,
  splitPathspec,
  LIVING_CATEGORIES,
  DONE_STATUSES,
  STATUS_HEADER_RE,
  REV_LIST_CMD_RE,
  ANCHOR_SHA_RE,
  STALENESS_THRESHOLD,
} from '../document-inventory.mjs';

// Pure-logic coverage for the three flags added to document-inventory.mjs
// (--dead-refs, --lifecycle, --staleness). No git, no filesystem — these
// exercise exactly the regexes and helpers the CLI modes are built on, the
// same shape as world-model-core.test.mjs's fixture tests. buildRows() and
// the CLI runner functions (runDeadRefs/runLifecycle/runStaleness) are
// intentionally NOT imported here: they shell out to `git` and read the
// live tree, so they are exercised end to end instead via
// `npm run docs:dead-refs`/`docs:lifecycle`/`docs:staleness` as CI gates,
// not as unit fixtures that would either need a fake repo or assert on
// this repo's current (moving) document count.

describe('LIVING_CATEGORIES', () => {
  it('matches exactly the nine categories the plan names for the ratchet', () => {
    expect(new Set(LIVING_CATEGORIES)).toEqual(
      new Set([
        'REFERENCE', 'GENERATED_TRUTH', 'CURRENT_FEATURE', 'PROCESS_CONTRACT',
        'RUNBOOK', 'POLICY', 'DESIGN_SPEC', 'STATE_SNAPSHOT', 'AGENT_SKILL',
      ]),
    );
  });

  it('excludes the historical/dated categories the ratchet must not punish', () => {
    for (const excluded of ['ARCHIVE', 'HISTORY_LEDGER', 'PLAN', 'AUDIT_SNAPSHOT', 'ADR', 'INCIDENT', 'INDEX', 'UNKNOWN']) {
      expect(LIVING_CATEGORIES).not.toContain(excluded);
    }
  });
});

describe('deadSectionRefs (sections of AGENTS.md that are cited but gone)', () => {
  const files = { 'AGENTS.md': headingsIn('# Helm\n\n## Invariants\n\n```md\n## Not a heading\n```\n\n### Next.js upgrade reminders\n') };
  const headingsOf = (path) => files[path] ?? null;

  it('reports a section the file no longer has, in any of the ways it is written', () => {
    expect(deadSectionRefs('See AGENTS.md "Production", `AGENTS.md` "Database" and `AGENTS.md`, "Context".', headingsOf)).toEqual([
      'AGENTS.md "Context"',
      'AGENTS.md "Database"',
      'AGENTS.md "Production"',
    ]);
  });

  it('accepts a section that is there, at any heading level', () => {
    expect(deadSectionRefs('`AGENTS.md` "Invariants" and AGENTS.md "Next.js upgrade reminders"', headingsOf)).toEqual([]);
  });

  it('does not take a heading inside a code block for a section, nor a missing file for an empty one', () => {
    expect(deadSectionRefs('AGENTS.md "Not a heading"; `src/gone/AGENTS.md` "Invariants"', headingsOf)).toEqual([
      'AGENTS.md "Not a heading"',
      'src/gone/AGENTS.md "Invariants"',
    ]);
  });

  it('leaves a plain mention of the file alone', () => {
    expect(deadSectionRefs('AGENTS.md says so. "Quoted" words elsewhere.', headingsOf)).toEqual([]);
  });
});

describe('STATUS_HEADER_RE (the --lifecycle status parser)', () => {
  function statusOf(body) {
    const m = STATUS_HEADER_RE.exec(body);
    return m ? m[1].toUpperCase() : null;
  }

  it('reads a plain "Status:" line', () => {
    expect(statusOf('Status: CURRENT\n\nSome content.')).toBe('CURRENT');
  });

  it('reads a bold "**Status:**" line', () => {
    expect(statusOf('**Status:** SUPERSEDED\n')).toBe('SUPERSEDED');
  });

  it('reads the all-caps "STATUS:" convention used by the existing lifecycle() classifier', () => {
    expect(statusOf('<!--\nSTATUS: DONE\nDATE: 2026-07-10\n-->')).toBe('DONE');
  });

  it('is case-insensitive on the value too', () => {
    expect(statusOf('Status: complete')).toBe('COMPLETE');
  });

  it('returns null when there is no Status header at all', () => {
    expect(statusOf('# A normal doc\n\nNo header here.')).toBeNull();
  });
});

describe('DONE_STATUSES (the --lifecycle failure set)', () => {
  it('flags exactly SUPERSEDED, DONE and COMPLETE', () => {
    expect(DONE_STATUSES.has('SUPERSEDED')).toBe(true);
    expect(DONE_STATUSES.has('DONE')).toBe(true);
    expect(DONE_STATUSES.has('COMPLETE')).toBe(true);
  });

  it('does not flag CURRENT, ACTIVE, STALE or HISTORICAL', () => {
    for (const other of ['CURRENT', 'ACTIVE', 'STALE', 'HISTORICAL']) {
      expect(DONE_STATUSES.has(other)).toBe(false);
    }
  });
});

describe('categorise() (reused, unmodified, by the new flags)', () => {
  it('still classifies memory/features/* as CURRENT_FEATURE', () => {
    expect(categorise('memory/features/golf-round-lifecycle.md', '')).toBe('CURRENT_FEATURE');
  });

  it('still classifies .claude/rules/* as POLICY', () => {
    expect(categorise('.claude/rules/shipping.md', '')).toBe('POLICY');
  });

  it('still classifies docs/archive/* as ARCHIVE regardless of body content', () => {
    expect(categorise('docs/archive/2026-08/whatever.md', 'STATUS: DONE')).toBe('ARCHIVE');
  });
});

describe('lifecycle() (the pre-existing heuristic classifier, unchanged)', () => {
  it('reads an explicit SUPERSEDED header', () => {
    expect(lifecycle('docs/x.md', 'STATUS: SUPERSEDED\n')).toBe('superseded');
  });

  it('falls back to current with no marker', () => {
    expect(lifecycle('docs/x.md', '# Just a doc')).toBe('current');
  });
});

describe('REV_LIST_CMD_RE / ANCHOR_SHA_RE (the --staleness anchor parser)', () => {
  it('extracts the sha and pathspec from a fenced rev-list command with a single glob', () => {
    const body = 'Anchor SHA for the "current" claims below: run\n' +
      "`git rev-list --count 0aa66e5bd..HEAD -- 'src/**'` to see how far the code has moved.";
    const m = REV_LIST_CMD_RE.exec(body);
    expect(m[1]).toBe('0aa66e5bd');
    expect(splitPathspec(m[2])).toEqual(['src/**']);
  });

  it('extracts multiple quoted globs from the pathspec', () => {
    const body = "`git rev-list --count fea6a6035..HEAD -- 'src/**' 'scripts/**'` to see how far";
    const m = REV_LIST_CMD_RE.exec(body);
    expect(m[1]).toBe('fea6a6035');
    expect(splitPathspec(m[2])).toEqual(['src/**', 'scripts/**']);
  });

  it('falls back to ANCHOR_SHA_RE for a bare "Anchor SHA `<sha>`." with no rev-list command', () => {
    const body = 'Anchor SHA `3d7d1b1ef`. Staleness check: run the command below.';
    expect(REV_LIST_CMD_RE.exec(body)).toBeNull();
    const m = ANCHOR_SHA_RE.exec(body);
    expect(m[1]).toBe('3d7d1b1ef');
  });

  it('does not match a doc with no Anchor SHA language at all', () => {
    const body = '# A doc\n\nNo anchor here, just prose about `src/lib/foo.ts`.';
    expect(REV_LIST_CMD_RE.exec(body)).toBeNull();
    expect(ANCHOR_SHA_RE.exec(body)).toBeNull();
  });
});

describe('splitPathspec()', () => {
  it('splits unquoted single tokens', () => {
    expect(splitPathspec('src')).toEqual(['src']);
  });

  it('preserves single- and double-quoted globs as one token each', () => {
    expect(splitPathspec(`'src/**' "scripts/**"`)).toEqual(['src/**', 'scripts/**']);
  });
});

describe('STALENESS_THRESHOLD', () => {
  it('is the 200-commit figure the plan specifies', () => {
    expect(STALENESS_THRESHOLD).toBe(200);
  });
});

// Regression coverage for the doc-inventory merge-churn fix (2026-09-23):
// the committed table used to carry In/Out backtick-reference counts, and
// because those counts change on almost any edit to a busy doc, every PR
// touching a busy feature doc conflicted with every other open PR on this
// generated file. renderCategorySection() is the pure function both the
// committed write path (refs omitted) and `--refs` (refs included) share,
// so this pins the contract directly rather than via a full CLI run.
describe('renderCategorySection() (committed table omits In/Out; --refs restores them)', () => {
  const rows = [
    {
      path: 'memory/features/example.md',
      lifecycle: 'current',
      routed: true,
      autogen: false,
      claimsAuthority: false,
      incoming: 3,
      outgoing: 5,
      deadRefs: 0,
    },
  ];

  it('the default (committed) table has no In/Out header or values', () => {
    const lines = renderCategorySection('CURRENT_FEATURE', rows);
    const joined = lines.join('\n');
    expect(joined).toContain('| Path | Lifecycle | Routed | AUTOGEN | Authority? | Dead |');
    expect(joined).not.toContain('In');
    expect(joined).not.toContain('Out');
    expect(joined).toContain('| `memory/features/example.md` | current | yes | - | - | - |');
  });

  it('--refs mode (refs: true) restores In/Out with the real counts', () => {
    const lines = renderCategorySection('CURRENT_FEATURE', rows, { refs: true });
    const joined = lines.join('\n');
    expect(joined).toContain('| Path | Lifecycle | Routed | AUTOGEN | Authority? | In | Out | Dead |');
    expect(joined).toContain('| `memory/features/example.md` | current | yes | - | - | 3 | 5 | - |');
  });

  it('leaves the ARCHIVE section unaffected by the refs flag, and never commits a count two PRs could both raise', () => {
    const archiveRows = [{ path: 'docs/archive/old.md', routed: false }];
    const withoutRefs = renderCategorySection('ARCHIVE', archiveRows).join('\n');
    const withRefs = renderCategorySection('ARCHIVE', archiveRows, { refs: true }).join('\n');
    expect(withoutRefs).toBe(withRefs);
    const two = renderCategorySection('ARCHIVE', [...archiveRows, { path: 'docs/archive/older.md', routed: false }]).join('\n');
    expect(withoutRefs).toContain('Everything under `docs/archive/`');
    expect(two).toBe(withoutRefs);
  });

  it('renders a real deadRefs count instead of the placeholder dash', () => {
    const withDead = [{ ...rows[0], deadRefs: 2 }];
    const lines = renderCategorySection('CURRENT_FEATURE', withDead);
    expect(lines.join('\n')).toContain('| `memory/features/example.md` | current | yes | - | - | 2 |');
  });

  const ordinary = { path: 'docs/clubhouse/changes/2026-12-23-a.md', lifecycle: 'current', routed: false, autogen: false, claimsAuthority: false, incoming: 0, outgoing: 1, deadRefs: 0 };

  it('an ordinary new document changes nothing in the committed table, so two PRs that each add one do not conflict', () => {
    expect(renderCategorySection('CURRENT_FEATURE', [...rows, ordinary])).toEqual(renderCategorySection('CURRENT_FEATURE', rows));
    expect(renderCategorySection('UNKNOWN', [ordinary])).toEqual([]);
    expect(renderCategorySection('UNKNOWN', [ordinary], { refs: true }).join('\n')).toContain(ordinary.path);
  });

  it('every kind of finding still lists the document', () => {
    expect(hasFinding(ordinary)).toBe(false);
    for (const finding of [{ lifecycle: 'superseded' }, { lifecycle: 'generated' }, { routed: true }, { autogen: true }, { claimsAuthority: true }, { deadRefs: 1 }]) {
      expect(hasFinding({ ...ordinary, ...finding })).toBe(true);
      expect(renderCategorySection('UNKNOWN', [{ ...ordinary, ...finding }]).join('\n')).toContain(ordinary.path);
    }
  });
});
