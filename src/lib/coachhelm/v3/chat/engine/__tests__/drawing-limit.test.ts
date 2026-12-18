import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { drawingStopped, MAX_REFUSED_DRAWINGS } from '../loop';

const out = (tool: string, outcome: 'ok' | 'refused' | 'unavailable' | 'error') => ({ tool, outcome }) as never;

describe('a turn stops drawing after two refused drawings', () => {
  it('lets the first two attempts through, even when the first was refused', () => {
    expect(MAX_REFUSED_DRAWINGS).toBe(2);
    expect(drawingStopped(undefined, 'show_visual')).toBeNull();
    expect(drawingStopped([out('show_visual', 'unavailable')], 'show_visual')).toBeNull();
  });

  it('stops the third after two that were not drawn, and tells the model to answer in words', () => {
    const text = drawingStopped([out('show_visual', 'unavailable'), out('get_player_stats', 'ok'), out('show_visual', 'refused')], 'show_visual');
    expect(text).toMatch(/do not call show_visual again/i);
    expect(text).toMatch(/answer in words/i);
  });

  it('counts only drawings: reads that failed do not stop a chart, and a drawn chart is not a failure', () => {
    expect(drawingStopped([out('get_shots', 'unavailable'), out('get_shots', 'error'), out('get_shots', 'refused')], 'show_visual')).toBeNull();
    expect(drawingStopped([out('show_visual', 'ok'), out('show_visual', 'ok'), out('show_visual', 'ok')], 'show_visual')).toBeNull();
  });

  it('never limits any other tool', () => {
    const many = Array.from({ length: 5 }, () => out('show_visual', 'refused'));
    expect(drawingStopped(many, 'get_player_stats')).toBeNull();
    expect(drawingStopped(many, 'summarise_data')).toBeNull();
  });
});
