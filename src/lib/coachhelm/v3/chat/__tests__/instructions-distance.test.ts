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

describe('the prompt asks for the definition applied, and for one competing explanation before practice', () => {
  it('states the definition in a clause or asks one question, and never swaps a related measure for a missing one', () => {
    expect(text).toMatch(/definition you applied in one clause/);
    expect(text).toMatch(/Ask one short question instead when two readings differ/);
    expect(text).toMatch(/Never answer with a related measure in its place/);
  });

  it('checks one competing explanation, says it only when it holds up, and keeps the measurement, the reason and the test apart', () => {
    expect(text).toMatch(/check one competing explanation the reads can test/);
    expect(text).toMatch(/If it holds up, it belongs in the verdict; if it does not, leave it out or give it one clause/);
    expect(text).toMatch(/Keep the measurement, the possible reason and the suggested test apart/);
  });
});
