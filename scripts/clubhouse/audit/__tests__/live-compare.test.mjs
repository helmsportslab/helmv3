// `npm run clubhouse:live` puts the live screen next to this checkout's. These pin what makes the pair worth trusting:
// uncommitted work is in the picture, a flag or package that differs is named, and a difference is found and counted.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { flagDifferences, options, packageDifferences, screenDifferences, treeOfCheckout } from '../live-compare.mjs';

describe('options', () => {
  it('opens a coach on a phone in light unless told otherwise', () => {
    expect(options(['/golf/dashboard'])).toMatchObject({ role: 'coach', size: 'phone', dark: false, keep: false, paths: ['/golf/dashboard'] });
    expect(options(['/golf/dashboard/coachhelm?view=ask', '--role', 'player', '--size', 'desk', '--dark'])).toMatchObject({ role: 'player', size: 'desk', dark: true });
  });

  it('refuses a screen, role, size or flag it does not know', () => {
    expect(() => options([])).toThrow(/paths that start with \/golf\/dashboard/);
    expect(() => options(['https://helmsportslabs.com/golf/dashboard'])).toThrow(/paths that start with/);
    expect(() => options(['/golf/dashboards'])).toThrow(/paths that start with/);
    expect(() => options(['/golf/dashboard', '--role', 'admin'])).toThrow(/coach or player/);
    expect(() => options(['/golf/dashboard', '--size', 'tablet'])).toThrow(/phone or desk/);
    expect(() => options(['/golf/dashboard', '--drak'])).toThrow();
  });
});

describe('flagDifferences', () => {
  const flag = (feature_id, production, more = {}) => ({ feature_id, status: 'active', default: false, environment: { production, preview: true, development: true }, ...more });

  it('compares what production answers, not what development answers', () => {
    expect(flagDifferences([flag('ledger', true)], [flag('ledger', true)])).toEqual([]);
    expect(flagDifferences([flag('ledger', false)], [flag('ledger', true)])).toEqual(['ledger: off live, on here']);
  });

  it('says when one side no longer has the flag, and reads an archived one as off', () => {
    expect(flagDifferences([flag('ledger', true)], [])).toEqual(['ledger: on live, not there here']);
    expect(flagDifferences([flag('ledger', true)], [flag('ledger', true, { status: 'archived' })])).toEqual(['ledger: on live, off here']);
  });
});

describe('packageDifferences', () => {
  it('names each package whose installed version differs', () => {
    const lock = (sdk, more = {}) => ({ packages: { '': { version: '1.0.0' }, 'node_modules/@anthropic-ai/sdk': { version: sdk }, 'node_modules/next': { version: '16.5.1' }, ...more } });
    expect(packageDifferences(lock('1.24.0'), lock('1.24.0'))).toEqual([]);
    expect(packageDifferences(lock('1.20.0'), lock('1.24.0', { 'node_modules/zod': { version: '4.0.0' } }))).toEqual([
      '@anthropic-ai/sdk: 1.20.0 live, 1.24.0 here',
      'zod: none live, 4.0.0 here',
    ]);
  });
});

describe('screenDifferences', () => {
  const green = [['color', 'green'], ['border-radius', '999px']];
  const boxy = [['color', 'green'], ['border-radius', '16px']];

  it('is empty for the same screen, however its styles are numbered', () => {
    const a = { rows: [['', 'ch-root', 0], ['/0', 'ch-seg ch-well', 1]], styles: [[['color', 'black']], green] };
    const b = { rows: [['', 'ch-root', 1], ['/0', 'ch-seg ch-well', 0]], styles: [green, [['color', 'black']]] };
    expect(screenDifferences(a, b).size).toBe(0);
  });

  it('says which style changed on what, and how many times', () => {
    const rows = [['/0', 'ch-seg ch-well', 0], ['/1', 'ch-seg ch-well', 0]];
    expect([...screenDifferences({ rows, styles: [green] }, { rows, styles: [boxy] })]).toEqual([['ch-seg.ch-well: border-radius 999px live, 16px here', 2]]);
  });

  it('counts what only one side draws', () => {
    const a = { rows: [['/0', 'ch-old', 0]], styles: [green] };
    const b = { rows: [['/0', 'ch-new', 0], ['/1', '', 0]], styles: [green] };
    expect([...screenDifferences(a, b)]).toEqual([['ch-old: only live', 1], ['ch-new: only here', 1], ['(no class): only here', 1]]);
  });
});

describe('treeOfCheckout', () => {
  let root;
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'live-compare-test-'));
    git('init', '-q');
    writeFileSync(join(root, '.gitignore'), '.env.local\n');
    writeFileSync(join(root, 'a.css'), 'a{}');
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'one');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('is the commit\u2019s own tree when nothing changed', () => {
    expect(treeOfCheckout(root)).toBe(git('rev-parse', 'HEAD^{tree}'));
  });

  it('has edits and new files, leaves ignored files out, and does not touch what is staged', () => {
    writeFileSync(join(root, 'a.css'), 'a{color:red}');
    writeFileSync(join(root, 'b.css'), 'b{}');
    writeFileSync(join(root, '.env.local'), 'SECRET=x');
    const before = git('status', '--porcelain');
    const tree = treeOfCheckout(root);
    expect(git('ls-tree', '--name-only', tree).split('\n')).toEqual(['.gitignore', 'a.css', 'b.css']);
    expect(git('show', `${tree}:a.css`)).toBe('a{color:red}');
    expect(git('status', '--porcelain')).toBe(before);
  });
});
