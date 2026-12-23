import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
import { rsvpAnswerNotice } from '../rsvp';

const sam = { first_name: 'Sam', last_name: 'Reed' };

/** SET-C66: a player's answer reads as a sentence, one phrase per answer, never the stored word dropped into one. */
describe('what the coach reads when a player answers', () => {
  it.each([
    ['accepted', 'Sam is coming', 'Sam Reed is coming to Saturday practice'],
    ['declined', 'Sam can’t come', 'Sam Reed can’t come to Saturday practice'],
    ['tentative', 'Sam might come', 'Sam Reed might come to Saturday practice'],
    ['pending', 'Sam changed their answer', 'Sam Reed changed their answer for Saturday practice'],
  ])('%s', (status, title, message) => {
    const said = rsvpAnswerNotice(sam, status, 'Saturday practice');
    expect(said).toEqual({ title, message });
    expect(`${said.title} ${said.message}`).not.toMatch(/tentative/i);
  });

  it('a player with no name on file is "A player"', () => {
    expect(rsvpAnswerNotice(null, 'accepted', 'Lift')).toEqual({ title: 'A player is coming', message: 'A player is coming to Lift' });
  });
});
