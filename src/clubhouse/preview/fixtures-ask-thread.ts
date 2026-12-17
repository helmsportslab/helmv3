import type { UIMessage } from 'ai';
import type { ActionProposal, ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import type { Measurement, MeasurementSeries, ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import { describeChatError } from '../data/coachhelm-chat-error';
import type { EvidenceFocus } from '../data/coachhelm-chat-thread';

/**
 * Ask CoachHelm: conversations for the preview (`/clubhouse-preview/coachhelm-ask?state=...`) and the tests. The people, the
 * numbers and the wording are the approved chat mockups' (Jonah Okafor, Eli Brandt, Sofia Alvarez; 38 rounds across 8
 * players; downhill putts from 4 to 6 feet), so the looks can be compared to the boards. Every message is a real AI SDK
 * message whose parts are the ones the stream route writes.
 */

export const ASK_PLAYERS = [
  { id: 'p-jonah', name: 'Jonah Okafor' },
  { id: 'p-eli', name: 'Eli Brandt' },
  { id: 'p-sofia', name: 'Sofia Alvarez' },
  { id: 'p-theo', name: 'Theo Marchetti' },
  { id: 'p-priya', name: 'Priya Natarajan' },
  { id: 'p-ava', name: 'Ava Lindqvist' },
];

const WINDOW = { window_start: '2026-09-01', window_end: '2026-09-29', as_of: '2026-09-29T14:00:00.000Z' };
const who = (id: string, label: string, kind: 'player' | 'team' = 'player') => ({ kind, id, label });

function measurement(over: Partial<Measurement> & Pick<Measurement, 'metric_id' | 'metric_label' | 'entity'>): Measurement {
  return {
    unit: 'percent',
    value: null,
    ...WINDOW,
    sample_size: 0,
    sample_unit: 'attempts',
    coverage: 'complete',
    coverage_note: null,
    source: 'shots',
    method: 'putt make rate',
    denominator: null,
    benchmark: null,
    direction: 'higher_better',
    ...over,
  };
}

function series(over: Partial<MeasurementSeries> & Pick<MeasurementSeries, 'metric_id' | 'metric_label' | 'entity' | 'points'>): MeasurementSeries {
  return { unit: 'percent', ...WINDOW, coverage: 'complete', coverage_note: null, source: 'shots', method: 'putt make rate', benchmark: null, direction: 'higher_better', ...over };
}

const envelope = (over: Partial<ToolEnvelope> & Pick<ToolEnvelope, 'summary'>): ToolEnvelope => ({ measurements: [], series: [], coverage: 'complete', coverage_note: null, as_of: WINDOW.as_of, ...over });

/** Make rate from 4 to 6 feet by slope: a bucket series, drawn as bars with the sample beside each. */
export const ASK_EV_SLOPE = envelope({
  summary: 'Make rate from 4 to 6 feet, by slope',
  series: [
    series({
      metric_id: 'putt_make_rate_4_6ft_by_slope',
      metric_label: 'Make rate from 4 to 6 feet, by slope',
      entity: who('team-1', 'Finley University', 'team'),
      points: [
        { at: '2026-09-29', value: 76, bucket: 'Uphill', sample_size: 51 },
        { at: '2026-09-29', value: 81, bucket: 'Level', sample_size: 44 },
        { at: '2026-09-29', value: 58, bucket: 'Downhill', sample_size: 31 },
      ],
    }),
  ],
});

/** Three players on one metric: a ranked list. */
export const ASK_EV_RANKING = envelope({
  summary: 'Missed downhill putts from 4 to 6 feet',
  measurements: [
    measurement({ metric_id: 'downhill_putts_missed_4_6ft', metric_label: 'Missed downhill putts from 4 to 6 feet', entity: who('p-jonah', 'Jonah Okafor'), unit: 'count', value: 6, denominator: 9, sample_size: 9, direction: 'lower_better' }),
    measurement({ metric_id: 'downhill_putts_missed_4_6ft', metric_label: 'Missed downhill putts from 4 to 6 feet', entity: who('p-eli', 'Eli Brandt'), unit: 'count', value: 4, denominator: 8, sample_size: 8, direction: 'lower_better' }),
    measurement({ metric_id: 'downhill_putts_missed_4_6ft', metric_label: 'Missed downhill putts from 4 to 6 feet', entity: who('p-sofia', 'Sofia Alvarez'), unit: 'count', value: 2, denominator: 7, sample_size: 7, direction: 'lower_better' }),
  ],
});

/** Jonah's downhill numbers, the team's beside them, and his rounds: what the evidence panel draws. */
export const ASK_EV_JONAH = envelope({
  summary: 'Jonah Okafor, downhill putts from 4 to 6 feet',
  measurements: [
    measurement({ metric_id: 'putt_make_rate_downhill', metric_label: 'Downhill, 4 to 6 feet', entity: who('p-jonah', 'Jonah Okafor'), value: 33, denominator: 9, sample_size: 9 }),
    measurement({ metric_id: 'putt_make_rate_downhill', metric_label: 'Downhill, 4 to 6 feet', entity: who('team-1', 'Finley University', 'team'), value: 58, denominator: 31, sample_size: 31 }),
    measurement({ metric_id: 'putt_make_rate_level', metric_label: 'Level, 4 to 6 feet', entity: who('p-jonah', 'Jonah Okafor'), value: 78, denominator: 9, sample_size: 9 }),
  ],
  series: [
    series({
      metric_id: 'putt_make_rate_downhill',
      metric_label: 'Make rate by round',
      entity: who('p-jonah', 'Jonah Okafor'),
      points: [
        { at: '2026-09-05', value: 50, bucket: null, sample_size: 2 },
        { at: '2026-09-12', value: 0, bucket: null, sample_size: 1 },
        { at: '2026-09-19', value: 50, bucket: null, sample_size: 2 },
        { at: '2026-09-26', value: 50, bucket: null, sample_size: 2 },
        { at: '2026-09-27', value: 0, bucket: null, sample_size: 2 },
      ],
    }),
  ],
});

/** A read that came back partial: the note says what is missing. */
export const ASK_EV_PARTIAL = envelope({
  summary: 'Putts per round',
  coverage: 'partial',
  coverage_note: '6 of 8 players have a round in the last 30 days. The other 2 are left out.',
  measurements: [measurement({ metric_id: 'putts_per_round', metric_label: 'Putts per round', entity: who('team-1', 'Finley University', 'team'), unit: 'score', value: 31.4, sample_size: 24, sample_unit: 'rounds', direction: 'lower_better', coverage: 'partial' })],
});

/** A verified answer (`get_verified_answer`): the Team Stats page's own figure, with the mark the leaf head draws. */
export const ASK_EV_VERIFIED: ToolEnvelope = {
  ...envelope({
    summary: 'Strokes gained putting, the team',
    measurements: [measurement({ metric_id: 'sg_putting', metric_label: 'Strokes gained putting', entity: who('team-1', 'Finley University', 'team'), unit: 'strokes', value: 0.31, sample_size: 40, sample_unit: 'rounds', direction: 'higher_better' })],
    // The design's three bands: each against the team's average before Monday (a tick on its bar).
    series: [
      series({
        metric_id: 'putt_make_rate_by_distance',
        metric_label: 'Make rate by distance',
        entity: who('team-1', 'Finley University', 'team'),
        reference_label: 'Team average before Monday',
        points: [
          { at: '2026-12-12', value: 97, bucket: '0-3 ft', sample_size: 212, reference: 96 },
          { at: '2026-12-12', value: 71, bucket: '3-6 ft', sample_size: 188, reference: 78 },
          { at: '2026-12-12', value: 44, bucket: '6-10 ft', sample_size: 140, reference: 43 },
        ],
      }),
    ],
  }),
  window_label: 'last 10 rounds',
  verified: { id: 'team_putting', question: 'How is the team putting?', basis: 'Team Stats page', window: 'last 10 rounds' },
};

/** A read that failed: never "no data". */
export const ASK_EV_FAILED = envelope({ summary: 'Could not read rounds.', coverage: 'unavailable', coverage_note: 'The rounds query failed.' });

export const ASK_EV_EMPTY = envelope({ summary: 'No open signals for Theo Marchetti.', coverage: 'empty', coverage_note: 'No open signals for Theo Marchetti right now.' });

/** The open-signals tool for one player (`get_player_insights`): the reads an answer names, each opening the player's Deep dive. */
const readsFor = (playerId: string, name: string) =>
  envelope({
    summary: `3 open signals for ${name}.`,
    detail: {
      player: { player_id: playerId, name },
      insights: [
        { insight_id: 'in-slope', type: 'weakness', category: 'putting', title: 'Downhill putts, 4 to 6 feet', content: 'Makes 41% downhill against 74% uphill.', metric_label: 'Downhill make rate', value_display: '41%', created_at: '2026-09-28T12:00:00Z' },
        { insight_id: 'in-pen', type: 'weakness', category: 'course_management', title: 'Penalties off the tee', content: 'About one penalty a round.', metric_label: 'Penalties per round', value_display: '1.1', created_at: '2026-09-27T12:00:00Z' },
        { insight_id: 'in-app', type: 'strength', category: 'approach', title: 'Approach from 125 to 175 yards', content: 'Finishes inside the Tour’s proximity.', metric_label: 'Proximity, 125–175 yd', value_display: '27 ft', created_at: '2026-09-26T12:00:00Z' },
      ],
    },
  });
export const ASK_EV_READS = readsFor('p-jonah', 'Jonah Okafor');
/** The same reads for a player who is not on this coach's team (an id the roster does not hold): drawn, never linked. */
export const ASK_EV_READS_OTHER = readsFor('p-not-on-team', 'Cole Avery');

const user = (id: string, text: string): UIMessage => ({ id, role: 'user', parts: [{ type: 'text', text }] }) as unknown as UIMessage;
const assistant = (id: string, parts: unknown[]): UIMessage => ({ id, role: 'assistant', parts }) as unknown as UIMessage;
const step = (n: number, label: string, tool = 'get_team_overview') => ({ type: 'data-progress', id: `progress-${n}`, data: { label, tool } });
const ev = (id: string, e: ToolEnvelope, tool = 'get_player_metrics') => ({ type: 'data-evidence', id: `evidence-${id}`, data: { tool, envelope: e } });
const text = (t: string) => ({ type: 'text', text: t });

export const ASK_PROPOSAL: ActionProposal & { tool: string } = {
  tool: 'create_focus_area',
  action: 'Create focus area',
  summary: 'Give Jonah Okafor a focus area on downhill putts.',
  facts: [
    { label: 'Player', value: 'Jonah Okafor' },
    { label: 'Focus', value: 'Downhill putts, 4 to 6 feet' },
    { label: 'Goal', value: 'Make 7 of 10 in two practices' },
    { label: 'Review on', value: 'Tue, Oct 14' },
  ],
  affects: [{ kind: 'player', id: 'p-jonah', label: 'Jonah Okafor' }],
  notifications: ['Jonah gets a notification and sees the focus area on his Home.'],
  missing: [],
  idempotency_key: 'key-focus-jonah',
};

export const ASK_RECEIPT_DONE: ActionReceipt = {
  status: 'completed',
  action: 'Create focus area',
  summary: 'Created a focus area for Jonah Okafor on downhill putts.',
  created: [{ kind: 'focus area', count: 1, href: '/golf/dashboard/intelligence?view=players' }],
  notifications: [{ channel: 'in-app', recipients: 1, status: 'sent' }],
  partial_failures: [],
  retryable: false,
  at: '2026-09-29T14:05:00.000Z',
};

export const ASK_RECEIPT_FAILED: ActionReceipt = {
  status: 'failed',
  action: 'Create focus area',
  summary: 'The focus area was not created.',
  created: [],
  notifications: [],
  partial_failures: [],
  error: 'Jonah already has an active focus area on downhill putts.',
  retryable: true,
  at: '2026-09-29T14:05:00.000Z',
};

export const ASK_RECEIPT_PARTIAL: ActionReceipt = {
  status: 'partial',
  action: 'Create recurring practice',
  summary: 'Created 6 of 8 practices.',
  created: [{ kind: 'practice', count: 6, href: '/golf/dashboard/calendar' }],
  notifications: [{ channel: 'push', recipients: 8, status: 'queued' }],
  partial_failures: ['Oct 28 and Nov 4 could not be added.'],
  retryable: true,
  at: '2026-09-29T14:05:00.000Z',
};

const Q1 = 'Why are we missing so many short putts lately?';

/** The answer board: steps, the slope bars, a ranking, prose, follow-ups. */
export const ASK_MSGS_ANSWER: UIMessage[] = [
  user('u1', Q1),
  assistant('a1', [
    step(1, 'Reading your roster'),
    step(2, 'Reading the last 38 recorded rounds', 'get_recent_rounds'),
    step(3, 'Comparing putting by distance', 'get_putting_distance_profile'),
    step(4, 'Ranking the team', 'get_team_metric_ranking'),
    text('Most of it is **downhill putts from 4 to 6 feet**. The team makes 58% of those, against 81% of level putts from the same distance. Uphill putts in that range look normal, so this is a slope problem more than a stroke problem.'),
    ev('slope', ASK_EV_SLOPE, 'get_putting_distance_profile'),
    text('Three players account for most of the downhill misses:'),
    ev('ranking', ASK_EV_RANKING, 'get_team_metric_ranking'),
    text("For this week, I'd put a downhill ladder drill into Thursday's practice and give Jonah Okafor a focus area, so he sees it before his next round."),
    ev('jonah', ASK_EV_JONAH, 'get_player_metrics'),
  ]),
];

/** A validated strokes gained anatomy (visuals/schema.ts): the figures are stored in the message, the legs add to the total. */
const SG_LEG = { sampleSize: 8, sampleUnit: 'rounds', coverage: 'complete', coverageNote: null, source: 'stats cache', method: 'sg v1', asOf: '2026-10-21T00:00:00.000Z' } as const;
export const ASK_VISUAL_SG = {
  artifactId: 'va-preview0001',
  schemaVersion: 1,
  kind: 'sg_anatomy',
  title: 'Where Jonah gains and loses strokes',
  intent: 'explain',
  entity: { id: 'p-jonah', label: 'Jonah Okafor' },
  window: { start: '2026-09-01', end: '2026-10-20' },
  sourceAsOf: '2026-10-21T00:00:00.000Z',
  coverage: 'complete',
  legs: [
    { ...SG_LEG, metricId: 'sg_tee', label: 'Off the tee', value: 0.2 },
    { ...SG_LEG, metricId: 'sg_approach', label: 'Approach', value: -0.9 },
    { ...SG_LEG, metricId: 'sg_around_green', label: 'Around the green', value: 0.1 },
    { ...SG_LEG, metricId: 'sg_putting', label: 'Putting', value: -0.3 },
  ],
  total: { value: -0.9, sampleSize: 8, reconciles: true },
  highlightedMetricId: 'sg_approach',
  annotations: [{ metricId: 'sg_approach', kind: 'hypothesis', label: 'Worth testing against his approach distances before changing anything' }],
  evidenceRefs: ['e1'],
  dataHash: 'preview',
  createdAt: '2026-10-25T12:00:00.000Z',
};
export const ASK_MSGS_VISUAL: UIMessage[] = [
  user('u1', 'Where is Jonah losing strokes?'),
  assistant('a1', [
    step(1, 'Reading recorded statistics', 'get_player_metrics'),
    step(2, 'Building the visual'),
    text("Jonah's biggest recorded loss is on approach. Putting is the other leg below the baseline."),
    { type: 'data-visual-artifact', id: 'visual-va-preview0001', data: ASK_VISUAL_SG },
    text('The approach figure is the one to check against his distances first.'),
  ]),
];

/** Working: two steps announced, nothing answered yet. */
export const ASK_MSGS_WORKING: UIMessage[] = [user('u1', Q1), assistant('a1', [step(1, 'Reading your roster'), step(2, 'Reading the last 38 recorded rounds', 'get_recent_rounds'), step(3, 'Comparing putting by distance', 'get_putting_distance_profile')])];

/** Asked, and no token yet. */
export const ASK_MSGS_THINKING: UIMessage[] = [user('u1', Q1)];

const approval = (state: 'approval-requested' | 'approval-responded', approved?: boolean, id = 'approval-1') => ({
  type: 'tool-create_focus_area',
  toolCallId: 'call-1',
  state,
  input: { player_id: 'p-jonah', title: 'Downhill putts, 4 to 6 feet' },
  approval: approved === undefined ? { id } : { id, approved },
});
const PROPOSE = 'Create a focus area for @Jonah Okafor on downhill putts';
const proposalTurn = (parts: unknown[]) => assistant('a2', [step(5, 'Drafting a focus area', 'create_focus_area'), approvalPart(parts), { type: 'data-action-proposal', id: `proposal-${ASK_PROPOSAL.idempotency_key}`, data: ASK_PROPOSAL }, text('Here it is. Nothing is created until you confirm. His numbers are on the right.'), ...parts.slice(1)]);
function approvalPart(parts: unknown[]) {
  return parts[0];
}

/** A focus-area proposal waiting for Confirm: the answer before it carries Jonah's evidence. */
export const ASK_MSGS_ACTION: UIMessage[] = [...ASK_MSGS_ANSWER, user('u2', PROPOSE), proposalTurn([approval('approval-requested')])];

/** Confirmed, the receipt not back yet. */
export const ASK_MSGS_CONFIRMED: UIMessage[] = [...ASK_MSGS_ANSWER, user('u2', PROPOSE), proposalTurn([approval('approval-responded', true)])];

/** Cancelled: nothing was created. */
export const ASK_MSGS_CANCELLED: UIMessage[] = [...ASK_MSGS_ANSWER, user('u2', PROPOSE), proposalTurn([approval('approval-responded', false)])];

/** Created: the receipt with its link. */
export const ASK_MSGS_RECEIPT: UIMessage[] = [...ASK_MSGS_ANSWER, user('u2', PROPOSE), proposalTurn([approval('approval-responded', true), { type: 'data-action-receipt', id: `receipt-${ASK_PROPOSAL.idempotency_key}`, data: ASK_RECEIPT_DONE }])];

/** Not created: the reason, and Ask again. */
export const ASK_MSGS_RECEIPT_FAILED: UIMessage[] = [...ASK_MSGS_ANSWER, user('u2', PROPOSE), proposalTurn([approval('approval-responded', true), { type: 'data-action-receipt', id: `receipt-${ASK_PROPOSAL.idempotency_key}`, data: ASK_RECEIPT_FAILED }])];

/** A proposal in a turn the conversation has moved past: no live buttons. */
export const ASK_MSGS_ABANDONED: UIMessage[] = [...ASK_MSGS_ACTION, user('u3', 'What is on this week?'), assistant('a3', [text('Practice on Thursday at 3:00 PM and the qualifier on Oct 6.')])];

/** The checks rejected the answer: one note, and the card stays. */
export const ASK_MSGS_REJECTED: UIMessage[] = [
  user('u1', PROPOSE),
  assistant('a1', [
    text('Jonah makes 41% of downhill putts.'),
    ev('x', ASK_EV_SLOPE),
    { type: 'data-grounding-flag', id: 'flag-1', data: { note: "This answer was cut off, so it isn’t shown. Ask again." } },
    approval('approval-requested'),
    { type: 'data-action-proposal', id: `proposal-${ASK_PROPOSAL.idempotency_key}`, data: ASK_PROPOSAL },
  ]),
];

/** A read tool failed, then the answer says so. */
export const ASK_MSGS_READFAIL: UIMessage[] = [user('u1', 'How is the team putting?'), assistant('a1', [step(1, 'Reading the last 38 recorded rounds', 'get_recent_rounds'), ev('fail', ASK_EV_FAILED, 'get_recent_rounds'), text('I could not read your rounds just now, so I have no putting numbers to give you.')])];

/** A partial read: the note stays on the figure. */
export const ASK_MSGS_VERIFIED: UIMessage[] = [user('u1', 'How is the team putting?'), assistant('a1', [step(1, 'Reading the verified answer', 'get_verified_answer'), text('The team **gains 0.31 strokes** a round on the greens.\n\nShort putts are the soft spot: 3 to 6 feet fell to 71% since Monday.'), ev('verified', ASK_EV_VERIFIED, 'get_verified_answer'), { type: 'data-suggestions', id: 'suggest-verified', data: { items: [{ label: 'Who putts best inside 6 ft?', prompt: 'Who putts best inside 6 feet?' }, { label: 'Build a putting practice', prompt: 'Build a putting practice for this week' }] } } as never])];

export const ASK_MSGS_PARTIAL: UIMessage[] = [user('u1', 'How many putts per round are we taking?'), assistant('a1', [step(1, 'Reading recorded statistics', 'get_player_metrics'), text('The team averages **31.4 putts per round**.'), ev('partial', ASK_EV_PARTIAL)])];

/** A long thread: five exchanges. */
export const ASK_MSGS_LONG: UIMessage[] = [
  ...ASK_MSGS_ANSWER,
  user('u2', 'Who is trending up this month?'),
  assistant('a2', [text('Theo Marchetti has three rounds under 72 in a row. **Approach play** is the main lift.')]),
  user('u3', 'What is on this week?'),
  assistant('a3', [text('Practice on Thursday at 3:00 PM and the qualifier on Oct 6.\n\n- Priya Natarajan has not replied\n- Ava Lindqvist has not replied')]),
  user('u4', 'Compare Jonah and Eli on putting'),
  assistant('a4', [text('Jonah Okafor and Eli Brandt both struggle on the downhill putts, Jonah more.')]),
  user('u5', 'Thanks'),
  assistant('a5', [text('Anytime.')]),
];

/** An answer that names a player's reads (CH-13914): each opens that player's Deep dive on the coach Player page. */
export const ASK_MSGS_READS: UIMessage[] = [
  user('u1', 'What should Jonah work on first?'),
  assistant('a1', [step(1, 'Reading open signals', 'get_player_insights'), ev('reads', ASK_EV_READS, 'get_player_insights'), text('Start with **downhill putts from 4 to 6 feet**: it is the read that costs Jonah Okafor the most. Penalties off the tee are next.')]),
];
/** The same answer about a player not on the team: the reads are drawn as rows with no link. */
export const ASK_MSGS_READS_OTHER: UIMessage[] = [
  user('u1', 'What should Cole work on first?'),
  assistant('a1', [step(1, 'Reading open signals', 'get_player_insights'), ev('reads', ASK_EV_READS_OTHER, 'get_player_insights'), text('Start with **downhill putts from 4 to 6 feet**, then penalties off the tee.')]),
];

// ── Model-designed visuals (visuals/composition.ts) ──────────────────────────
// The reads carry the `ref` the stream route stamps on them, so the thread hides the plain evidence a composition draws in full.

const evRef = (id: string, ref: string, e: ToolEnvelope, tool = 'get_player_metrics') => ({ type: 'data-evidence', id: `evidence-${id}`, data: { tool, envelope: e, ref } });
const WIN_OCT = { window_start: '2026-09-01', window_end: '2026-10-20', as_of: '2026-10-21T00:00:00.000Z' };
const sgLeg = (metric_id: string, metric_label: string, value: number): Measurement =>
  measurement({ ...WIN_OCT, metric_id, metric_label, entity: who('p-jonah', 'Jonah Okafor'), unit: 'strokes', value, sample_size: 8, sample_unit: 'rounds', source: 'stats cache', method: 'sg v1', direction: 'higher_better' });
const JONAH_SG = [
  sgLeg('sg_tee', 'Strokes gained: off the tee', 0.2),
  sgLeg('sg_approach', 'Strokes gained: approach', -0.9),
  sgLeg('sg_around_green', 'Strokes gained: around the green', 0.1),
  sgLeg('sg_putting', 'Strokes gained: putting', -0.3),
];
const JONAH_TO_PAR = series({
  ...WIN_OCT,
  metric_id: 'scoring_average_vs_par',
  metric_label: 'Score to par',
  entity: who('p-jonah', 'Jonah Okafor'),
  unit: 'score',
  source: 'rounds',
  method: 'score_to_par',
  direction: 'lower_better',
  points: [
    { at: '2026-09-06', value: 2, bucket: null, sample_size: 1 },
    { at: '2026-09-13', value: 4, bucket: null, sample_size: 1 },
    { at: '2026-09-20', value: 1, bucket: null, sample_size: 1 },
    { at: '2026-09-27', value: 5, bucket: null, sample_size: 1 },
    { at: '2026-10-04', value: 3, bucket: null, sample_size: 1 },
    { at: '2026-10-11', value: 0, bucket: null, sample_size: 1 },
    { at: '2026-10-18', value: -1, bucket: null, sample_size: 1 },
  ],
});
export const ASK_EV_JONAH_SG = envelope({ summary: 'Jonah Okafor, strokes gained by part of the game', as_of: WIN_OCT.as_of, measurements: JONAH_SG });
export const ASK_EV_JONAH_TREND = envelope({ summary: 'Jonah Okafor, score to par by round', as_of: WIN_OCT.as_of, series: [JONAH_TO_PAR] });

/** A composition as compile-composition.ts stores it: the model's design, every figure copied from the two reads above. */
export const ASK_COMPOSITION = {
  artifactId: 'vc-preview0001',
  schemaVersion: 1,
  kind: 'compose',
  title: 'Approach is where Jonah gives strokes back',
  lede: 'His scoring has come down over the month, and approach is still the leg below the baseline.',
  layout: 'split',
  blocks: [
    { type: 'headline', measurement: JONAH_SG[1], label: 'Largest loss, approach' },
    { type: 'split', measurements: JONAH_SG },
    { type: 'trend', series: JONAH_TO_PAR, reference: 'average' },
    { type: 'note', kind: 'hypothesis', text: 'Worth testing against his approach distances before changing his practice.' },
  ],
  evidenceRefs: ['e1', 'e2'],
  coverageNotes: [],
  dataHash: 'preview',
  createdAt: '2026-10-25T12:00:00.000Z',
};
const composeTurn = (id: string) =>
  assistant(id, [
    step(1, 'Reading recorded statistics', 'get_player_metrics'),
    step(2, 'Reading his last 7 rounds', 'get_player_trend'),
    step(3, 'Building the visual'),
    text("Jonah's scoring is trending the right way, but **approach** is still costing him close to a stroke a round."),
    evRef('sg', 'e1', ASK_EV_JONAH_SG),
    evRef('trend', 'e2', ASK_EV_JONAH_TREND, 'get_player_trend'),
    { type: 'data-visual-composition', id: 'visual-vc-preview0001', data: ASK_COMPOSITION },
    text('Putting is the only other leg below zero, and it is small. I would put the next two practices on approach shots from 125 to 175 yards before touching his putting.'),
  ]);
export const ASK_MSGS_COMPOSE: UIMessage[] = [user('u1', 'How is Jonah doing, and where is he losing strokes?'), composeTurn('a1')];

// ── A thread stored before 11 Dec 2026 (owner: no division or level average, ever) ──────────────────────────────────────
// The standards read then returned a level reference beside the team and the Tour, and a figure could carry a division benchmark.
// Stored threads keep them; the card and the headline must never draw either. Synthetic players and figures only.
const lvl = (kind: 'level' | 'team' | 'tour', value: number | null, over: Record<string, unknown> = {}) => ({ kind, label: kind === 'level' ? 'Division III average' : kind === 'team' ? 'Team average' : 'PGA Tour', value, place_percent: null, place: null, place_of: null, note: null, missing_reason: null, ...over });
const STORED_GIR = measurement({
  ...WIN_OCT,
  metric_id: 'gir_pct',
  metric_label: 'Greens in regulation',
  entity: who('p-jonah', 'Jonah Okafor'),
  value: 58.1,
  sample_size: 126,
  sample_unit: 'holes',
  source: 'stats cache',
  method: 'gir',
  benchmark: { source: 'Division III average 2024', version: '2024', value: 61.5, omitted_for_cohort: false },
  comparisons: [lvl('level', 61.5, { place_percent: 30, place_of: 70 }), lvl('team', 57.2, { place: 6, place_of: 9 }), lvl('tour', 66)],
} as Partial<Measurement> & Pick<Measurement, 'metric_id' | 'metric_label' | 'entity'>);
export const ASK_EV_STORED_LEVEL = envelope({
  summary: 'Division III average for 2 metrics, with 2 standing rows.',
  as_of: WIN_OCT.as_of,
  detail: {
    kind: 'benchmark_read',
    team_level: 'Division III average',
    benchmarks: [{ kind: 'benchmark', metric_id: 'gir_pct', levels: { d3: { value: 61.5 }, pga: { value: 66 } } }],
    standing: {
      player: 'Jonah Okafor',
      player_id: 'p-jonah',
      rows: [
        { metric_id: 'gir_pct', metric_label: 'GIR %', direction: 'higher_better', player_value: 58.1, comparisons: [lvl('level', 61.5, { place_percent: 30, place_of: 70, your_value: 58.1 }), lvl('team', 57.2, { place: 6, place_of: 9 }), lvl('tour', 66)] },
        { metric_id: 'sg_putting', metric_label: 'SG: Putting', direction: 'higher_better', player_value: -0.4, comparisons: [lvl('level', null, { missing_reason: 'no college figure' }), lvl('team', 0.1, { place: 7, place_of: 9 }), lvl('tour', 0)] },
      ],
    },
  },
});
const STORED_LEVEL_COMPOSITION = {
  ...ASK_COMPOSITION,
  artifactId: 'vc-preview-stored-level',
  title: 'Jonah against the team and the Tour',
  lede: 'A thread stored before 11 Dec 2026.',
  layout: 'stack',
  blocks: [{ type: 'headline', measurement: STORED_GIR, label: 'Greens in regulation' }],
  evidenceRefs: ['e1'],
};
export const ASK_MSGS_STORED_LEVEL: UIMessage[] = [
  // The read's own card (the benchmark card), as a turn with no visual draws it.
  user('u1', 'How does Jonah compare on greens?'),
  assistant('a1', [
    step(1, 'Reading the standards', 'get_reference'),
    text('Jonah hits 58% of greens, a little above the team average of 57% and behind the 66% PGA Tour mark.'),
    ev('bench', ASK_EV_STORED_LEVEL, 'get_reference'),
  ]),
  // The same figure as a composed headline, carrying the stored division benchmark.
  user('u2', 'Show that as a visual.'),
  assistant('a2', [
    step(1, 'Building the visual'),
    text('Here it is against the team and the Tour.'),
    evRef('bench2', 'e1', ASK_EV_STORED_LEVEL, 'get_reference'),
    { type: 'data-visual-composition', id: 'visual-vc-preview-stored-level', data: STORED_LEVEL_COMPOSITION },
  ]),
];
/** Ask v2's read chips: the same answer with the model's `[eN]` markers on its sentences. */
export const ASK_MSGS_CHIPS: UIMessage[] = [
  user('u1', 'How is Jonah doing, and where is he losing strokes?'),
  assistant('a1', [
    step(1, 'Reading recorded statistics', 'get_player_metrics'),
    step(2, 'Reading his last 7 rounds', 'get_player_trend'),
    text("Jonah's scoring is trending the right way [e2], but **approach** is still costing him close to a stroke a round [e1]."),
    evRef('sg', 'e1', ASK_EV_JONAH_SG),
    evRef('trend', 'e2', ASK_EV_JONAH_TREND, 'get_player_trend'),
    { type: 'data-visual-composition', id: 'visual-vc-preview0001', data: ASK_COMPOSITION },
  ]),
];

// ── The staging transcript (owner, 2026-10-29: "its the coachhelm chat. its ass") ──────────────────────────────────
// Real envelope shapes from read-tools.ts: roster, tasks, tournaments, events, a team ranking and comparison, and an old
// answer that wrote a markdown table.

const TEAM = [
  { id: 'p-jonah', name: 'Jonah Okafor', toPar: 3.1, sg: -0.4, putts: 31.2, rounds: 4 },
  { id: 'p-eli', name: 'Eli Brandt', toPar: 1.8, sg: 0.3, putts: 30.1, rounds: 3 },
  { id: 'p-sofia', name: 'Sofia Alvarez', toPar: -0.4, sg: 1.2, putts: 28.9, rounds: 4 },
  { id: 'p-theo', name: 'Theo Marchetti', toPar: 0, sg: 0.6, putts: 29.6, rounds: 3 },
  { id: 'p-priya', name: 'Priya Natarajan', toPar: 4.6, sg: -1.1, putts: 32.4, rounds: 3 },
];
const teamM = (p: (typeof TEAM)[number], metric_id: string, metric_label: string, unit: Measurement['unit'], value: number, direction: Measurement['direction']) =>
  measurement({ ...WIN_OCT, metric_id, metric_label, entity: who(p.id, p.name), unit, value, sample_size: p.rounds, sample_unit: 'rounds', source: 'stats cache', method: 'season', direction });
export const ASK_EV_ROSTER = envelope({
  summary: 'Finley University has 5 active players.',
  measurements: [measurement({ metric_id: 'active_roster_count', metric_label: 'Active roster', entity: who('team-1', 'Finley University', 'team'), unit: 'count', value: 5, window_start: null, window_end: null, sample_size: 5, sample_unit: 'players', source: 'roster', method: 'count_active_team_members', direction: null })],
  detail: { team_name: 'Finley University', active_roster_count: 5, profiles_resolved: 5, players_with_rounds: 5 },
});
export const ASK_EV_TASKS = envelope({
  summary: '5 open tasks, 0 overdue.',
  detail: {
    open_count: 5,
    overdue_count: 0,
    tasks: [
      { task_id: 't1', title: 'Book the bus for the Oct 6 qualifier', due_date: '2026-10-29', status: 'pending', priority: 'high', overdue: false },
      { task_id: 't2', title: 'Order range balls', due_date: '2026-10-31', status: 'in_progress', priority: 'regular', overdue: false },
      { task_id: 't3', title: 'Send the travel roster to compliance', due_date: '2026-11-02', status: 'pending', priority: 'regular', overdue: false },
      { task_id: 't4', title: 'Review Priya’s swing video', due_date: null, status: 'pending', priority: 'low', overdue: false },
      { task_id: 't5', title: 'Update the qualifier format', due_date: '2026-11-05', status: 'in_progress', priority: 'regular', overdue: false },
    ],
  },
});
export const ASK_EV_TOURNAMENTS = envelope({
  summary: '1 tournament, most recent first.',
  detail: { tournaments: [{ tournament_id: 'tr1', name: 'Fall Invitational', start_date: '2026-10-12', end_date: '2026-10-13', kind: 'tournament', format: 'stroke_play', field_size: 14 }] },
});
export const ASK_EV_EVENTS = envelope({
  summary: '2 events in the next 7 days.',
  detail: {
    timezone: 'America/New_York',
    events: [
      { event_id: 'ev1', title: 'Team practice', event_type: 'practice', starts_at: '2026-10-30T19:00:00Z', ends_at: '2026-10-30T21:00:00Z', location: 'Home range', requires_rsvp: false },
      { event_id: 'ev2', title: 'Qualifier round 1', event_type: 'qualifier', starts_at: '2026-11-01T13:00:00Z', ends_at: '2026-11-01T18:00:00Z', location: 'North course', requires_rsvp: true },
    ],
  },
});
export const ASK_EV_TEAM_SG = envelope({ summary: 'Strokes gained total, the team', measurements: TEAM.map((p) => teamM(p, 'sg_total', 'Strokes gained: total', 'strokes', p.sg, 'higher_better')) });
export const ASK_EV_TEAM_COMPARE = envelope({
  summary: 'The team across scoring, strokes gained and putting',
  measurements: TEAM.flatMap((p) => [
    teamM(p, 'scoring_average_vs_par', 'Scoring average to par', 'score', p.toPar, 'lower_better'),
    teamM(p, 'sg_total', 'Strokes gained: total', 'strokes', p.sg, 'higher_better'),
    teamM(p, 'putts_per_round', 'Putts per round', 'score', p.putts, 'lower_better'),
  ]),
});
const PIPE_TABLE = [
  'Here is where everyone stands this season:',
  '',
  '| Player | SG Total | To par | Rounds |',
  '|---|---|---|---|',
  ...TEAM.map((p) => `| ${p.name} | ${p.sg > 0 ? '+' : ''}${p.sg} | ${p.toPar} | ${p.rounds} |`),
  '',
  '**Sofia Alvarez** leads the team; **Priya Natarajan** has the most to gain.',
].join('\n');
export const ASK_MSGS_STAGING: UIMessage[] = [
  user('u1', 'Give me a dashboard of the team'),
  assistant('a1', [
    step(1, 'Reading your roster'),
    step(2, 'Reading open tasks', 'get_open_tasks'),
    step(3, 'Reading tournaments', 'get_tournaments'),
    step(4, 'Reading the calendar', 'get_upcoming_events'),
    step(5, 'Ranking the team', 'get_team_metric_ranking'),
    step(6, 'Comparing the team', 'compare_players'),
    ev('roster', ASK_EV_ROSTER, 'get_team_overview'),
    ev('tasks', ASK_EV_TASKS, 'get_open_tasks'),
    ev('tournaments', ASK_EV_TOURNAMENTS, 'get_tournaments'),
    ev('events', ASK_EV_EVENTS, 'get_upcoming_events'),
    text(PIPE_TABLE),
    ev('teamsg', ASK_EV_TEAM_SG, 'get_team_metric_ranking'),
    ev('compare', ASK_EV_TEAM_COMPARE, 'compare_players'),
    text('Five open tasks, none overdue, and the qualifier is on Nov 1.'),
  ]),
];

export const ASK_FOCUS_JONAH: EvidenceFocus ={ messageId: 'a2', key: ASK_PROPOSAL.idempotency_key, label: 'Jonah Okafor, downhill putts, 4 to 6 feet', playerId: 'p-jonah' };

/** The sentences a failed answer shows (describeChatError on what the route sends). */
export const ASK_ERRORS = {
  rate: describeChatError({ statusCode: 429, responseBody: JSON.stringify({ error: 'Too many requests. Please slow down.' }) }),
  budget: describeChatError({ statusCode: 429, responseBody: JSON.stringify({ error: 'You have reached today’s analysis limit for your program. It resets tomorrow.', reason: 'gated' }) }),
  gone: describeChatError({ statusCode: 404, responseBody: JSON.stringify({ error: 'Conversation not found' }) }),
  // An operator fault as the stream reports it (turn-error.ts, C3): the one sentence, and action 'none'.
  fault: describeChatError(Object.assign(new Error("CoachHelm can't answer right now. We've been told and are on it. Nothing was changed."), { action: 'none', kind: 'model' })),
  generic: describeChatError({ statusCode: 500, responseBody: '{"error":"Internal error"}' }),
};

/** A thread by preview state name (`?state=`). */
/** Option A's asking states (STATES `thinking` and `stream`): steps as the engine sends them, done with their meta, one running, one next. */
const stepAt = (n: number, label: string, o: { state: 'done' | 'active' | 'next'; done?: string; detail?: string; tool?: string; kind?: string }) => ({
  type: 'data-progress',
  id: `progress-${n}`,
  data: { label, tool: o.tool ?? 'get_team_overview', state: o.state, ...(o.done ? { done: o.done } : {}), ...(o.detail ? { detail: o.detail } : {}), ...(o.kind ? { kind: o.kind } : {}) },
});
/** A read as the engine sends it, with its ref: it becomes one of the turn's reads (a chip), not a figure in the body. */
const read = (id: string, e: ToolEnvelope, tool: string) => ({ type: 'data-evidence', id: `evidence-${id}`, data: { tool, envelope: e, ref: `ref-${id}` } });
const ASKING_READS = [read('slope', ASK_EV_SLOPE, 'get_putting_distance_profile'), read('ranking', ASK_EV_RANKING, 'get_team_metric_ranking')];
const ASKING_STEPS = (last: 'active' | 'done') => [
  stepAt(1, 'Reading 40 player rounds', { state: 'done', done: 'Read 40 player rounds', detail: 'Oct 2 to Dec 12', tool: 'get_recent_rounds', kind: 'read' }),
  stepAt(2, 'Finding putt distances', { state: 'done', done: 'Found putt distances', detail: '612 putts', tool: 'get_putting_distance_profile', kind: 'find' }),
  stepAt(3, 'Comparing 3 distance bands', { state: last, done: 'Compared 3 distance bands', tool: 'get_putting_distance_profile', kind: 'compare' }),
  stepAt(4, 'Checking what moved since Monday', { state: last === 'active' ? 'next' : 'done', done: 'Checked what moved since Monday', tool: 'get_team_metric_ranking', kind: 'check' }),
];
export const ASK_MSGS_ASKING: UIMessage[] = [user('u1', 'How is the team putting?'), assistant('a1', [...ASKING_STEPS('active'), ...ASKING_READS])];
export const ASK_MSGS_STREAMING: UIMessage[] = [
  user('u1', 'How is the team putting?'),
  assistant('a1', [...ASKING_STEPS('done'), ...ASKING_READS, text('The team **gains 0.31 strokes** a round on the greens. Short putts are the soft spot: 3 to 6 feet fell')]),
];

export const ASK_THREAD_STATES: Record<string, { messages: UIMessage[]; busy?: boolean; error?: keyof typeof ASK_ERRORS; focus?: EvidenceFocus }> = {
  answer: { messages: ASK_MSGS_ANSWER },
  visual: { messages: ASK_MSGS_VISUAL },
  compose: { messages: ASK_MSGS_COMPOSE },
  chips: { messages: ASK_MSGS_CHIPS },
  // The same answer as it arrives: the turn is live when it mounts, so its visual comes in with the playbook's motion.
  composelive: { messages: ASK_MSGS_COMPOSE, busy: true },
  staging: { messages: ASK_MSGS_STAGING },
  thinking: { messages: ASK_MSGS_THINKING, busy: true },
  working: { messages: ASK_MSGS_WORKING, busy: true },
  asking: { messages: ASK_MSGS_ASKING, busy: true },
  streaming: { messages: ASK_MSGS_STREAMING, busy: true },
  action: { messages: ASK_MSGS_ACTION, focus: ASK_FOCUS_JONAH },
  confirmed: { messages: ASK_MSGS_CONFIRMED },
  cancelled: { messages: ASK_MSGS_CANCELLED },
  receipt: { messages: ASK_MSGS_RECEIPT },
  receiptfailed: { messages: ASK_MSGS_RECEIPT_FAILED },
  abandoned: { messages: ASK_MSGS_ABANDONED },
  rejected: { messages: ASK_MSGS_REJECTED },
  readfail: { messages: ASK_MSGS_READFAIL },
  partial: { messages: ASK_MSGS_PARTIAL },
  verified: { messages: ASK_MSGS_VERIFIED },
  long: { messages: ASK_MSGS_LONG },
  reads: { messages: ASK_MSGS_READS },
  readsother: { messages: ASK_MSGS_READS_OTHER },
  // A thread stored before 11 Dec 2026 with a level reference and a division benchmark: neither may be drawn.
  storedlevel: { messages: ASK_MSGS_STORED_LEVEL },
  error: { messages: [user('u1', 'Who should play the qualifier on Oct 6?')], error: 'rate' },
  errorfault: { messages: [user('u1', 'Who should play the qualifier on Oct 6?')], error: 'fault' },
  errorbudget: { messages: [user('u1', 'Who should play the qualifier on Oct 6?')], error: 'budget' },
  errorgone: { messages: ASK_MSGS_ANSWER, error: 'gone' },
};
