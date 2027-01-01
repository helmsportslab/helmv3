import { cleanup, render } from '@testing-library/react';
import '../../../../__tests__/dialog-polyfill';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));

import type { ChAskData } from '../../../../data/coachhelm-chat-shape';
import { PREVIEW_ASK_DATA, PREVIEW_ASK_PLAYER_SUGGESTIONS } from '../../../../preview/fixtures-ask';
import { AskHomeA } from '../HomeA';

afterEach(cleanup);

const PLAYER: ChAskData = { ...PREVIEW_ASK_DATA, role: 'player', firstName: 'Jonah', suggestions: PREVIEW_ASK_PLAYER_SUGGESTIONS, allowance: 'plenty' };
const rows = (focus: NonNullable<ChAskData['focus']>, phone = false) => {
  const { container } = render(<AskHomeA data={{ ...PLAYER, focus }} heroComposer={phone ? undefined : <div />} onAsk={() => undefined} />);
  return [...container.querySelectorAll('.ch-akb-focus li button')];
};

/**
 * A player's "Your focus" says which way an area is going only when it knows. The direction was a dot until 1 Jan 2027 (Nick's request for
 * more detail); it is now a word under the line, so colour never has to say it.
 */
describe('Your focus: a direction only where there is a trend', () => {
  it('a line with no trend claims no direction, and leaves no empty slot', () => {
    for (const phone of [false, true]) {
      const [row] = rows([{ text: 'Approach from 125 to 150', ask: 'How is my approach doing?' }], phone);
      expect(row!.textContent).toBe('Approach from 125 to 150');
      expect(row!.querySelector('small')).toBeNull();
      cleanup();
    }
  });

  it('mixed lines: each says its own', () => {
    const r = rows([
      { text: 'Irons', ask: 'How are my irons?', trend: 'up' },
      { text: 'Driving', ask: 'How is my driving?', trend: 'warn' },
      { text: 'Wedges', ask: null },
    ]);
    expect(r.map((x) => x.querySelector('small')?.textContent ?? null)).toEqual(['Getting better', 'Slipping', null]);
  });
});
