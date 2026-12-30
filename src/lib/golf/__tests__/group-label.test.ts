import { describe, expect, it } from 'vitest';
import { groupLabel } from '../group-label';

describe('a practice group’s name (PRAC-C52)', () => {
  it('says Group once', () => {
    expect(groupLabel('A')).toBe('Group A');
    expect(groupLabel('Group A')).toBe('Group A');
    expect(groupLabel(' group 2 ')).toBe('group 2');
  });
});
