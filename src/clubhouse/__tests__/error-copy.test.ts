import { describe, expect, it } from 'vitest';
import { FAILURE_COPY } from '../ui/Notices';
import { hits, ratchet, walk } from './_scan';

/**
 * B10.3: a failure says what didn't happen and what to do ("Your rounds didn't load. Posted rounds are safe. Try again."),
 * not that it was reported (the coach can't act on that) or a guess at the cause. Every folder, the shell and the shared
 * ui/ included: the page, section and route failures live there.
 */
describe('error copy (B10)', () => {
  const src = walk(undefined, /\.tsx?$/);
  it('nothing says the error was reported', () => {
    expect(hits(/error has been reported|reported automatically/i, src)).toEqual([]);
  });
  it('nothing guesses at the cause', () => {
    expect(hits(/display problem|usually clears/i, src)).toEqual([]);
  });
  it('nothing tells the person to check their connection on a guess; offline has its own line (row 62)', () => {
    // Only where the code classified a network failure (reset password: AuthRetryableFetchError, status 0, a fetch
    // message). A catch-all is a guess. A ratchet: these may only go.
    const { over, stale } = ratchet(hits(/check your (internet )?(connection|signal)/i, src), {
      'screens/auth/reset-state.ts': 1,
    });
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
    expect(hits(/connection dropped/i, src)).toEqual([]);
  });
  it('a hint beside Try again says Try again, not Retry (CONS-6)', () => {
    expect(hits(/['"`]Retry to\b|\. Retry to\b/, src)).toEqual([]);
  });
  it('the templates end on what to do, and never report or guess', () => {
    const all = [FAILURE_COPY.load(['your rounds', 'this week’s schedule']), FAILURE_COPY.shown, FAILURE_COPY.page, FAILURE_COPY.save, FAILURE_COPY.kept, FAILURE_COPY.offline];
    expect(all[0]).toBe('Your rounds and this week’s schedule didn’t load. Nothing you saved is lost. Try again.');
    expect(FAILURE_COPY.save).toBe('Couldn’t save. Your changes are kept. Try again.');
    for (const line of all) {
      expect(line).toMatch(/try again\.$/i);
      expect(line).not.toMatch(/reported|usually/i);
    }
  });
  it('errors don’t say please, something went wrong, or unexpected error (#2878, Article XVIII)', () => {
    // The first screens (sign up, sign in, join, the staff invite) took FAILURE_COPY's voice: ui/auth-copy.ts. A ratchet:
    // the allowances are not error copy. "Please acknowledge" is an announcement's ask; onboard/logic.ts matches the
    // server's own wait ("Please wait 57 seconds") to keep its number; the Ask fixtures replay the chat route's raw 429
    // body, which describeChatError rewrites before anyone reads it. ask-script.ts replays CoachHelm chat's own error line
    // (src/lib/coachhelm/v3/chat/error-message.ts CHAT_ERROR_GENERIC), whose rewording is left to the CoachHelm Ask work.
    const { over, stale } = ratchet(hits(/\bPlease\b|something went wrong|unexpected error|threw us off/i, src), {
      'screens/messages/announcements.tsx': 1,
      'screens/onboard/logic.ts': 1,
      'preview/fixtures-ask.ts': 1,
      'preview/fixtures-ask-thread.ts': 1,
      'preview/ask-script.ts': 1,
    });
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
  });
});
