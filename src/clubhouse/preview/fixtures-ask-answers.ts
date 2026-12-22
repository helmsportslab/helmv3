import type { UIMessage } from 'ai';
import type { MeasurementSeries, ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import { ASK_EV_EMPTY, ASK_EV_FAILED, ASK_EV_JONAH, ASK_EV_JONAH_SG, ASK_EV_JONAH_TREND, ASK_EV_RANKING, ASK_EV_SLOPE } from './fixtures-ask-thread';

/**
 * Ask answers in the shape the engine writes them from 21 Dec 2026: a one-sentence verdict, a short why, then this week, each
 * its own paragraph, a read marker after the full stop of a sentence that holds a figure. Used still (`?state=shape`) and as
 * they arrive (`?state=play&script=putts`). Synthetic people and figures only; the figures are the approved mockups'.
 */

const WINDOW = { window_start: '2026-09-01', window_end: '2026-09-29', as_of: '2026-09-29T14:00:00.000Z' };

/** The roster read: one count that restates its own sample. A step's detail, never the card a waiting coach is shown. */
export const ASK_EV_ROSTER_COUNT: ToolEnvelope = {
  summary: '12 active players',
  measurements: [
    { metric_id: 'active_roster', metric_label: 'Active roster', entity: { kind: 'team', id: 'team-1', label: 'Finley University' }, unit: 'count', value: 12, ...WINDOW, sample_size: 12, sample_unit: 'players', coverage: 'complete', coverage_note: null, source: 'roster', method: 'count', denominator: null, benchmark: null, direction: null },
  ] as unknown as ToolEnvelope['measurements'],
  series: [],
  coverage: 'complete',
  coverage_note: null,
  as_of: WINDOW.as_of,
};

/** One player's make rate by round, where three of the seven rounds held fewer than five putts: their marks must say so. */
const FEW_PUTTS: MeasurementSeries = {
  metric_id: 'putt_make_rate_4_6ft',
  metric_label: 'Make rate, 4 to 6 feet',
  entity: { kind: 'player', id: 'p-eli', label: 'Eli Brandt' },
  unit: 'percent',
  ...WINDOW,
  points: [
    { at: '2026-09-02', value: 67, bucket: null, sample_size: 9 },
    { at: '2026-09-05', value: 50, bucket: null, sample_size: 2 },
    { at: '2026-09-09', value: 75, bucket: null, sample_size: 8 },
    { at: '2026-09-12', value: 71, bucket: null, sample_size: 7 },
    { at: '2026-09-19', value: 0, bucket: null, sample_size: 2 },
    { at: '2026-09-23', value: 80, bucket: null, sample_size: 10 },
    { at: '2026-09-27', value: 33, bucket: null, sample_size: 3 },
  ],
  coverage: 'complete',
  coverage_note: null,
  source: 'shots',
  method: 'putt make rate',
  benchmark: null,
  direction: 'higher_better',
};
export const ASK_EV_FEW_PUTTS: ToolEnvelope = { summary: 'Eli Brandt, make rate from 4 to 6 feet by round', measurements: [], series: [FEW_PUTTS], coverage: 'complete', coverage_note: null, as_of: WINDOW.as_of };

export const ASK_Q_PUTTS = 'Why are we missing so many short putts lately?';
export const ASK_A_PUTTS = [
  'Downhill putts from 4 to 6 feet are the problem: the team makes 58% of them, against 81% on level ones. [e2]',
  'Uphill putts from the same range look normal, so this reads as pace on slopes and not the stroke. Jonah Okafor has missed 6 of his 9 and Eli Brandt 4 of 8, so it is two players more than twelve. [e3]',
  '**This week**\n- Put a downhill ladder into Thursday: three balls from 4, 5 and 6 feet, and nobody moves back until all three drop.\n- Give Jonah a focus area on it before his next round, with a goal he can check himself. [e4]',
].join('\n\n');

export const ASK_Q_ELI = 'Is Eli’s short putting slipping?';
export const ASK_A_ELI = [
  'Not on this evidence: Eli makes 66% from 4 to 6 feet over seven rounds, and the low rounds had two or three putts each. [e1]',
  'His four rounds with a real number of putts sit between 67% and 80%, which is steady. The 0% on Sep 19 was two putts. [e1]',
  '**This week,** leave his stroke alone and get him ten logged putts from that range at practice, so the next round has something to stand on.',
].join('\n\n');

export const ASK_Q_JONAH = 'How is Jonah doing, and where is he losing strokes?';
export const ASK_A_JONAH = [
  'Jonah is scoring better, and approach is what still costs him, close to a stroke a round. [e1]',
  'His score to par has come down over seven rounds, and putting is the only other part below zero, by a little. [e2]',
  '**This week,** put both practices on approach shots from 125 to 175 yards before anyone touches his putting.',
].join('\n\n');

const user = (id: string, text: string): UIMessage => ({ id, role: 'user', parts: [{ type: 'text', text }] }) as unknown as UIMessage;
const assistant = (id: string, parts: unknown[]): UIMessage => ({ id, role: 'assistant', parts }) as unknown as UIMessage;
const done = (id: string, label: string, words: string, detail: string, ref: string, tool: string) => ({ type: 'data-progress', id, data: { label, done: words, done_label: words, tool, state: 'done', detail, evidence_ref: ref, kind: 'read' } });
const ev = (id: string, ref: string, envelope: ToolEnvelope, tool: string) => ({ type: 'data-evidence', id: `evidence-${id}`, data: { tool, envelope, ref } });
const text = (t: string) => ({ type: 'text', text: t });
const next = (items: Array<{ label: string; prompt: string }>) => ({ type: 'data-suggestions', id: 'suggestions', data: { items } });

const PUTTS_WORK = [
  done('w1', 'Reading your roster', 'Read your roster', '12 active players', 'e1', 'get_team_stats'),
  ev('w1', 'e1', ASK_EV_ROSTER_COUNT, 'get_team_stats'),
  done('w2', 'Comparing putts by slope', 'Compared putts by slope', '126 putts', 'e2', 'get_putting_distance_profile'),
  ev('w2', 'e2', ASK_EV_SLOPE, 'get_putting_distance_profile'),
  done('w3', 'Finding who the misses come from', 'Found who the misses come from', '3 players', 'e3', 'get_team_metric_ranking'),
  ev('w3', 'e3', ASK_EV_RANKING, 'get_team_metric_ranking'),
  done('w4', 'Reading Jonah’s downhill putts', 'Read Jonah’s downhill putts', '9 putts', 'e4', 'get_player_stats'),
  ev('w4', 'e4', ASK_EV_JONAH, 'get_player_stats'),
];
const PUTTS_NEXT = [
  { label: 'Build Thursday’s downhill ladder', prompt: 'Build a downhill putting ladder for Thursday’s practice' },
  { label: 'Set Jonah’s focus area', prompt: 'Create a focus area for Jonah Okafor on downhill putts from 4 to 6 feet' },
  { label: 'Who is best on downhill putts?', prompt: 'Who on the team makes the most downhill putts from 4 to 6 feet?' },
];

/** The settled answer: verdict, why, this week; one figure under them and four reads in the sources. */
export const ASK_MSGS_SHAPE: UIMessage[] = [user('u1', ASK_Q_PUTTS), assistant('a1', [...PUTTS_WORK, text(ASK_A_PUTTS), next(PUTTS_NEXT)])];

/** One read whose rounds are uneven: three points rest on two or three putts. */
export const ASK_MSGS_FEW: UIMessage[] = [
  user('u1', ASK_Q_ELI),
  assistant('a1', [
    done('w1', 'Reading Eli’s putts by round', 'Read Eli’s putts by round', '7 rounds', 'e1', 'get_player_trend'),
    ev('w1', 'e1', ASK_EV_FEW_PUTTS, 'get_player_trend'),
    text(ASK_A_ELI),
    next([{ label: 'Compare Eli with the team', prompt: 'Compare Eli Brandt with the team from 4 to 6 feet' }]),
  ]),
];

/** Every chart kind with one mark that rests on too few to read: bars, a ranking, strokes gained on rows and on the hole, a stat card's bands, a table of players. */
const who = (id: string, label: string, kind: 'player' | 'team' = 'player') => ({ kind, id, label });
const m = (over: object) => ({ unit: 'percent', value: null, ...WINDOW, sample_size: 0, sample_unit: 'attempts', coverage: 'complete', coverage_note: null, source: 'shots', method: 'share', denominator: null, benchmark: null, direction: 'higher_better', ...over });
const read = (summary: string, measurements: object[], series: object[] = []): ToolEnvelope => ({ summary, measurements, series, coverage: 'complete', coverage_note: null, as_of: WINDOW.as_of }) as unknown as ToolEnvelope;
const bands = (label: string, points: Array<[string, number, number, number?]>, extra: object = {}) => ({ ...FEW_PUTTS, metric_label: label, entity: who('team-1', 'Finley University', 'team'), points: points.map(([bucket, value, sample_size, reference]) => ({ at: '2026-09-29', bucket, value, sample_size, ...(reference === undefined ? {} : { reference }) })), ...extra });
const FEW_KINDS: Array<[string, ToolEnvelope]> = [
  ['k1', read('Make rate by distance', [], [bands('Make rate by distance', [['3 to 6 ft', 68, 41], ['6 to 10 ft', 44, 25], ['10 to 15 ft', 25, 12], ['Over 40 ft', 0, 3]])])],
  ['k2', read('Up and down', [['p-jonah', 'Jonah Okafor', 47, 17], ['p-eli', 'Eli Brandt', 41, 22], ['p-sofia', 'Sofia Alvarez', 100, 2], ['p-theo', 'Theo Marchetti', 36, 11]].map(([id, name, value, n]) => m({ metric_id: 'scrambling', metric_label: 'Up and down', entity: who(String(id), String(name)), value, sample_size: n, denominator: n })))],
  ['k3', read('Strokes gained by part of the game', [['sg_off_tee', 'Strokes gained: off the tee', 0.2], ['sg_approach', 'Strokes gained: approach', -0.9], ['sg_around', 'Strokes gained: around the green', 0.1], ['sg_putting', 'Strokes gained: putting', -0.3]].map(([id, label, value], i) => m({ metric_id: id, metric_label: label, entity: who('p-theo', 'Theo Marchetti'), unit: 'strokes', value, sample_size: i === 1 || i === 0 ? 2 : 8, sample_unit: 'rounds' })))],
  ['k4', read('Strokes gained putting, the team', [m({ metric_id: 'sg_putting', metric_label: 'Strokes gained putting', entity: who('team-1', 'Finley University', 'team'), unit: 'strokes', value: 0.31, sample_size: 12, sample_unit: 'rounds' })], [bands('Make rate by distance', [['3-6 ft', 71, 41, 78], ['6-10 ft', 48, 25, 44], ['10-20 ft', 0, 4, 20]], { reference_label: 'Team average before Monday' })])],
  ['k5', read('Two players side by side', [['p-jonah', 'Jonah Okafor', 47, 17, 61, 18], ['p-sofia', 'Sofia Alvarez', 100, 2, 72, 18]].flatMap(([id, name, v1, n1, v2, n2]) => [m({ metric_id: 'scrambling', metric_label: 'Up and down', entity: who(String(id), String(name)), value: v1, sample_size: n1, denominator: n1 }), m({ metric_id: 'gir_pct', metric_label: 'Greens hit', entity: who(String(id), String(name)), value: v2, sample_size: n2, sample_unit: 'holes', denominator: n2 })]))],
];
export const ASK_MSGS_FEW_KINDS: UIMessage[] = [
  user('u1', 'Show me everything short'),
  assistant('a1', [...FEW_KINDS.map(([id, envelope]) => ({ type: 'data-evidence', id: `evidence-${id}`, data: { tool: 'get_team_stats', envelope } })), text('Here is what the short game looks like, thin samples included.')]),
];

/** The wait, all of it still: the first read's figures are up, two steps are done, one is running, and the model has just said what it is thinking about. */
export const ASK_MSGS_WAITING: UIMessage[] = [
  user('u1', ASK_Q_PUTTS),
  assistant('a1', [...PUTTS_WORK.slice(0, 4), { type: 'data-progress', id: 'w3', data: { label: 'Finding who the misses come from', tool: 'get_team_metric_ranking', state: 'active', kind: 'find', subjects: [], count: { n: 5, unit: 'players', more: true } } }]),
];
export const ASK_MSGS_TITLED: UIMessage[] = [
  user('u1', ASK_Q_PUTTS),
  assistant('a1', [
    ...PUTTS_WORK.map((p, i) => (p.type === 'data-progress' ? { ...p, data: { ...p.data, seq: i + 1 } } : p)),
    { type: 'data-progress', id: 'thinking-title', data: { label: 'Weighing whether slope or pace explains Jonah’s misses before saying what to practise', tool: 'note', state: 'done', done: '', seq: 40 } },
  ]),
];

/** A read that did not come back and one that found nothing, beside one that did. */
export const ASK_MSGS_MIXED: UIMessage[] = [
  user('u1', ASK_Q_JONAH),
  assistant('a1', [
    done('w1', 'Reading Jonah’s strokes gained', 'Read Jonah’s strokes gained', '8 rounds', 'e1', 'get_player_stats'),
    ev('w1', 'e1', ASK_EV_JONAH_SG, 'get_player_stats'),
    done('w2', 'Reading his last 7 rounds', 'Read his last 7 rounds', '7 rounds', 'e2', 'get_player_trend'),
    ev('w2', 'e2', ASK_EV_JONAH_TREND, 'get_player_trend'),
    { type: 'data-progress', id: 'w3', data: { label: 'Reading practice reviews', tool: 'get_practice', state: 'failed', evidence_ref: 'e3' } },
    ev('w3', 'e3', ASK_EV_FAILED, 'get_practice'),
    done('w4', 'Checking the CoachHelm board', 'Checked the CoachHelm board', 'Nothing open', 'e4', 'get_player_insights'),
    ev('w4', 'e4', ASK_EV_EMPTY, 'get_player_insights'),
    done('w5', 'Reading the roster', 'Read the roster', '12 active players', 'e5', 'get_team_stats'),
    ev('w5', 'e5', ASK_EV_ROSTER_COUNT, 'get_team_stats'),
    text(ASK_A_JONAH),
  ]),
];

/** One player's score to par over a short run and a long one: the trend card at both ends of what it is asked to draw. */
const toPar = (n: number): ToolEnvelope => {
  const values = [6, 4, 7, 3, 5, 2, 4, 8, 3, 1, 4, 2, 0, 3, 5, 1, 2, -1, 1, 0].slice(0, n);
  const at = (i: number) => new Date(Date.UTC(2026, 8, 27 - (n - 1 - i) * 3)).toISOString().slice(0, 10);
  const points = values.map((value, i) => ({ at: at(i), value, bucket: null, sample_size: 18 }));
  const avg = values.reduce((t, v) => t + v, 0) / n;
  const series = { ...FEW_PUTTS, metric_id: 'score_to_par', metric_label: 'Score to par', entity: { kind: 'player', id: 'p-jonah', label: 'Jonah Okafor' }, unit: 'strokes', points, window_start: at(0), window_end: at(n - 1), source: 'rounds', method: 'score to par by round', direction: 'lower_better' };
  return { summary: `Jonah Okafor, score to par by round, average +${Math.round(avg * 10) / 10}`, measurements: [], series: [series], coverage: 'complete', coverage_note: null, as_of: WINDOW.as_of } as unknown as ToolEnvelope;
};
const trendTurn = (n: number): UIMessage[] => [
  user('u1', `How have Jonah’s last ${n} rounds gone?`),
  assistant('a1', [
    done('w1', 'Reading his rounds', 'Read his rounds', `${n} rounds`, 'e1', 'get_player_trend'),
    ev('w1', 'e1', toPar(n), 'get_player_trend'),
    text(n < 5 ? 'Three rounds is too short a run to call a trend. [e1]' : 'He is scoring better than he was in August. [e1]'),
  ]),
];

/**
 * A stat Ask works out itself (`work_out_stat`), in the shapes the tool returns (src/clubhouse/__tests__/coachhelm-worked-stat.test.ts):
 * the card says how it was counted, because no screen defines it. One figure, a ranking, bars over bands, a line and a table split two ways.
 */
const LONG_PAR_4 = 'The average score to par over holes where par is 4 and hole length is over 440 yards.';
const THREE_PUTT = 'Of the holes where first putt distance is over 30 feet, the share where there was a three-putt or worse.';
type Who = { kind: 'player' | 'team'; id: string; label: string };
const TEAM: Who = { kind: 'team', id: 'preview-team', label: 'Finley University' };
const PLAYERS: Who[] = [['p-eli', 'Eli Brandt'], ['p-sofia', 'Sofia Alvarez'], ['p-jonah', 'Jonah Okafor'], ['p-priya', 'Priya Natarajan'], ['p-theo', 'Theo Marchetti']].map(([id, label]) => ({ kind: 'player', id: id!, label: label! }));
const worked = (o: { name: string; how: string; unit: 'score' | 'percent'; figures: Array<{ who: Who; value: number; n: number; name?: string }>; split?: string[]; rows?: Array<Record<string, unknown>>; points?: Array<{ at?: string; value: number; bucket: string | null; n: number }>; lineOf?: Who }): ToolEnvelope => {
  const id = `worked_${o.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}${o.unit === 'score' ? '_to_par' : ''}`;
  const base = { unit: o.unit, window_start: '2026-09-01', window_end: '2026-09-29', as_of: WINDOW.as_of, coverage: 'complete', coverage_note: null, method: o.how, benchmark: null, direction: o.split?.includes('player') ? 'lower_better' : null };
  return {
    summary: `${o.name}, ${(o.lineOf ?? o.figures[0]?.who ?? TEAM).label}, this season.`,
    measurements: o.figures.map((f) => ({ ...base, denominator: o.unit === 'percent' ? f.n : null, metric_id: id, metric_label: f.name ?? o.name, value: f.value, entity: f.who, sample_size: f.n, sample_unit: 'holes', source: 'holes logged' })),
    series: o.points ? [{ ...base, metric_id: id, metric_label: o.name, entity: o.lineOf ?? TEAM, points: o.points.map((p) => ({ at: p.at ?? '2026-09-29', value: p.value, bucket: p.bucket, sample_size: p.n })), source: 'holes and shots logged' }] : [],
    detail: { kind: 'worked_stat', split_by: o.split ?? [], name: o.name, who: (o.lineOf ?? o.figures[0]?.who ?? TEAM).label, how: o.how, rows: o.rows ?? [], window: 'this season' },
    coverage: 'complete',
    coverage_note: null,
    as_of: WINDOW.as_of,
    window_label: 'this season',
  } as unknown as ToolEnvelope;
};
const BANDS = [{ bucket: '10 feet or less', value: 2, n: 168 }, { bucket: '10 to 30 feet', value: 9, n: 152 }, { bucket: 'Over 30 feet', value: 34, n: 82 }];
const ASK_EV_WORKED = {
  tile: worked({ name: 'Long par 4s', how: LONG_PAR_4, unit: 'score', figures: [{ who: PLAYERS[2]!, value: 0.62, n: 21 }] }),
  rank: worked({ name: 'Long par 4s', how: LONG_PAR_4, unit: 'score', split: ['player'], figures: [{ who: TEAM, value: 0.41, n: 105 }, ...[0.19, 0.29, 0.62, 0.38, 0.57].map((value, i) => ({ who: PLAYERS[i]!, value, n: 21 })).sort((a, b) => a.value - b.value)] }),
  bars: worked({ name: 'Three-putts by first putt', how: 'Of all holes, the share where there was a three-putt or worse. Each band includes its upper end.', unit: 'percent', split: ['first_putt_feet'], figures: [{ who: TEAM, value: 11, n: 402 }, ...BANDS.map((b) => ({ who: TEAM, value: b.value, n: b.n, name: `Three-putts by first putt, ${b.bucket}` }))], points: BANDS }),
  table: worked({
    name: 'Three-putts from long range',
    how: THREE_PUTT,
    unit: 'percent',
    split: ['player', 'nine'],
    figures: [{ who: TEAM, value: 34, n: 56 }],
    rows: PLAYERS.slice(0, 3).flatMap((p, i) => [{ player: p.label, nine: 'front nine', value: [22, 25, 40][i], made: [2, 2, 4][i], holes: [9, 8, 10][i] }, { player: p.label, nine: 'back nine', value: [30, 33, 50][i], made: [3, 3, 5][i], holes: [10, 9, 10][i] }]),
  }),
  line: worked({ name: 'Closing holes', how: 'The average score to par over holes where hole is 16 or later.', unit: 'score', split: ['round'], figures: [{ who: PLAYERS[2]!, value: 0.4, n: 15 }], lineOf: PLAYERS[2]!, points: [0.67, 0.33, 0.67, 0.33, 0].map((value, i) => ({ at: `2026-09-${String(1 + i * 7).padStart(2, '0')}`, value, bucket: null, n: 3 })) }),
};
const WORKED_FROM: Record<keyof typeof ASK_EV_WORKED, string> = { tile: '21 holes', rank: '105 holes', bars: '402 holes', table: '56 holes', line: '15 holes' };
const workedTurn = (key: keyof typeof ASK_EV_WORKED, question: string, answer: string): UIMessage[] => [
  user('u1', question),
  assistant('a1', [
    done('w1', 'Working out the stat', `Worked out ${key === 'line' ? 'closing holes' : key === 'tile' || key === 'rank' ? 'long par 4s' : 'three-putts'}`, WORKED_FROM[key], 'e1', 'work_out_stat'),
    ev('w1', 'e1', ASK_EV_WORKED[key], 'work_out_stat'),
    text(answer),
  ]),
];

/** A player's own question, about their own rounds: the player's Ask with an answer in it (`viewer=player&state=own`). */
const ASK_MSGS_OWN: UIMessage[] = [
  user('u1', 'How are my last 20 rounds trending?'),
  assistant('a1', [
    done('w1', 'Reading your rounds', 'Read your rounds', '20 rounds', 'e1', 'get_player_trend'),
    ev('w1', 'e1', toPar(20), 'get_player_trend'),
    text('You are scoring better than you were in August. [e1] Your last five rounds average about a shot over par, against five over in your first five. [e1]\n\n**This week**\n\n- Keep the approach work Coach Reyes set, 125 to 150 yards.\n- Write down the three holes that cost you most in your next round.'),
  ]),
];
/** Their question on its way. A thinking title is in the messages on purpose: a player's page must not show it. */
const ASK_MSGS_OWN_WAIT: UIMessage[] = [
  user('u1', 'How are my last 20 rounds trending?'),
  assistant('a1', [
    { type: 'data-progress', id: 'w1', data: { label: 'Reading your rounds', tool: 'get_player_trend', state: 'running', seq: 1 } } as unknown as UIMessage['parts'][number],
    { type: 'data-progress', id: 'thinking-title', data: { label: 'A thinking title that must not be on a player’s page', tool: 'note', seq: 9 } } as unknown as UIMessage['parts'][number],
  ]),
];

/** Added to the thread states the preview knows (`PreviewAsk.tsx`). */
export const ASK_ANSWER_STATES: Record<string, { messages: UIMessage[]; busy?: boolean }> = {
  shape: { messages: ASK_MSGS_SHAPE },
  few: { messages: ASK_MSGS_FEW },
  fewkinds: { messages: ASK_MSGS_FEW_KINDS },
  waiting: { messages: ASK_MSGS_WAITING, busy: true },
  titled: { messages: ASK_MSGS_TITLED, busy: true },
  mixed: { messages: ASK_MSGS_MIXED },
  trend3: { messages: trendTurn(3) },
  trend20: { messages: trendTurn(20) },
  worked: { messages: workedTurn('tile', 'How does Jonah score on long par 4s?', 'Long par 4s cost Jonah about six shots every ten he plays. [e1]') },
  workedrank: { messages: workedTurn('rank', 'Who handles our long par 4s best?', 'Eli Brandt plays them best, and Jonah Okafor gives up the most. [e1]') },
  workedbars: { messages: workedTurn('bars', 'Where do our three-putts come from?', 'More than half of them start outside 30 feet. [e1]') },
  workedtable: { messages: workedTurn('table', 'Three-putts from long range, front nine against back?', 'Every one of the three is worse on the back nine. [e1]') },
  workedline: { messages: workedTurn('line', 'Is Jonah finishing rounds better?', 'He is closing better than he was a month ago, on three holes a round. [e1]') },
  own: { messages: ASK_MSGS_OWN },
  ownout: { messages: ASK_MSGS_OWN },
  ownwait: { messages: ASK_MSGS_OWN_WAIT, busy: true },
};
