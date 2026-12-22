import { describe, expect, it } from 'vitest';
import { readBehind, sentenceMarks } from '../marks';
import type { ToolEnvelope } from '../../provenance';

const read = (summary: string, values: Array<[player: string | null, value: number, unit?: string]>, model_text?: string): ToolEnvelope =>
  ({
    summary,
    measurements: values.map(([player, value, unit = 'strokes']) => ({
      metric_id: 'm', metric_label: 'Putts per round', unit, value, entity: player ? { kind: 'player', id: player, label: player } : { kind: 'team', id: 't', label: 'The team' },
      window_start: null, window_end: null, sample_size: 10, sample_unit: 'rounds', source: 'rounds', method: 'mean',
    })),
    series: [], coverage: 'complete', coverage_note: null, as_of: '2026-12-21T12:00:00.000Z',
    ...(model_text ? { model_text } : {}),
  }) as unknown as ToolEnvelope;

const reads = (...list: ToolEnvelope[]) => new Map(list.map((e, i) => [`e${i + 1}`, e]));
const NAMES = ['Avery Lane', 'Avery', 'Lane', 'Blake Reed', 'Blake', 'Reed', 'Will Hart', 'Will', 'Hart'];

describe('the read behind a sentence', () => {
  const both = reads(read('Avery', [['Avery Lane', 31.4]]), read('Blake', [['Blake Reed', 29.8]]));

  it('is the one that holds its figure', () => {
    expect(readBehind('Avery takes 31.4 putts a round.', both, NAMES)).toBe('e1');
    expect(readBehind('Blake is at 29.8.', both, NAMES)).toBe('e2');
  });

  it('is nobody’s when the sentence states no figure: a verdict, advice, a small count, a date', () => {
    for (const s of ['Putting is the gap.', 'Do three sets of ladder putts.', 'Work on it by 12 January.', 'She has played 8 rounds.']) expect(readBehind(s, both, NAMES)).toBeNull();
  });

  it('is nobody’s when no single read holds every figure, or none holds one', () => {
    expect(readBehind('Avery takes 31.4 and Blake 29.8.', both, NAMES)).toBeNull();
    expect(readBehind('Aim for 28.5.', both, NAMES)).toBeNull();
  });

  it('prefers the read about the player the sentence names, then the newest', () => {
    const same = reads(read('Avery', [['Avery Lane', 31.4]]), read('Blake', [['Blake Reed', 31.4]]), read('Blake again', [['Blake Reed', 31.4]]));
    expect(readBehind('Avery takes 31.4 putts a round.', same, NAMES)).toBe('e1');
    expect(readBehind('Blake takes 31.4 putts a round.', same, NAMES)).toBe('e3');
    expect(readBehind('That is 31.4 putts a round.', same, NAMES)).toBe('e3');
  });

  it('a read that names none of the players in the sentence only happens to hold the number', () => {
    expect(readBehind('Will takes 31.4 putts a round.', both, NAMES)).toBeNull();
    // The word is not the name: names are matched as written.
    expect(readBehind('That will take 31.4 putts a round.', both, NAMES)).toBe('e1');
  });

  it('a player named only in the read’s own lines counts as named by it', () => {
    const lines = reads(read('Putting', [], 'Avery Lane: 31.4 putts | team 32.0'));
    expect(readBehind('Avery takes 31.4 putts a round.', lines, NAMES)).toBe('e1');
  });
});

describe('a distance band is where a read looked, not a number it found', () => {
  const banded = (id: string, label: string, value: number, unit: string, said: string, row: object) =>
    ({ ...read('By distance', [], said), measurements: [{ ...read('', [[null, value, unit]]).measurements[0]!, metric_id: id, metric_label: label }], detail: { rows: [row] } }) as unknown as ToolEnvelope;
  const both = reads(
    banded('three_putt_rate_by_first_putt_10_to_20_feet', 'Three-putt rate by first putt, 10 to 20 feet', 6, 'percent', '10 to 20 feet: 6.0%, 19 of 318 holes', { band: '10–20 ft' }),
    banded('proximity_175_yards', 'Average left from 175 yards and beyond', 86, 'feet', '175 yards and beyond: 86 feet, the Tour 45 feet', { from_yards: 125, to_yards: 150 }),
  );

  it('so a drill that asks for the same number is nobody’s', () => {
    for (const s of ['Follow with a ladder at 3, 4 and 5 feet, 20 in a row before anyone leaves.', 'Hit 150 balls this week.']) expect(readBehind(s, both), s).toBeNull();
  });

  it('while what the read found in a band, and a distance it measured, are still its own', () => {
    expect(readBehind('From 10 to 20 feet it is 6.0%, 19 of 318 holes.', both)).toBe('e1');
    expect(readBehind('From 175 yards and beyond he leaves it 86 feet away, against 45 feet for the Tour.', both)).toBe('e2');
  });
});

describe('markers in a stream', () => {
  /** Marks every sentence that has a digit, and records what each sentence was. */
  const run = (text: string, size: number) => {
    const seen: string[] = [];
    const marks = sentenceMarks((sentence) => {
      seen.push(sentence);
      return /\d/.test(sentence) ? 'e1' : null;
    });
    let out = '';
    for (let i = 0; i < text.length; i += size) out += marks.push(text.slice(i, i + size));
    return { out: out + marks.end(), seen };
  };

  const answer = 'Putting is the gap. Avery takes 31.4 a round. **From 6 feet it is 48%.** Work on that.\n\n- Ladder drill, 5.5 minutes\n- Lag putts\n\nCheck again after 3 rounds';

  it.each([1, 2, 3, 7, 1000])('come out the same however the words are cut (%i characters at a time), and take nothing away', (size) => {
    const { out } = run(answer, size);
    expect(out).toBe('Putting is the gap. Avery takes 31.4 a round. [e1] **From 6 feet it is 48%.** [e1] Work on that.\n\n- Ladder drill, 5.5 minutes [e1]\n- Lag putts\n\nCheck again after 3 rounds [e1]');
    expect(out.replaceAll(' [e1]', '')).toBe(answer);
  });

  it('a decimal point does not end a sentence', () => {
    expect(run('He is at 71.4 now. Good.', 4).seen).toEqual(['He is at 71.4 now.', 'Good.']);
  });

  it('every piece goes out as it arrives', () => {
    const marks = sentenceMarks(() => 'e1');
    expect(marks.push('He is at 71')).toBe('He is at 71');
    expect(marks.push('.4 now.')).toBe('.4 now.');
    expect(marks.push(' Good')).toBe(' [e1] Good');
  });
});
