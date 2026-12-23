import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { isLeftOutPlayer, namesLeftOut } from '../ai-left-out';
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
    ['Mary-Kate', 'Olin', 'Kate shot 82'],
    ['Anna', 'Smith-Jones', 'Jones shot 82'],
    ['Blair', 'Stone', 'Blair’ll need to fix that 82'],
    ['Blair', 'Stone', "Blair'd shot 82"],
    ['Will', 'Stone', 'Will’ll shoot 82'],
    ['Blair', 'Stone', 'Blair™ 82'],
    ['Sean', "O'Brien", 'O´Brien shot 82'],
    ['Sean', 'O′Brien', 'O’Brien shot 82'],
    ['Kaʻimi', 'Stone', "Ka'imi shot 82"],
    ['Jon', 'Weiß', 'Weiss shot 82'],
    ['Jon', 'Mæhle', 'Maehle shot 82'],
    ['J.T.', 'Olin', 'JT shot 82'],
    ['JT', 'Olin', 'J.T. shot 82'],
    ['James', 'Olin', 'James’ 82'],
    ['Sean', 'O Brien', 'O’Brien shot 82'],
    ['J.T', 'Olin', 'J.T. shot 82'],
    ['J.T.', 'Olin', 'J.T.Olin shot 82'],
    ['Blair', 'Stone', 'Blair’n’Sam shot 82'],
    ['Jon', 'Weiß', 'WEIẞ: 82'],
    ['mark', 'olin', 'mark shot 82'],
    ['Lee', 'van Dam', 'van dam shot 82'],
    ['Anna', 'Smith-Lee', 'Lee shot 82'],
    ['Ji-Won', 'Olin', 'Won’s 82 was rough'],
    ['Mary-Jo', 'Olin', 'JO: 82'],
  ])('%s %s: “%s” does', (first, last, text) => {
    expect(said(first, last, text)).toBe(true);
  });

  it.each([
    ['Will', 'Stone', 'It will rain on Sunday'],
    ['Lee', 'van Dam', 'Take the van at six'],
    ['Anna', 'Do', 'What do we need for the trip?'],
    ['Blair', 'Stone', 'The blairing horn'],
    ['Al', 'Stone', 'Also bring rain gear'],
    ['Jae', 'Im', 'I’m driving the van'],
    ['Bao', 'Thi', 'This is the plan'],
    ['Les', 'Olin', 'Less is more'],
    ['Min', 'Olin', 'Warm up for 30 mins'],
    ['Shell', 'Olin', 'She’ll bring the towels'],
    ['Ji-Won', 'Olin', 'We won on Sunday'],
    ['Seung-Min', 'Olin', 'Putting, 30 min'],
    ['Sam', 'Green', 'Greens were fast'],
    ['Sam', 'Page', 'Bring your yardage pages'],
    ['Unnamed', 'player', 'Every player brings water'],
  ])('%s %s: “%s” doesn’t', (first, last, text) => {
    expect(said(first, last, text)).toBe(false);
  });
});

describe('whether a recruit is a player who said no to AI', () => {
  it.each([
    ['Sean O’Brien', 'Sean OBrien'],
    ['Sean OBrien', "Sean O'Brien"],
    ['J.T. Olin', 'JT Olin'],
    ['José Olin', 'Jose Olin'],
  ])('%s is %s', (player, recruit) => {
    expect(isLeftOutPlayer({ roster: [], ai_left_out: [{ id: 'p1', name: player }] } as never, recruit)).toBe(true);
  });

  it('a different name isn’t', () => {
    expect(isLeftOutPlayer({ roster: [], ai_left_out: [{ id: 'p1', name: 'Sean O’Brien' }] } as never, 'Sean Olin')).toBe(false);
  });
});
