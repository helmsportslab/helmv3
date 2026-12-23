import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { namesLeftOut } from '../ai-left-out';
import type { CoachChatContext } from '../context';

/** One player who said no to AI, on the roster by the name given. Every name here is made up. */
const said = (first: string, last: string, text: string) => {
  const name = `${first} ${last}`;
  return namesLeftOut({ roster: [{ id: 'p1', name, first_name: first, last_name: last }], ai_left_out: [{ id: 'p1', name }] } as unknown as CoachChatContext, text);
};

describe('whether writing names a player who said no to AI', () => {
  it.each([
    ['Sean', "O'Brien", 'O’Brien shot 82'],
    ['Sean', 'O’Brien', "O'Brien shot 82"],
    ['Sean', "O'Brien", 'OBrien shot 82'],
    ['José', 'Vega', 'Jose shot 82'],
    ['José', 'Vega', 'Jose\u0301 shot 82'],
    ['Jose', 'Vega', 'José shot 82'],
    ['Blair', 'Stone', 'Blairs 82 was rough'],
    ['Blair', 'Stone', 'Blair’s 82 was rough'],
    ['Blair', 'Stone', 'first line\nBLAIR: 82'],
    ['Will', 'Stone', 'Will shot 82'],
    ['Will', 'Stone', 'WILL SHOT 82'],
    ['Lee', 'van Dam', 'Van Dam shot 82'],
    ['Anna', 'Do', 'Do shot 82'],
    ['Mary-Kate', 'Olin', 'Mary-Kate shot 82'],
  ])('%s %s: “%s” does', (first, last, text) => {
    expect(said(first, last, text)).toBe(true);
  });

  it.each([
    ['Will', 'Stone', 'It will rain on Sunday'],
    ['Lee', 'van Dam', 'Take the van at six'],
    ['Anna', 'Do', 'What do we need for the trip?'],
    ['Blair', 'Stone', 'The blairing horn'],
    ['Al', 'Stone', 'Also bring rain gear'],
  ])('%s %s: “%s” doesn’t', (first, last, text) => {
    expect(said(first, last, text)).toBe(false);
  });
});
