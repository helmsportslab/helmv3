import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { rulesBlock } from '../instructions';

const text = rulesBlock('ask');

describe('the prompt routes efficiency and proximity questions to the Stats table', () => {
  it('names get_distance_report for efficiency, scoring from distance and proximity, and rules out strokes gained and a calendar window', () => {
    expect(text).toMatch(/get_distance_report/);
    expect(text).toMatch(/not strokes gained/);
    expect(text).toMatch(/not a calendar lookback/);
    expect(text).toMatch(/do not also call show_visual/);
  });
});
