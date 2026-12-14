import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { carriesTurnEffort, isWhyQuestion, standingEffort, turnEffortFor, withoutTurnEffort, withTurnEffort } from '../effort';
import { MODEL_PROFILES, profileFor, type ModelMessage } from '../model';

const SONNET = MODEL_PROFILES['claude-sonnet-5-5'];

describe('a why question, told from a look-up by its words alone', () => {
  it.each([
    'Why did scoring drop?',
    'why is Mason losing strokes off the tee',
    'What changed with Owen’s approach play?',
    "what's changed in our scoring since the fall?",
    'How come we three-putt so much?',
    'What is causing the putting slide?',
    'Tell me why we lost',
    'tell me why we lost the tournament',
    'Where is the team losing strokes?',
    'Where are we losing shots compared with last month',
    'Explain the drop in GIR',
    'Is there a reason for the bad scores this week?',
    'Can you tell me why Avery has been so inconsistent?',
  ])('raised: %s', (question) => {
    expect(isWhyQuestion(question)).toBe(true);
  });

  it.each([
    'What is the team scoring average?',
    'Show Cole Bennett’s last 3 rounds with the score and course.',
    'Who has the best strokes gained putting over the last 10 rounds?',
    'How many rounds has the team played since September 1?',
    'Rank the team by strokes gained approach.',
    'What is coming up this week?',
    'Draft a message telling the team why practice moved to 3pm.',
    'Send the team a note explaining why we changed the lineup',
    'Explain what strokes gained means',
    'Schedule a qualifier for Friday',
    // Logistics: a cause word, but nothing about how anyone is playing (review, 11 Dec 2026).
    'Why is practice at 3?',
    "what's changed on the schedule",
    "What's wrong with the lineup page?",
    'what changed in the app',
    'reason for the late bus',
    'what is going on with Jake',
    'what happened at the tournament?',
    "Why isn't Jake in the lineup?",
    'Tell the team why practice moved',
    '',
    '   ',
  ])('not raised: %s', (question) => {
    expect(isWhyQuestion(question)).toBe(false);
  });
});

describe('the effort a turn carries', () => {
  const user = (text: string): ModelMessage => ({ role: 'user', content: text });
  const note = (text: string): ModelMessage => ({ role: 'system', content: text });
  const reply = (text: string): ModelMessage => ({ role: 'assistant', content: [{ type: 'text', text }] });
  const features = SONNET.features;

  it('a why question raises the coach profile to high; a look-up sends nothing; the turn after a raised one goes back to medium', () => {
    expect(turnEffortFor({ why: true, profile: SONNET, features, history: [] })).toBe('high');
    expect(turnEffortFor({ why: false, profile: SONNET, features, history: [] })).toBeNull();
    const raised = [user('Why did scoring drop?'), { ...note('Today is Tuesday.'), output_config: { effort: 'high' } } as ModelMessage, reply('Putting.')];
    expect(standingEffort(raised)).toBe('high');
    expect(turnEffortFor({ why: false, profile: SONNET, features, history: raised })).toBe('medium');
    // A second why question in a row: the conversation already stands at high, so nothing more is sent.
    expect(turnEffortFor({ why: true, profile: SONNET, features, history: raised })).toBeNull();
    // Once reset, a look-up carries nothing again.
    const reset = [...raised, user('And the schedule?'), { role: 'system', content: [], output_config: { effort: 'medium' } } as ModelMessage, reply('Friday.')];
    expect(standingEffort(reset)).toBe('medium');
    expect(turnEffortFor({ why: false, profile: SONNET, features, history: reset })).toBeNull();
  });

  it('after a compaction the level the earlier messages set is unknown, so the turn sends its own explicitly', () => {
    const raised = [user('Why did scoring drop?'), { ...note('Today is Tuesday.'), output_config: { effort: 'high' } } as ModelMessage, reply('Putting.')];
    const compacted = { role: 'assistant', content: [{ type: 'compaction', content: 'Summary of the conversation so far.' }] } as unknown as ModelMessage;
    const history = [...raised, user('And then?'), compacted];
    expect(standingEffort(history)).toBe('unknown');
    // Neither a look-up nor a why question can assume where the conversation stands: both send their level.
    expect(turnEffortFor({ why: false, profile: SONNET, features, history })).toBe('medium');
    expect(turnEffortFor({ why: true, profile: SONNET, features, history })).toBe('high');
    // A compaction with no effort before it changes nothing: the request's own level stands, and a look-up sends nothing.
    expect(standingEffort([user('Hi'), compacted])).toBeNull();
    expect(turnEffortFor({ why: false, profile: SONNET, features, history: [user('Hi'), compacted] })).toBeNull();
    // An effort set after the compaction is known again.
    expect(standingEffort([...history, user('Why?'), { role: 'system', content: [], output_config: { effort: 'high' } } as ModelMessage])).toBe('high');
  });

  it('nothing is sent with the feature off, or for a player (Haiku 5.5 is already at high and never goes above it)', () => {
    expect(turnEffortFor({ why: true, profile: SONNET, features: { ...features, turnEffort: false }, history: [] })).toBeNull();
    const player = profileFor('player');
    expect(player.features.turnEffort).toBe(false);
    expect(turnEffortFor({ why: true, profile: player, features: player.features, history: [] })).toBeNull();
    expect(turnEffortFor({ why: true, profile: player, features: { ...player.features, turnEffort: true }, history: [] })).toBeNull();
  });

  it('rides on the turn’s system note when there is one, else is an effort-only message after the coach’s words', () => {
    expect(withTurnEffort([user('Why?'), note('Today is Tuesday.')], 'high')).toEqual([user('Why?'), { role: 'system', content: 'Today is Tuesday.', output_config: { effort: 'high' } }]);
    expect(withTurnEffort([user('Why?')], 'high')).toEqual([user('Why?'), { role: 'system', content: [], output_config: { effort: 'high' } }]);
    const asked = [user('What is next?'), note('Today is Tuesday.')];
    expect(withTurnEffort(asked, null)).toEqual(asked);
  });

  it('given up, every per-message effort leaves the messages: an effort-only message whole, a note keeps its words', () => {
    const messages = [user('Why?'), { ...note('Today is Tuesday.'), output_config: { effort: 'high' } } as ModelMessage, reply('Putting.'), user('Next?'), { role: 'system', content: [], output_config: { effort: 'medium' } } as ModelMessage];
    expect(carriesTurnEffort(messages)).toBe(true);
    const plain = withoutTurnEffort(messages);
    expect(plain).toEqual([user('Why?'), note('Today is Tuesday.'), reply('Putting.'), user('Next?')]);
    expect(carriesTurnEffort(plain)).toBe(false);
    // Messages without one are the same objects, untouched.
    expect(plain[0]).toBe(messages[0]);
    expect(plain[2]).toBe(messages[2]);
  });
});
