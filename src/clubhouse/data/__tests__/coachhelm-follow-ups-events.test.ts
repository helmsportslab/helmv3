import { describe, expect, it } from 'vitest';
import { followUpsFor } from '../coachhelm-chat-thread';

const env = (detail: unknown) => [{ coverage: 'complete', measurements: [], series: [], detail }] as never;

describe('next steps from a read with events', () => {
  it('offers a reminder when an event in the list is waiting on replies', () => {
    expect(followUpsFor(env({ events: [{ rsvp_pending_count: 2 }] }))).toEqual(['Send an RSVP reminder']);
  });

  // Production, 22 Dec 2026: `events.some is not a function` hid the whole conversation.
  it.each([['a count', 3], ['an object', { total: 3 }], ['text', 'none'], ['a list with a gap', [null]], ['nothing', null]])(
    'offers nothing, and does not throw, when events is %s',
    (_name, events) => {
      expect(followUpsFor(env({ events }))).toEqual([]);
    },
  );
});
