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

  /**
   * #2910: one failure voice. A load-failure title reads "[Thing] didn’t load" ("Couldn’t" stays for writes), there is no
   * "Try again in a moment" (the button retries now), and the rotating reassurances ("are safe", "still saved", "not
   * affected"…) give way to FAILURE_COPY. What is left of them is ratcheted per file and may only fall. The exceptions
   * named here belong to other open work: CoachHelm Ask (#2871) and sign-in and onboarding (#2878).
   */
  it('load-failure titles read “[Thing] didn’t load”', () => {
    expect(hits(/Couldn[’']t load/, src)).toEqual([]);
  });
  it('no “Try again in a moment”', () => {
    const { over, stale } = ratchet(hits(/[Tt]ry again in a moment/, src), {
      'screens/auth/CoachPending.tsx': 1,
      'screens/auth/JoinTeam.tsx': 1,
      'screens/coachhelm/chat/History.tsx': 1,
      'screens/coachhelm/chat/States.tsx': 2,
    });
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
  });
  it('reassurance comes from FAILURE_COPY; the screen-written lines left may only fall', () => {
    const { over, stale } = ratchet(hits(REASSURANCE, src), REASSURANCE_LEFT);
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
  });
});

const REASSURANCE = /are safe\b|still saved|Nothing is lost|not affected|unaffected|Nothing has changed|Everything below is current|are fine\b/;
const REASSURANCE_LEFT: Record<string, number> = {
  'preview/PreviewChatCapabilities.tsx': 1,
  'routes/qualifiers.tsx': 1,
  'screens/calendar/inspector.tsx': 1,
  'screens/classes/ClassesCrh.tsx': 1,
  'screens/coachhelm/chat/History.tsx': 1,
  'screens/coachhelm/chat/States.tsx': 2,
  'screens/coachhelm/chat/cards/NoteChip.tsx': 2,
  'screens/coachhelm/views/DeepDive.tsx': 4,
  'screens/coachhelm/views/HowYouPlay.tsx': 2,
  'screens/coachhelm/views/MondayBrief.tsx': 1,
  'screens/coachhelm/views/Standing.tsx': 5,
  'screens/coachhelm/views/TrackRecord.tsx': 1,
  'screens/home/CoachAsks.tsx': 1,
  'screens/home/CoachLatest.tsx': 1,
  'screens/home/DayCard.tsx': 1,
  'screens/home/HomePhone.tsx': 2,
  'screens/home/LatestRound.tsx': 1,
  'screens/home/Leaderboard.tsx': 1,
  'screens/home/LiveNowCard.tsx': 1,
  'screens/home/PlayerGame.tsx': 1,
  'screens/home/PlayerHomePhone.tsx': 3,
  'screens/home/TeamScoring.tsx': 1,
  'screens/home/Week.tsx': 1,
  'screens/home/todays-plan-model.ts': 1, // RD-002 PR 1: the package's "Your plans are safe."; PR 2 deletes the old cards' lines and lowers the file counts
  'screens/messages/details-v2.tsx': 1,
  'screens/messages/inbox/PhoneInboxV2.tsx': 1,
  'screens/messages/inbox/Rail.tsx': 1,
  'screens/qualifiers/QualifiersList.tsx': 1,
  'screens/roster/Roster.tsx': 1,
  'screens/roster/RosterPhoneCrh.tsx': 1,
  'screens/roster/RosterRequests.tsx': 1,
  'screens/rounds/ReviewLoadFailed.tsx': 1,
  'screens/rounds/RoundReview.tsx': 1,
  'screens/rounds/RoundsLibrary.tsx': 2,
  'screens/rounds/TeamRounds.tsx': 2,
  'screens/rounds/entry/ContinueRound.tsx': 1,
  'screens/rounds/entry/InProgressConflictDialog.tsx': 1,
  'screens/rounds/entry/RoundRuntime.tsx': 5,
  'screens/rounds/entry/SaveAsPracticeSheet.tsx': 1,
  'screens/rounds/entry/failures.ts': 1,
  'screens/rounds/entry/ports.ts': 1,
  'screens/rounds/parts.tsx': 1,
  'screens/rounds/recover/RoundRecover.tsx': 3,
  'screens/tournaments/Compare.tsx': 1,
  'screens/tournaments/EventDesk.tsx': 1,
  'screens/tournaments/History.tsx': 2,
  'screens/tournaments/HoleGrid.tsx': 1,
  'screens/tournaments/LineupBuilder.tsx': 1,
  'screens/tournaments/LinkInbox.tsx': 1,
  'screens/tournaments/LiveRound.tsx': 1,
  'screens/tournaments/PlayerEvent.tsx': 4,
  'screens/tournaments/Review.tsx': 2,
  'screens/tournaments/TournamentsHome.tsx': 1,
  'screens/tournaments/parts.tsx': 1,
  'shell/DiscardRoundModal.tsx': 1,
};
