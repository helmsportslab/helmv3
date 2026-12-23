import { describe, expect, it } from 'vitest';
import type { ChPlayerProfile } from '../../../data/stats-player';
import { filterFor } from '../../../data/stats-filter';
import { PREVIEW_PLAYER } from '../../../preview/fixtures-stats';
import { sgLegRows } from '../leg-rows';
import { alsoChanged, changeSentence, halvesSentence, strongestAndLeak } from '../shs-figures';

const legsAt = (eff: number, sgLegs: ChPlayerProfile['win']['sgLegs']): ChPlayerProfile => ({
  ...PREVIEW_PLAYER,
  win: { ...PREVIEW_PLAYER.win, rounds: eff, sgRounds: eff, effRounds: eff, effSgRounds: eff, sgLegs },
});
const said = (p: ChPlayerProfile) => strongestAndLeak(sgLegRows(p, false).filter((r) => !r.total));

/** The leak is the leg that costs the most, even when that leg has too few rounds for a bar of its own (Stats root causes, stats-01). */
describe('strongestAndLeak ranks all four legs over the same rounds', () => {
  it('four rounds, putting losing most: putting is the leak, and it is marked early', () => {
    const out = said(legsAt(4, { tee: 0.4, approach: -3.5, around: -0.6, putting: -10.5 }))!;
    expect(out.leak).toEqual({ label: 'Putting', value: -10.5 });
    expect(out.strongest).toBe('Off the tee');
    expect(out.early).toBe(true);
  });
  it('a short game leg can be the strongest too, and the row keeps no bar', () => {
    const p = legsAt(4, { tee: -0.4, approach: -3.5, around: 1.2, putting: -1 });
    expect(said(p)!.strongest).toBe('Around green');
    expect(sgLegRows(p, false).find((r) => r.key === 'around')!.value).toBeNull();
  });
  it('from five rounds every leg has its own bar, so nothing extra is said', () => {
    expect(said(legsAt(6, { tee: 0.4, approach: -3.5, around: -0.6, putting: -10.5 }))!.early).toBeUndefined();
  });
  it('under three rounds no leg is named', () => {
    expect(said(legsAt(2, { tee: 0.4, approach: -3.5, around: -0.6, putting: -10.5 }))).toBeNull();
  });
});

/** Scores oldest first, as the card reads them, with no window before this one. */
const played = (scores: number[]): ChPlayerProfile => ({
  ...PREVIEW_PLAYER,
  viewer: 'player',
  filter: filterFor('season'),
  // The profile keeps its rounds newest first.
  rounds: scores.map((score, i) => ({ ...PREVIEW_PLAYER.rounds[0]!, id: `r${i}`, holes: 18, score, date: `2026-10-${String(i + 1).padStart(2, '0')}` })).reverse() as ChPlayerProfile['rounds'],
});

/** The words come from the same test as the color: a change inside its usual swing is steady (stats-07, stats-08). */
describe('halvesSentence', () => {
  it('equal halves are steady, never higher', () => {
    expect(halvesSentence(played([72, 72, 72, 72, 72, 72, 72, 72]))).toBe('Your scoring is steady: 72.0 in the newest 4, 72.0 in the first 4.');
  });
  it('a small rise inside the usual swing is steady, with both numbers', () => {
    expect(halvesSentence(played([71, 73, 70, 72, 72, 73, 71, 72]))).toBe('Your scoring is steady: 72.0 in the newest 4, 71.5 in the first 4.');
  });
  it('a rise past the usual swing reads worse, and a fall reads better', () => {
    expect(halvesSentence(played([70, 70, 71, 71, 84, 84, 85, 85]))).toBe('Your scoring is worse: 84.5 in the newest 4, 70.5 in the first 4.');
    expect(halvesSentence(played([84, 84, 85, 85, 70, 70, 71, 71]))).toBe('Your scoring is better: 70.5 in the newest 4, 84.5 in the first 4.');
  });
  it('a coach reads the player’s name', () => {
    expect(halvesSentence({ ...played([72, 72, 72, 72]), viewer: 'coach', firstName: 'Jonah' })).toBe('Jonah’s scoring is steady: 72.0 in the newest 2, 72.0 in the first 2.');
  });
  it('says nothing under four rounds', () => {
    expect(halvesSentence(played([72, 72, 72]))).toBeNull();
  });
});

describe('a named change says better or worse, not only up or down', () => {
  const line = (subject: string, figure: string, tone: 'is-gain' | 'is-loss') => ({ subject, figure, tone, words: `${subject}, ${tone === 'is-gain' ? 'better' : 'worse'} than previous 10` });
  it('a scoring average that rose is worse', () => {
    expect(changeSentence([line('Scoring avg', '+2.4', 'is-loss')])).toBe('Scoring average is worse, up 2.4, against previous 10.');
  });
  it('fewer putts are better, and what else moved says so too', () => {
    const lines = [line('Putts per round', '−0.8', 'is-gain'), line('Fairways hit', '−12 pts', 'is-loss')];
    expect(changeSentence(lines)).toBe('Putts per round are better, down 0.8, against previous 10.');
    expect(alsoChanged(lines)).toBe('Also: fairways hit are worse, down 12 pts.');
  });
});
