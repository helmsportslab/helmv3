import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { parseProse } from '../../../../data/coachhelm-chat-thread';
import { AskProse, afterSecondSentence, afterSentence, splitLead, toneOfBold } from '../Prose';
import { revealMode, setRevealMode } from '../reveal';

/**
 * #16 (owner's preview, 11 Nov): the model writes its answer as one paragraph, and the leaf sets its first paragraph at the
 * lead's size (coachhelm-ask-v2.css), so every answer was drawn at headline size. The lead is now the first two sentences.
 */
const ANSWER =
  'Owen Carter holes more putts than Cole Bennett beyond 3 feet. The biggest gap is from 3 to 5 feet, at +0.99 a round. From 5 to 10 feet it is 35% vs. 29%. Both are under the Tour from 5 feet out.';

describe('afterSecondSentence', () => {
  it('cuts after the second sentence', () => {
    const at = afterSecondSentence(ANSWER)!;
    expect(ANSWER.slice(0, at).trimEnd()).toBe('Owen Carter holes more putts than Cole Bennett beyond 3 feet. The biggest gap is from 3 to 5 feet, at +0.99 a round.');
  });

  it('a decimal point is never an end', () => {
    expect(afterSecondSentence('He is at +0.99 a round. The team is at −3.03 over 55 rounds. That is close.')).toBe('He is at +0.99 a round. The team is at −3.03 over 55 rounds. '.length);
  });

  it('"vs." is never an end', () => {
    const text = 'It is Cole vs. Jackson off the tee. Cole leads by 0.4. Jackson hits more fairways.';
    expect(text.slice(0, afterSecondSentence(text)!).trimEnd()).toBe('It is Cole vs. Jackson off the tee. Cole leads by 0.4.');
  });

  it('two sentences or fewer: no cut, the whole paragraph is the lead', () => {
    expect(afterSecondSentence('One sentence.')).toBeNull();
    expect(afterSecondSentence('One sentence. Two sentences.')).toBeNull();
  });

  it('streaming: no cut until the third sentence has begun', () => {
    expect(afterSecondSentence('First one. Second one.')).toBeNull();
    expect(afterSecondSentence('First one. Second one. ')).toBeNull();
    expect(afterSecondSentence('First one. Second one. T')).toBe('First one. Second one. '.length);
    expect(afterSecondSentence('First one. Second at 3.')).toBeNull();
  });
});

describe('splitLead', () => {
  it('the first paragraph becomes the lead and the body; later blocks are kept', () => {
    const blocks = splitLead(parseProse(`${ANSWER}\n\n- a list item`));
    expect(blocks[0]).toEqual({ kind: 'paragraph', text: 'Owen Carter holes more putts than Cole Bennett beyond 3 feet. The biggest gap is from 3 to 5 feet, at +0.99 a round.' });
    expect(blocks[1]).toEqual({ kind: 'paragraph', text: 'From 5 to 10 feet it is 35% vs. 29%. Both are under the Tour from 5 feet out.' });
    expect(blocks.slice(2)).toEqual(parseProse('- a list item'));
  });

  it('as the words arrive, the lead never changes once it is cut: no drawn word changes size', () => {
    let cut: string | null = null;
    for (let n = 1; n <= ANSWER.length; n += 1) {
      const blocks = splitLead(parseProse(ANSWER.slice(0, n)));
      if (blocks.length > 1) {
        cut ??= blocks[0]!.kind === 'paragraph' ? blocks[0]!.text : null;
        expect(blocks[0]).toEqual({ kind: 'paragraph', text: cut });
      } else if (cut !== null) {
        throw new Error(`the cut was undone at ${n} characters`);
      }
    }
    expect(cut).not.toBeNull();
  });

  it('a list first is left alone', () => {
    const blocks = parseProse('- one\n- two');
    expect(splitLead(blocks)).toBe(blocks);
  });
});

describe('AskProse', () => {
  it('the opening text draws two paragraphs; any other text draws one', () => {
    const lead = render(<AskProse text={ANSWER} lead playersByName={{}} />);
    expect(lead.container.querySelectorAll('.ch-th-p')).toHaveLength(2);
    const body = render(<AskProse text={ANSWER} playersByName={{}} />);
    expect(body.container.querySelectorAll('.ch-th-p')).toHaveLength(1);
  });
});

/** MOTION-AND-VISUAL 3.5: smooth streaming keeps its per-word fade (the frame clock releases each word); burst mode has no fade. */
describe('AskProse · streaming words', () => {
  const was = revealMode();
  afterEach(() => setRevealMode(was));
  it('smooth: each streaming word is its own box that fades in once', () => {
    setRevealMode('smooth');
    const { container } = render(<AskProse text="Two words" playersByName={{}} streaming />);
    expect([...container.querySelectorAll('.w')].map((w) => w.textContent)).toEqual(['Two', 'words']);
  });
  it('burst: a flush paints as plain text, with no per-burst fade', () => {
    setRevealMode('burst');
    const { container } = render(<AskProse text="Two words" playersByName={{}} streaming />);
    expect(container.querySelector('.w')).toBeNull();
    expect(container.textContent).toContain('Two words');
  });
  it('a finished answer draws still in either mode', () => {
    setRevealMode('smooth');
    const { container } = render(<AskProse text="Two words" playersByName={{}} />);
    expect(container.querySelector('.w')).toBeNull();
  });
});

describe('Ask option A: the one-sentence lead and the bold phrase’s tone', () => {
  it('splitLead takes one sentence when asked', () => {
    const blocks = splitLead([{ kind: 'paragraph', text: 'First one. Second one. Third one.' }], 1);
    expect(blocks.map((b) => (b.kind === 'paragraph' ? b.text : ''))).toEqual(['First one.', 'Second one. Third one.']);
  });

  it('afterSentence counts to the sentence asked for', () => {
    expect(afterSentence('He is at +0.99 a round. The team is close.', 1)).toBe('He is at +0.99 a round. '.length);
    expect(afterSentence('One sentence.', 1)).toBeNull();
  });

  it('a bold phrase takes the tone its own words, or the rest of its clause, say', () => {
    expect(toneOfBold('0.31 strokes a round', ' putting over the last 10 rounds.', 'Eli gains ')).toBe('gain');
    expect(toneOfBold('approach', ' is still costing him close to a stroke a round.')).toBe('loss');
    expect(toneOfBold('\u22120.9 a round')).toBe('loss');
    expect(toneOfBold('lost 2 shots')).toBe('loss');
    // Only the clause: a loss word after the next comma belongs to another clause.
    expect(toneOfBold('+0.4', ', though he lost a shot on approach')).toBe('gain');
    // Its own words come before the ones around it.
    expect(toneOfBold('gains 0.4 putting', '', 'The approach play is costing him but he ')).toBe('gain');
  });

  it('and none when they do not: a colour is never a guess', () => {
    expect(toneOfBold('downhill putts from 4 to 6 feet', '. The team makes 58% of those')).toBeUndefined();
    // Bad news with no loss word came out green, and a scoring average that falls came out as a loss.
    expect(toneOfBold(' three-putts the most: 11.1% of holes over the last 10 rounds', ' (16 of 144 holes).', 'Jackson Hale')).toBeUndefined();
    expect(toneOfBold('dropped from 75.1 to 72.4', ' over the last 10 rounds.', 'His scoring average ')).toBeUndefined();
    expect(toneOfBold('\u22122 to par')).toBeUndefined();
    expect(toneOfBold('6 rounds', ' this season.')).toBeUndefined();
    expect(toneOfBold('better on the greens but worse off the tee')).toBeUndefined();
    // What follows a phrase that ends its own sentence, or a name with its colon, says nothing about it.
    expect(toneOfBold('The putting is steady.', ' Nothing was lost.')).toBeUndefined();
    expect(toneOfBold('Ethan Park:', ' loses 0.4 a round')).toBeUndefined();
  });
});
