import { describe, expect, it } from 'vitest';
import { failedFiles, isComplete, stateName } from '../unit-scope.mjs';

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

  it('uses an earlier run only when all five shards finished', () => {
    const all = [1, 2, 3, 4, 5].map(stateName);
    expect(isComplete(all)).toBe(true);
    expect(isComplete(all.slice(1))).toBe(false);
    expect(isComplete([])).toBe(false);
  });
});
