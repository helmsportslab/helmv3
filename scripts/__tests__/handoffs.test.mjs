// scripts/handoffs.mjs lists the task folders in ~/helm-audit-runs and which are unfinished.
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { firstLine, readTasks, renderIndex, saysDone, stateOf } from '../handoffs.mjs';

describe('stateOf', () => {
  it('a handoff with no report is open', () => {
    expect(stateOf({ handoff: '# Job\nNext: tests' })).toBe('open');
  });
  it('a report closes an older handoff, and a handoff changed after the report opens the task again', () => {
    expect(stateOf({ handoff: '# Job', handoffAt: 1, hasReport: true, reportAt: 2 })).toBe('finished');
    expect(stateOf({ handoff: '# Job', handoffAt: 3, hasReport: true, reportAt: 2 })).toBe('open');
  });
  it('a handoff that says it is done is finished; files with no summary are evidence', () => {
    expect(stateOf({ handoff: '# Job\nState: done' })).toBe('finished');
    expect(stateOf({ handoff: null })).toBe('evidence');
  });
});

describe('saysDone', () => {
  it('reads the state line in the ways people write it', () => {
    for (const line of ['State: done', '**Status:** merged in #1', '- state: Finished']) expect(saysDone(line), line).toBe(true);
  });
  it('is not fooled by a step that is done inside unfinished work', () => {
    expect(saysDone('| L1 | done | checked |\nState: waiting for #3122')).toBe(false);
  });
});

it('firstLine drops the marks and keeps one table cell', () => {
  expect(firstLine('<!-- x -->\n\n# The **big** `job` | part 2\nmore')).toBe('The big job / part 2');
  expect(firstLine('a'.repeat(200))).toHaveLength(110);
});

describe('readTasks and renderIndex', () => {
  let root;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'handoffs-'));
    const put = (path, text) => {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    put('2026-12-20-crm/REPORT.md', '# CRM review');
    put('2026-12-21-ask/HANDOFF.md', '# Finish Ask');
    put('2026-12-21-ask/shots/a.png', '');
    put('2026-12-21-ask/shots/deep/b.webp', '');
    put('2026-12-21-ask/node_modules/x/c.png', '');
    put('2026-12-19-old-shots/a.log', '');
    put('_logs/x.log', '');
    put('notes.md', '# not a task');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('lists task folders only, newest first, with their pictures counted', () => {
    expect(readTasks(root).map((t) => [t.folder, t.state, t.what, t.pictures])).toEqual([
      ['2026-12-21-ask', 'open', 'Finish Ask', 2],
      ['2026-12-20-crm', 'finished', 'CRM review', 0],
      ['2026-12-19-old-shots', 'evidence', 'old shots', 0],
    ]);
  });

  it('writes the open tasks first, then all of them', () => {
    const text = renderIndex(readTasks(root));
    expect(text).toContain('## Open (1)');
    expect(text.indexOf('Finish Ask')).toBeLessThan(text.indexOf('## All 3 folders'));
    expect(text).toContain('| 2026-12-20 | [crm](2026-12-20-crm/) | CRM review | finished |  |');
  });

  it('a report written after the handoff closes the task', () => {
    writeFileSync(join(root, '2026-12-21-ask/REPORT.md'), '# Ask, finished');
    utimesSync(join(root, '2026-12-21-ask/HANDOFF.md'), 1, 1);
    expect(readTasks(root)[0].state).toBe('finished');
  });
});
