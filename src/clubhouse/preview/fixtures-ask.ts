import type { ChAskConversation, ChAskData, ChAskFinding } from '../data/coachhelm-chat-shape';
import { buildAskSuggestions, buildPlayerSuggestions } from '../data/coachhelm-chat-shape';
import { ASK_PLAYERS } from './fixtures-ask-thread';

/**
 * Ask CoachHelm, frame data for the preview (`/clubhouse-preview/coachhelm-ask`) and the tests. The team, the chats and the
 * findings are the approved chat mockups' (Finley University; "Putting inside 6 feet"; the three findings), so the looks can
 * be compared to the boards. The conversation pieces are in fixtures-ask-thread.ts.
 */

/** The server's clock for the fixtures: Sept 30, 2026, 2:00 PM in New York. */
export const ASK_NOW = '2026-09-30T18:00:00.000Z';
export const ASK_ZONE = 'America/New_York';

export const ASK_CONVERSATIONS: ChAskConversation[] = [
  { id: 'c-putting', title: 'Putting inside 6 feet', updatedAt: '2026-09-30T17:30:00.000Z' },
  { id: 'c-brief', title: 'Weekly brief, Sept 29', updatedAt: '2026-09-30T12:10:00.000Z' },
  { id: 'c-qual', title: 'Qualifier lineup for Oct 6', updatedAt: '2026-09-28T20:00:00.000Z' },
  { id: 'c-approach', title: 'Jonah and Theo on approach shots', updatedAt: '2026-09-27T15:00:00.000Z' },
  { id: 'c-practice', title: 'Practice plan after Hilltop', updatedAt: '2026-09-25T15:00:00.000Z' },
  { id: 'c-goals', title: 'Fall goals by player', updatedAt: '2026-09-15T15:00:00.000Z' },
  { id: 'c-gir', title: 'Why Eli’s greens in regulation dropped', updatedAt: '2026-09-10T15:00:00.000Z' },
  { id: 'c-travel', title: 'Travel week focus areas', updatedAt: '2026-09-04T15:00:00.000Z' },
];

export const ASK_FINDINGS: ChAskFinding[] = [
  {
    id: 'putting',
    category: 'Putting',
    headline: 'Downhill putts from 4 to 6 feet dropped to 58%',
    evidence: 'Uphill from the same range is 81%.',
    tone: 'attention',
    ask: 'Why are we missing so many short putts lately?',
    link: null,
  },
  {
    id: 'player',
    category: 'Player',
    headline: 'Theo Marchetti has 3 rounds under 72 in a row',
    evidence: 'Approach play is the main lift.',
    tone: 'positive',
    ask: 'What is behind Theo Marchetti’s last three rounds?',
    link: null,
  },
  {
    id: 'rsvp-q',
    category: 'Schedule',
    headline: 'Qualifier on Oct 6, 2 players haven’t replied',
    evidence: 'Priya Natarajan and Ava Lindqvist.',
    tone: 'attention',
    ask: 'Send an RSVP reminder for the Oct 6 qualifier',
    link: { label: 'Open calendar', href: '/golf/dashboard/calendar' },
  },
];

export const PREVIEW_ASK_DATA: ChAskData = {
  teamName: 'Finley University',
  timezone: ASK_ZONE,
  nowIso: ASK_NOW,
  players: ASK_PLAYERS,
  suggestions: buildAskSuggestions({
    openers: ['Brief me on Finley University', 'Where is the team losing the most strokes?'],
    recentCovered: 6,
    rosterCount: ASK_PLAYERS.length,
  }),
  pulse: { findings: ASK_FINDINGS, coverage: '6 of 8 players have a round in the last 30 days. Answers cover those 6.', asOfLabel: '2:00 PM' },
  noRounds: false,
  setup: { rosterCount: ASK_PLAYERS.length, scheduledThisWeek: true },
  conversations: { list: ASK_CONVERSATIONS, error: false },
  thread: null,
  notFound: false,
  threadFailed: false,
};

/**
 * CoachHelm Ask digests (`?state=digest`, `?state=digestqualifier`): what the cron writes after an event, in the template's words
 * (src/lib/coachhelm/v3/ask-digest/select.ts), so the preview shows the fallback a coach sees when the model is off.
 */
export const PREVIEW_ASK_DIGEST: NonNullable<ChAskData['digest']> = {
  id: 'dg-1',
  eventKind: 'tournament',
  eventName: 'Bayou City Invitational',
  finishedLabel: 'Sun, Oct 5',
  lines: [
    { id: 'above', text: 'Theo: 71.3 a round here against a season average of 73.6 (2.3 better).', question: 'What went right for Theo Marchetti at the Bayou City Invitational compared with their season?' },
    { id: 'below', text: 'Priya: 77.0 a round here against a season average of 74.2 (2.8 worse).', question: 'What went wrong for Priya Natarajan at the Bayou City Invitational compared with their season?' },
    { id: 'sg', text: 'Biggest strokes-gained swing: Ava, +1.9 a round against their season, most of it approach (+1.2).', question: "Break down Ava Lindqvist's strokes gained at the Bayou City Invitational against their season." },
    { id: 'round', text: "Round of the event: Theo's 68 (\u22124) in round 2.", question: "Walk me through Theo Marchetti's round 2 at the Bayou City Invitational." },
    { id: 'hole', text: 'Hole 14 cost the team most: +6 over the event.', question: 'What happened on hole 14 at the Bayou City Invitational?' },
  ],
};

export const PREVIEW_ASK_DIGEST_QUALIFIER: NonNullable<ChAskData['digest']> = {
  id: 'dg-2',
  eventKind: 'qualifier',
  eventName: 'Fall qualifier',
  finishedLabel: 'Thu, Oct 2',
  lines: [
    { id: 'qualifier', text: "Squad not confirmed: Theo, Ava and Jonah hold the 3 places on score; 2 coach's picks are open.", question: 'Who should I pick for the open spots after the Fall qualifier?' },
    { id: 'bubble', text: 'Priya missed a place on score by 2 strokes.', question: 'Where did Priya Natarajan lose the strokes that cost a place in the Fall qualifier?' },
  ],
};

/**
 * The home on the pulse's own sentences (`?state=homepulse`): each line is built the way program-pulse.ts writes it, with this preview's
 * players, so long headlines, names and the questions worked out from them are the real shapes.
 */
export const ASK_PULSE_FINDINGS: ChAskFinding[] = [
  {
    id: 'rsvp-ev1',
    category: 'Schedule',
    headline: '2 players haven’t replied to Fall Qualifier 2',
    evidence: 'Tue, Oct 6 at 1:00 PM · 6 of 8 replied',
    tone: 'attention',
    ask: 'Send an RSVP reminder for Fall Qualifier 2',
    link: { label: 'Open calendar', href: '/golf/dashboard/calendar' },
  },
  {
    id: 'movement-decline',
    category: 'Scoring',
    headline: '3 players are scoring worse over their last three rounds',
    evidence: 'Priya Natarajan +2.7 strokes · Ava Lindqvist +1.7 strokes · Eli Osei +1.3 strokes',
    tone: 'attention',
    ask: 'Which players have lost the most ground over their last three rounds, and where?',
    link: null,
  },
  {
    id: 'prep-gap',
    category: 'Schedule',
    headline: 'No practice scheduled before Hilltop Intercollegiate',
    evidence: 'Fri, Oct 9 at 8:00 AM, with nothing on the calendar in between.',
    tone: 'attention',
    ask: 'Create a practice before Hilltop Intercollegiate',
    link: null,
  },
];

/** A player's starters, built as the real player loader builds them (coachhelm-chat.ts): their own rounds, then the week; no team openers. */
export const PREVIEW_ASK_PLAYER_SUGGESTIONS = buildPlayerSuggestions(3, 3);

/** Players, and not one recorded round between them (mockups NoRounds, PhoneNoRounds). */
export const PREVIEW_ASK_NOROUNDS: ChAskData = {
  ...PREVIEW_ASK_DATA,
  suggestions: buildAskSuggestions({ openers: [], recentCovered: 0, rosterCount: ASK_PLAYERS.length }),
  pulse: { findings: [], coverage: 'No player has a recorded round yet.', asOfLabel: '2:00 PM' },
  noRounds: true,
  setup: { rosterCount: ASK_PLAYERS.length, scheduledThisWeek: false },
  conversations: { list: [], error: false },
};

/** The raw errors the stream route's failures reach the hook as (the hook's `error`), for `?state=error&q=`. */
export const ASK_RAW_ERRORS: Record<string, unknown> = {
  rate: { statusCode: 429, responseBody: JSON.stringify({ error: 'Too many requests. Please slow down.' }) },
  budget: { statusCode: 429, responseBody: JSON.stringify({ error: 'You have reached today’s analysis limit for your program. It resets tomorrow.', reason: 'gated' }) },
  gone: { statusCode: 404, responseBody: JSON.stringify({ error: 'Conversation not found' }) },
  // An operator fault as the stream now reports it (turn-error.ts, C3): the one plain sentence, and nothing for the coach to press.
  fault: Object.assign(new Error("CoachHelm can't answer right now. We've been told and are on it. Nothing was changed."), { action: 'none', kind: 'model' }),
  dropped: new TypeError('Failed to fetch'),
};
