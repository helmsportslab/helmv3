import type { UIMessage } from 'ai';
import type { Measurement, MeasurementSeries, ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import { compileComposition } from '@/lib/coachhelm/v3/chat/visuals/compile-composition';
import { CompositionSpecV2 } from '@/lib/coachhelm/v3/chat/visuals/composition';

/**
 * The chart grammar on the preview (`/clubhouse-preview/coachhelm-ask-charts?chart=…`): eight questions a coach asks, each
 * answered the way the engine would answer it. The reads are fixtures; the chart is the model's design (a `show_visual`
 * spec) compiled by the real compiler, so every figure on screen is copied from a read exactly as it is in Ask. Server
 * only: the compiler is.
 */

const WINDOW = { window_start: '2026-09-01', window_end: '2026-11-30', as_of: '2026-12-10T14:00:00.000Z' };
const P = {
  jonah: { kind: 'player' as const, id: 'p-jonah', label: 'Jonah Okafor' },
  eli: { kind: 'player' as const, id: 'p-eli', label: 'Eli Brandt' },
  sofia: { kind: 'player' as const, id: 'p-sofia', label: 'Sofia Alvarez' },
  theo: { kind: 'player' as const, id: 'p-theo', label: 'Theo Marchetti' },
  priya: { kind: 'player' as const, id: 'p-priya', label: 'Priya Natarajan' },
  ava: { kind: 'player' as const, id: 'p-ava', label: 'Ava Lindqvist' },
};
const TEAM = { kind: 'team' as const, id: 't-varsity', label: 'Varsity' };

function m(entity: Measurement['entity'], metric_id: string, metric_label: string, value: number, over: Partial<Measurement> = {}): Measurement {
  return { metric_id, metric_label, unit: 'score', value, entity, ...WINDOW, sample_size: 9, sample_unit: 'rounds', coverage: 'complete', coverage_note: null, source: 'rounds', method: 'preview', denominator: null, benchmark: null, direction: 'lower_better', ...over };
}
function s(entity: MeasurementSeries['entity'], metric_id: string, metric_label: string, points: Array<[string, number, string | null, number]>, over: Partial<MeasurementSeries> = {}): MeasurementSeries {
  return { metric_id, metric_label, unit: 'score', entity, points: points.map(([at, value, bucket, sample_size]) => ({ at, value, bucket, sample_size })), ...WINDOW, coverage: 'complete', coverage_note: null, source: 'rounds', method: 'preview', benchmark: null, direction: 'lower_better', ...over };
}
const env = (summary: string, over: Partial<ToolEnvelope>): ToolEnvelope => ({ summary, measurements: [], series: [], coverage: 'complete', coverage_note: null, as_of: WINDOW.as_of, ...over });
const teamAvg = (value: number) => [{ kind: 'team' as const, label: 'Team average', value, place_percent: null, place: null, place_of: null, note: null, missing_reason: null }];

const SG = (who: Measurement['entity'], tee: number, app: number, arg: number, putt: number, rounds = 9) =>
  (
    [
      ['sg_tee', 'Strokes gained off the tee', tee],
      ['sg_approach', 'Strokes gained approach', app],
      ['sg_around_green', 'Strokes gained around the green', arg],
      ['sg_putting', 'Strokes gained putting', putt],
    ] as const
  ).map(([id, label, v]) => m(who, id, label, v, { unit: 'strokes', direction: 'higher_better', sample_size: rounds, source: 'stats cache' }));

interface ChartQuestion {
  q: string;
  steps: Array<[string, string]>;
  reads: Record<string, { tool: string; envelope: ToolEnvelope }>;
  lead: string;
  spec: unknown;
  after?: string;
}

/** Eli’s and Theo’s rounds, one read each: drawn over each other, and one panel a player. */
const ELI_AND_THEO: ChartQuestion['reads'] = {
  e1: {
    tool: 'get_rounds',
    envelope: env('Score to par by round for Eli Brandt.', {
      series: [s(P.eli, 'score_to_par', 'Score to par', [['2026-09-08', 5, null, 1], ['2026-09-15', 6, null, 1], ['2026-09-22', 4, null, 1], ['2026-10-06', 3, null, 1], ['2026-10-13', 1, null, 1], ['2026-10-27', 2, null, 1], ['2026-11-03', 0, null, 1], ['2026-11-17', -1, null, 1]])],
    }),
  },
  e2: {
    tool: 'get_rounds',
    envelope: env('Score to par by round for Theo Marchetti.', {
      series: [s(P.theo, 'score_to_par', 'Score to par', [['2026-09-08', 3, null, 1], ['2026-09-22', 4, null, 1], ['2026-10-06', 2, null, 1], ['2026-10-20', 4, null, 1], ['2026-11-03', 3, null, 1], ['2026-11-17', 4, null, 1]])],
    }),
  },
};

/** The eight questions, each designed differently: the point of the grammar is that the chart follows the question. */
export const ASK_CHART_QUESTIONS: Record<string, ChartQuestion> = {
  scorers: {
    q: 'Who’s been our best scorer this fall?',
    steps: [['Reading scoring for the team', 'get_team_stats']],
    reads: {
      e1: {
        tool: 'get_team_stats',
        envelope: env('Scoring average by player, fall season.', {
          measurements: [
            m(P.jonah, 'scoring_average', 'Scoring average', 74.1, { comparisons: teamAvg(74.6) }),
            m(P.eli, 'scoring_average', 'Scoring average', 72.8, { comparisons: teamAvg(74.6) }),
            m(P.sofia, 'scoring_average', 'Scoring average', 73.4, { comparisons: teamAvg(74.6) }),
            m(P.theo, 'scoring_average', 'Scoring average', 75.9, { comparisons: teamAvg(74.6), sample_size: 6 }),
            m(P.priya, 'scoring_average', 'Scoring average', 74.9, { comparisons: teamAvg(74.6) }),
            m(P.ava, 'scoring_average', 'Scoring average', 76.4, { comparisons: teamAvg(74.6), sample_size: 7 }),
          ],
        }),
      },
    },
    lead: 'Eli Brandt has been the best scorer this fall at 72.8 over 9 rounds, with Sofia Alvarez next at 73.4.',
    spec: { kind: 'compose', title: 'Scoring average this fall', blocks: [{ type: 'chart', refs: ['e1'], mark: 'dot', by: 'player', sort: 'best_first', reference: 'team', highlight: ['Eli Brandt'], notes: [{ on: 'Theo Marchetti', text: 'fewer rounds after the wrist' }] }] },
    after: 'Theo’s figure rests on fewer rounds than the rest, so read his place loosely.',
  },
  jonah_sg: {
    q: 'Where is Jonah losing strokes?',
    steps: [['Reading Jonah’s strokes gained', 'get_player_stats']],
    reads: { e1: { tool: 'get_player_stats', envelope: env('Strokes gained for Jonah Okafor, fall season.', { measurements: SG(P.jonah, 0.3, -1.1, 0.2, -0.4) }) } },
    lead: 'Approach is where Jonah gives the most away, 1.1 strokes a round against the baseline; putting costs him another 0.4.',
    spec: { kind: 'compose', title: 'Where Jonah gains and loses strokes', blocks: [{ type: 'chart', refs: ['e1'], mark: 'diverging', by: 'metric', reference: 'zero', highlight: ['sg_approach'], notes: [{ on: 'Strokes gained approach', text: 'most of it from long irons' }] }] },
    after: 'His tee game is carrying him; the work is from the fairway in.',
  },
  eli_trend: {
    q: 'Is Eli scoring better than Theo since his swing change?',
    steps: [
      ['Reading Eli’s rounds', 'get_rounds'],
      ['Reading Theo’s rounds', 'get_rounds'],
    ],
    reads: ELI_AND_THEO,
    lead: 'Yes. Eli has come down from 5 over to 1 under across his last eight rounds, while Theo has stayed between 2 and 4 over.',
    spec: { kind: 'compose', title: 'Score to par, round by round', blocks: [{ type: 'chart', refs: ['e1', 'e2'], mark: 'line', by: 'round', highlight: ['Eli Brandt'], notes: [{ on: 'Oct 6', text: 'swing change' }] }] },
    after: 'Eight rounds is a short run, but every round since the change has been better than every round before it.',
  },
  eli_apart: {
    q: 'Show me Eli and Theo side by side, round by round',
    steps: [
      ['Reading Eli’s rounds', 'get_rounds'],
      ['Reading Theo’s rounds', 'get_rounds'],
    ],
    reads: ELI_AND_THEO,
    lead: 'Eli has come down from 5 over to 1 under across the fall, while Theo has stayed between 2 and 4 over.',
    spec: { kind: 'compose', title: 'Score to par, a player each', blocks: [{ type: 'chart', refs: ['e1', 'e2'], mark: 'line', by: 'round', split: 'player', highlight: ['Eli Brandt'], notes: [{ on: 'Oct 6', text: 'swing change' }] }] },
  },
  putting_bands: {
    q: 'Where are we losing putts by distance?',
    steps: [['Comparing putting by distance', 'get_putting_profile']],
    reads: {
      e1: {
        tool: 'get_putting_profile',
        envelope: env('Make rate by distance for the team, fall season.', {
          series: [
            s(TEAM, 'make_rate', 'Make rate', [['2026-11-30', 97, '0 to 3 ft', 412], ['2026-11-30', 78, '3 to 6 ft', 236], ['2026-11-30', 41, '6 to 10 ft', 188], ['2026-11-30', 22, '10 to 20 ft', 251], ['2026-11-30', 6, '20 ft and over', 174]], { unit: 'percent', direction: 'higher_better', source: 'shots' }),
          ],
        }),
      },
    },
    lead: 'The drop is from 6 to 10 feet: the team makes 41% there, down from 78% at 3 to 6 feet.',
    spec: { kind: 'compose', title: 'Team make rate by distance', blocks: [{ type: 'chart', refs: ['e1'], mark: 'bar', by: 'band', highlight: ['6 to 10 ft'], notes: [{ on: '6 to 10 ft', text: 'the putts that decide a round' }] }] },
  },
  top_four: {
    q: 'How do the top four compare on greens, fairways and scrambling?',
    steps: [['Reading ball-striking for four players', 'get_player_stats']],
    reads: {
      e1: {
        tool: 'get_player_stats',
        envelope: env('Greens, fairways and scrambling for four players, fall season.', {
          measurements: (
            [
              [P.eli, 68, 61, 52],
              [P.sofia, 64, 72, 47],
              [P.jonah, 55, 66, 58],
              [P.priya, 61, 58, 44],
            ] as const
          ).flatMap(([who, gir, fw, scr]) => [
            m(who, 'gir_pct', 'Greens in regulation', gir, { unit: 'percent', direction: 'higher_better', comparisons: teamAvg(59) }),
            m(who, 'fairways_pct', 'Fairways hit', fw, { unit: 'percent', direction: 'higher_better', comparisons: teamAvg(63) }),
            m(who, 'scrambling_pct', 'Scrambling', scr, { unit: 'percent', direction: 'higher_better', comparisons: teamAvg(49) }),
          ]),
        }),
      },
    },
    lead: 'Eli leads on greens at 68%, Sofia on fairways at 72% and Jonah on scrambling at 58%; Priya is behind the team average on all three.',
    spec: { kind: 'compose', title: 'The top four, three ways', blocks: [{ type: 'chart', refs: ['e1'], mark: 'bar', by: 'player', split: 'metric', sort: 'best_first', reference: 'team', highlight: ['Priya Natarajan'] }] },
  },
  starters_sg: {
    q: 'Show me strokes gained by area for the starting four',
    steps: [['Reading strokes gained for four players', 'get_player_stats']],
    reads: {
      e1: {
        tool: 'get_player_stats',
        envelope: env('Strokes gained by area for four players, fall season.', {
          measurements: [...SG(P.eli, 0.6, 0.4, -0.1, 0.3), ...SG(P.sofia, 0.9, -0.2, 0.1, -0.5), ...SG(P.jonah, 0.3, -1.1, 0.2, -0.4), ...SG(P.priya, -0.4, -0.3, 0.5, 0.2)],
        }),
      },
    },
    lead: 'Eli is the only one gaining in three areas. Sofia and Jonah both give strokes back on the greens, and Jonah’s approach is the biggest single loss.',
    spec: { kind: 'compose', title: 'Strokes gained by area', blocks: [{ type: 'chart', refs: ['e1'], mark: 'diverging', by: 'metric', split: 'player', reference: 'zero', highlight: ['sg_putting'], notes: [{ on: 'Jonah Okafor', text: 'approach is the outlier' }] }] },
  },
  jonah_sofia: {
    q: 'How do Jonah and Sofia compare across strokes gained?',
    steps: [['Reading strokes gained for Jonah and Sofia', 'get_player_stats']],
    reads: { e1: { tool: 'get_player_stats', envelope: env('Strokes gained for Jonah Okafor and Sofia Alvarez.', { measurements: [...SG(P.jonah, 0.3, -1.1, 0.2, -0.4), ...SG(P.sofia, 0.9, -0.2, 0.1, -0.5)] }) } },
    lead: 'Sofia is ahead off the tee and on approach; around the green and on the greens they are close.',
    spec: { kind: 'compose', title: 'Jonah and Sofia, area by area', blocks: [{ type: 'chart', refs: ['e1'], mark: 'dot', by: 'metric', reference: 'zero', highlight: ['Sofia Alvarez'], notes: [{ on: 'sg_approach', text: 'the widest gap' }] }] },
  },
};

const user = (text: string) => ({ id: 'u1', role: 'user', parts: [{ type: 'text', text }] }) as unknown as UIMessage;

/** One question's turn: the steps, the reads (each a source under the answer), the lead, the chart and a closing line. */
export function askChartMessages(key: string | undefined): UIMessage[] | null {
  const c = ASK_CHART_QUESTIONS[key ?? 'scorers'];
  if (!c) return null;
  const reads = new Map(Object.entries(c.reads).map(([ref, r]) => [ref, r.envelope] as const));
  const spec = CompositionSpecV2.parse(c.spec);
  const compiled = compileComposition(spec, reads, new Date(WINDOW.as_of));
  if (!compiled.ok) throw new Error(`fixtures-ask-charts ${key}: ${compiled.message} ${compiled.dropped.join('; ')}`);
  const parts: unknown[] = [
    ...c.steps.map(([label, tool], i) => ({ type: 'data-progress', id: `p${i}`, data: { label, tool, state: 'done', done: label } })),
    { type: 'data-progress', id: 'p-visual', data: { label: 'Building the visual', tool: 'show_visual', state: 'done', done: 'Building the visual' } },
    ...Object.entries(c.reads).map(([ref, r]) => ({ type: 'data-evidence', id: `evidence-${ref}`, data: { tool: r.tool, envelope: r.envelope, ref } })),
    { type: 'text', text: c.lead },
    { type: 'data-visual-composition', id: `visual-${compiled.composition.artifactId}`, data: compiled.composition },
    ...(c.after ? [{ type: 'text', text: c.after }] : []),
  ];
  return [user(c.q), { id: 'a1', role: 'assistant', parts } as unknown as UIMessage];
}
