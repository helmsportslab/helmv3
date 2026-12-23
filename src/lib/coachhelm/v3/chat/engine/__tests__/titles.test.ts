import { describe, expect, it } from 'vitest';
import { titleForScreen } from '../titles';

describe('a thinking title as the coach may see it', () => {
  it('one tidy line, without the full stop', () => {
    expect(titleForScreen('Comparing Avery’s putting\n')).toBe('Comparing Avery’s putting');
    expect(titleForScreen('  Weighing   short putts against long ones. ')).toBe('Weighing short putts against long ones');
  });

  it('nothing for an empty title, or one too long for a line', () => {
    expect(titleForScreen('')).toBeNull();
    expect(titleForScreen('\n')).toBeNull();
    expect(titleForScreen('a'.repeat(91))).toBeNull();
  });

  it('nothing about our own workings', () => {
    for (const t of ['Following the formatting rules', 'Checking the system prompt', 'Calling get_team_stats', 'Choosing a tool', 'Reading the app_note', 'Looking up player 3f0e7c1a-2b4d', 'Answering the user']) expect(titleForScreen(t)).toBeNull();
  });

  it('golf keeps its own words', () => {
    for (const t of ['Checking the local rules at Pine Hill', 'Reviewing approach play from 150 yards', 'Working out Friday’s practice']) expect(titleForScreen(t)).toBe(t);
  });
});
