import { describe, expect, it } from 'vitest';
import { SHARDS, failedFiles, isComplete, stateName } from '../unit-scope.mjs';

describe('what a follow-up push re-tests', () => {
  it('keeps the failed files, once each, repo-relative', () => {
    const report = {
      testResults: [
        { name: '/repo/src/b.test.ts', status: 'failed' },
        { name: '/repo/src/a.test.ts', status: 'passed' },
        { name: '/repo/src/b.test.ts', status: 'failed' },
      ],
    };
    expect(failedFiles(report, '/repo')).toEqual(['src/b.test.ts']);
  });

  it('uses an earlier run only when every shard finished', () => {
    const all = Array.from({ length: SHARDS }, (_, i) => stateName(i + 1));
    expect(isComplete(all)).toBe(true);
    expect(isComplete(all.slice(1))).toBe(false);
    expect(isComplete([])).toBe(false);
  });
});
