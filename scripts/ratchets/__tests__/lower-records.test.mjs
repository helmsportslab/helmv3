// scripts/ratchets/lower-records.mjs lowers the ratchet records a change has beaten (2026-12-14: a cleanup tripped eight
// "lower it" tests, each edited by hand). It only ever lowers, and lists what it cannot place instead of guessing.
import { describe, expect, it } from 'vitest';
import { applyAsks, parseAsks } from '../lower-records.mjs';

const DIFF = `AssertionError: expected [ Array(2) ] to deeply equal []
+ [
+   "styles/command.css: now 1, lower it from 2",
+   "styles/shell.css: now 16, lower it from 18",
+   "shell/Bell.tsx: now 0, delete it from the allowlist",
+ ]`;

describe('parseAsks', () => {
  it('reads every lower and delete from a failure diff', () => {
    expect(parseAsks(DIFF)).toEqual({
      lower: [
        { file: 'styles/command.css', now: 1, from: 2 },
        { file: 'styles/shell.css', now: 16, from: 18 },
      ],
      del: ['shell/Bell.tsx'],
    });
  });

  it('never reads a raise as a lowering', () => {
    expect(parseAsks('"x.css: now 5, lower it from 3"').lower).toEqual([]);
  });
});

describe('applyAsks', () => {
  const SRC = `const A = {
  'styles/shell.css': 9,
  'styles/command.css': 2,
};
const B = {
  'styles/shell.css': 18,
  'shell/Bell.tsx': 1,
};
`;

  it('lowers the one line with that file and that record, and deletes the one allowlist line', () => {
    const r = applyAsks(SRC, parseAsks(DIFF));
    expect(r.source).toContain("'styles/command.css': 1,");
    expect(r.source).toContain("'styles/shell.css': 16,");
    expect(r.source).toContain("'styles/shell.css': 9,");
    expect(r.source).not.toContain('shell/Bell.tsx');
    expect(r.unplaced).toEqual([]);
  });

  it('lists a record it cannot place exactly instead of guessing', () => {
    const twice = `const A = { 'a.css': 4 };\nconst B = {\n  'a.css': 4,\n};\nconst C = {\n  'a.css': 4,\n};\n`;
    const r = applyAsks(twice, { lower: [{ file: 'a.css', now: 3, from: 4 }], del: [] });
    expect(r.source).toBe(twice);
    expect(r.unplaced).toHaveLength(1);
  });
});

describe('failuresByFile', () => {
  it('groups each failure text under its test file, from the default reporter', async () => {
    const { failuresByFile } = await import('../lower-records.mjs');
    const text = ` FAIL  |unit| src/a/__tests__/x.test.ts > ratchet > only falls
AssertionError: expected [ Array(1) ] to deeply equal []
+   "styles/shell.css: now 17, lower it from 19",
 FAIL  src/b/y.test.tsx > other
AssertionError: nope
`;
    const m = failuresByFile(text);
    expect([...m.keys()]).toEqual(['src/a/__tests__/x.test.ts', 'src/b/y.test.tsx']);
    expect(m.get('src/a/__tests__/x.test.ts')[0].text).toContain('lower it from 19');
    expect(m.get('src/b/y.test.tsx')[0].title).toBe('other');
  });
});

// Codex on #3000: the record updaters run lowering only, and a failing one fails the command.
describe('runRecordUpdaters', () => {
  const sink = () => ({ text: '', write(s) { this.text += s; } });
  it('asks the Markdown ratchet to lower, never to update', async () => {
    const { RECORD_UPDATERS } = await import('../lower-records.mjs');
    const flags = RECORD_UPDATERS.flatMap(([, args]) => args);
    expect(flags).toContain('--lower');
    expect(flags).not.toContain('--update');
  });
  it('counts a failing updater and shows its output', async () => {
    const { runRecordUpdaters } = await import('../lower-records.mjs');
    const out = sink();
    const err = sink();
    const spawn = (_cmd, args) => (args.includes('markdown:ratchet') ? { status: 1, stdout: '', stderr: 'MD013 rose' } : { status: 0, stdout: 'lowered', stderr: '' });
    expect(runRecordUpdaters(spawn, out, err)).toBe(1);
    expect(err.text).toMatch(/FAILED/);
    expect(err.text).toMatch(/MD013 rose/);
    expect(out.text).toMatch(/lowered/);
  });
});
