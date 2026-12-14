import { describe, expect, it } from 'vitest';
import { fixed1, selectDigestLines, signed1, toParText } from '../select';
import { DIGEST_MAX_LINES } from '../types';
import { player, qualifierEvent, tournament } from './fixtures';

describe('selectDigestLines', () => {
  it('writes a tournament digest from the computed figures, most useful first', () => {
    const lines = selectDigestLines(tournament());
    expect(lines.map((l) => l.kind)).toEqual(['above', 'below', 'sg', 'round', 'hole', 'team']);
    expect(lines.length).toBeLessThanOrEqual(DIGEST_MAX_LINES);
    const above = lines[0]!;
    expect(above.text).toBe('Ava: 71.5 a round here against a season average of 73.8 (2.3 better).');
    expect(above.figures).toEqual(['71.5', '73.8', '2.3']);
    expect(above.playerId).toBe('p-ava');
    // The question names the player in full (Ask finds them by it) and the event.
    expect(above.question).toContain('Ava Lee');
    expect(above.question).toContain('Spring Invitational');
    expect(lines[1]!.text).toBe('Ben: 77.0 a round here against a season average of 74.2 (2.8 worse).');
    expect(lines[2]!.text).toBe('Biggest strokes-gained swing: Cal, +1.9 a round against their season, most of it approach (+1.2).');
    expect(lines[3]!.text).toBe('Round of the event: Ava’s 68 (−4) in round 2.'.replace('’', "'"));
    expect(lines[4]!.text).toBe('Hole 14 cost the team most: +6 over the event.');
  });

  it('puts the qualifier outcome to act on first', () => {
    const lines = selectDigestLines(qualifierEvent());
    expect(lines[0]!.kind).toBe('qualifier');
    expect(lines[0]!.text).toBe("Squad not confirmed: Ava, Cal and Ben hold the 3 places on score; 2 coach's picks are open.");
    expect(lines[0]!.question).toBe('Who should I pick for the open spots after the Fall qualifier?');
    expect(lines[1]!.text).toBe('Dee missed a place on score by 2 strokes.');
    expect(lines[1]!.question).toContain('Dee Ray');
    expect(lines.length).toBe(DIGEST_MAX_LINES);
    expect(lines.find((l) => l.kind === 'round')!.text).toContain('Round of the qualifier');
  });

  it('says nothing about the squad once it is confirmed', () => {
    const lines = selectDigestLines(qualifierEvent({ qualifier: { confirmed: true, topScore: 3, picks: 2, inside: [], bubble: null } }));
    expect(lines.some((l) => l.kind === 'qualifier' || l.kind === 'bubble')).toBe(false);
  });

  it('leaves out a gap under a stroke, a thin season, and a small strokes-gained swing', () => {
    const lines = selectDigestLines(
      tournament({
        players: [
          player('p-1', 'Ann One', { scoring: 73.5 }, { scoring: 74.0 }),
          player('p-2', 'Bo Two', { scoring: 70.0 }, { scoring: 75.0, rounds: 2 }),
          player('p-3', 'Cy Three', { scoring: 74, sg: 0.3, sgRounds: 3 }, { scoring: 74, sg: 0.0, sgRounds: 9 }),
        ],
        bestRound: null,
        swingHole: null,
        team: { event: null, season: null, players: 0 },
      }),
    );
    expect(lines).toEqual([]);
  });

  it('never carries a figure that is not in the input (no outside benchmark exists to compare with)', () => {
    for (const l of selectDigestLines(qualifierEvent())) {
      expect(l.text).not.toMatch(/division|D1|D-?I\b|high school|conference|national/i);
      for (const f of l.figures) expect(l.text.replace(/−/g, '-')).toContain(f.replace(/−/g, '-'));
    }
  });
});

describe('figure formats', () => {
  it('prints Clubhouse figures', () => {
    expect(fixed1(-0.04)).toBe('0.0');
    expect(fixed1(72.25)).toBe('72.3');
    expect(signed1(1.94)).toBe('+1.9');
    expect(signed1(-0.6)).toBe('−0.6');
    expect(signed1(0.01)).toBe('0.0');
    expect(toParText(0)).toBe('E');
    expect(toParText(-4)).toBe('−4');
    expect(toParText(3)).toBe('+3');
  });
});
