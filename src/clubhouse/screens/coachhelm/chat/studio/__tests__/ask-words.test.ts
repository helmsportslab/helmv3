import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { askAboutWords, statInWords } from '../ask-words';
import { legQuestion } from '../drawings';

/** Every quoted name in a source file that speaks of strokes gained. */
const sgNames = (file: string) => [...readFileSync(file, 'utf8').matchAll(/['"`]((?:SG|Strokes [Gg]ained)\b[^'"`$]*)['"`]/g)].map((m) => m[1]!);
/** Every label in `RANK_LABEL`. */
const rankLabels = () => {
  const src = readFileSync('src/lib/coachhelm/v3/chat/readers.ts', 'utf8');
  const at = src.indexOf('const RANK_LABEL');
  const block = src.slice(at, src.indexOf('};', at));
  return [...block.matchAll(/:\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);
};

describe('what a tapped stat writes (RD-007 fix 2)', () => {
  it('opens with "Ask about" and drops a closing full stop, not a question mark', () => {
    expect(askAboutWords('hole 7, 2 over.')).toBe('Ask about hole 7, 2 over');
    expect(askAboutWords('the approach shots. Which shots were they?')).toBe('Ask about the approach shots. Which shots were they?');
  });

  it.each([
    ['SG around green', 'strokes gained around the green'],
    ['SG: Around Green', 'strokes gained around the green'],
    ['SG approach', 'strokes gained approach'],
    ['SG total', 'strokes gained total'],
    ['SG: Tee', 'strokes gained off the tee'],
    ['Strokes gained: putting', 'strokes gained putting'],
    ['Strokes gained', 'strokes gained'],
    ['Team average: SG total', 'team average: strokes gained total'],
    ['Putts per round', 'putts per round'],
    ['Scoring avg', 'scoring average'],
    ['GIR', 'greens in regulation'],
    ['GIR %', 'greens in regulation %'],
  ])('%s reads "%s"', (label, words) => {
    expect(statInWords(label)).toBe(words);
  });

  it('a leg named by itself is a strokes gained leg', () => {
    const asks = (label: string) => legQuestion({ key: label, label, display: '−0.4' });
    expect(asks('Around green')).toBe('Ask about strokes gained around the green, −0.4');
    expect(asks('Approach')).toBe('Ask about strokes gained approach, −0.4');
    expect(asks('SG putting')).toBe('Ask about strokes gained putting, −0.4');
  });

  it('no name in the app’s registry or rankings says "sg", doubles "strokes gained" or drops "the"', () => {
    const names = [...sgNames('src/lib/golf/metrics/display-registry.ts'), ...rankLabels()];
    expect(names.length).toBeGreaterThan(10);
    for (const name of names) {
      const said = statInWords(name);
      expect(said, name).not.toMatch(/\bsg\b/i);
      expect(said, name).not.toMatch(/strokes gained strokes gained/i);
      expect(said, name).not.toMatch(/around green/i);
    }
  });
});
