/**
 * ============================================================================
 * CoachHelm chat · visual compositions · the protocol
 * ----------------------------------------------------------------------------
 * The free-form sibling of the fixed `sg_anatomy` scene. The model DESIGNS the
 * visual: which building blocks, in what order, what is emphasised, the title,
 * the one-line takeaway and up to three short notes. It never supplies a value:
 * every number on screen is copied by trusted code (`compile-composition.ts`)
 * from a read this turn, so a composition can be as varied as the question and
 * still never draw a figure nobody measured.
 *
 * The playbook the model composes by lives in the `show_visual` tool
 * description (`agent-tools.ts`) and `docs/architecture/coachhelm-visual-playbook.md`.
 * ========================================================================== */

import { z } from 'zod';
import { inputProblems } from '../input-problems';
import { Measurement, MeasurementSeries } from '../provenance';
import { VisualSpec } from './schema';

export const COMPOSITION_SCHEMA_VERSION = 1;
/** Ask v2's four blocks. A composition that holds none stays version 1, so Fairway and stored rows are unchanged. */
export const COMPOSITION_SCHEMA_V2 = 2;

/** A label the model writes. Drawn as written, so it may not carry a figure. */
const Words = (max: number) => z.string().trim().min(1).max(max);
const Ref = z.string().trim().min(1).max(40);
const MetricId = z.string().trim().min(1).max(60);

/** What a note claims: a figure the visual shows, a pattern across them, or a guess. */
export const NoteKind = z.enum(['measured', 'association', 'hypothesis']);

/**
 * One building block, as the model asks for it. Each names the read(s) it
 * draws from by `evidence_ref`; the optional metric filters pick which of that
 * read's figures to show.
 */
export const CompositionBlockSpec = z.discriminatedUnion('type', [
  /** One figure, set large, with a few words saying what it means. */
  z.object({ type: z.literal('headline'), ref: Ref, metricId: MetricId, label: Words(80).optional() }),
  /** Up to six related figures in one row of cells. */
  z.object({ type: z.literal('kpis'), ref: Ref, metricIds: z.array(MetricId).max(6).optional() }),
  /** One metric over rounds, against the player's average or a real benchmark. */
  z.object({
    type: z.literal('trend'),
    ref: Ref,
    metricId: MetricId.optional(),
    reference: z.enum(['average', 'benchmark', 'none']).default('average'),
  }),
  /** Categories (distance bands) or players on one metric, as bars. */
  z.object({
    type: z.literal('bars'),
    ref: Ref,
    metricId: MetricId.optional(),
    order: z.enum(['best_first', 'as_read']).default('as_read'),
    /** A player id or a band label to emphasise. Ignored when it is not in the data. */
    highlight: z.string().trim().max(60).optional(),
  }),
  /** Signed figures either side of zero — strokes gained by part of the game. */
  z.object({ type: z.literal('split'), refs: z.array(Ref).min(1).max(4), metricIds: z.array(MetricId).max(6).optional() }),
  /** Two to twelve players across the same metrics — a team table. */
  z.object({ type: z.literal('compare'), refs: z.array(Ref).min(1).max(6), metricIds: z.array(MetricId).max(8).optional() }),
  /** A sentence about what the figures show, with no figure in it. */
  z.object({ type: z.literal('note'), kind: NoteKind, text: Words(160) }),
]);
export type CompositionBlockSpec = z.infer<typeof CompositionBlockSpec>;

/** The model's half: the design, and nothing measured. */
export const CompositionSpec = z.object({
  title: Words(90),
  /** The takeaway in one sentence, under the title. */
  lede: Words(160).optional(),
  /** `split` puts figure blocks two-up on a wide screen; a phone always stacks. */
  layout: z.enum(['stack', 'split']).default('stack'),
  blocks: z.array(CompositionBlockSpec).min(1).max(6),
});
export type CompositionSpec = z.infer<typeof CompositionSpec>;

/**
 * The chart grammar (2026-12-11): the model DESIGNS a chart for the question instead of picking one of the fixed blocks, and
 * still supplies no value. It names the reads and metrics, the mark, what runs along the axis (`by`), an optional split into
 * small panels, the order, a reference line, up to three things to highlight and up to three notes pinned to a bar, a dot or
 * a round. The compiler copies every figure from the reads, resolves the reference from what the reads carried, and drops a
 * highlight or a note it cannot place; a note is words with no figure in it.
 */
export const ChartMark = z.enum(['bar', 'dot', 'line', 'diverging']);
export const ChartBy = z.enum(['player', 'metric', 'round', 'band']);
export const ChartReference = z.enum(['none', 'zero', 'team', 'tour']);
export const ChartSpec = z.object({
  type: z.literal('chart'),
  refs: z.array(Ref).min(1).max(6),
  /** Which of the reads' measures to draw; all of one when omitted and the reads hold only one. */
  metricIds: z.array(MetricId).min(1).max(8).optional(),
  mark: ChartMark,
  /** What runs along the axis: players or measures (from the reads' figures), rounds or distance bands (from their series). */
  by: ChartBy,
  /** Small multiples: one panel per player or per measure. */
  split: z.enum(['none', 'player', 'metric']).default('none'),
  sort: z.enum(['best_first', 'worst_first', 'as_read']).default('as_read'),
  /** The line the figures are read against, from the reads: zero, the team average or the Tour. Never a division or level average (owner, 11 Dec 2026). */
  reference: ChartReference.default('none'),
  /** Players (name or id), bands, measures or rounds to set in ink; the rest stay quiet. */
  highlight: z.array(z.string().trim().min(1).max(60)).max(3).default([]),
  /** A few words pinned to one thing on the chart ("starts here", "the Oakmont rounds"). No figures. */
  notes: z.array(z.object({ on: z.string().trim().min(1).max(60), text: Words(70) })).max(3).default([]),
  /** The chart's own head when the composition holds more than one block. No figures. */
  title: Words(80).optional(),
});
export type ChartSpec = z.infer<typeof ChartSpec>;

const ChartRef = z.object({ kind: ChartReference.exclude(['none']), label: z.string(), value: z.number() });
/** A chart as drawn: the design, with the reads' own figures. The browser lays it out; it never computes a figure. */
export const ChartResolved = z.object({
  type: z.literal('chart'),
  mark: ChartMark,
  by: ChartBy,
  split: z.enum(['none', 'player', 'metric']),
  sort: z.enum(['best_first', 'worst_first', 'as_read']),
  title: z.string().nullable(),
  /** The figures (by player or metric) or the series (by round or band) it draws, as the reads returned them. */
  measurements: z.array(Measurement),
  series: z.array(MeasurementSeries),
  /** The reference line for each measure it draws, where the reads carried one. */
  references: z.record(z.string(), ChartRef),
  /** Keys as the chart lays them out: an entity id, a metric id, a band label or a round date. */
  highlight: z.array(z.string()),
  notes: z.array(z.object({ key: z.string(), text: z.string() })),
});
export type ChartBlock = z.infer<typeof ChartResolved>;

/** One shot behind a wedge, as the Miss Compass's drawer lists it (shot-reads.ts `MissShot`). */
export const MissShotResolved = z.object({
  id: z.string(),
  round_id: z.string(),
  hole_id: z.string().nullable(),
  round_date: z.string().nullable(),
  course: z.string().nullable(),
  from_ft: z.number().nullable(),
  left_ft: z.number().nullable(),
  lie_before: z.string().nullable(),
  player: z.string().nullable().optional(),
});
/**
 * The shots behind each wedge, copied by the compiler from the read's `detail.ui_only` (never named by the model), with the
 * read they came from so "Ask about these shots" can name it. Each direction keeps its true `count` beside a list of at most
 * `cap`. Optional: a composition without it (the flag off, or stored before it) parses and draws as it always did.
 */
export const MissShotsResolved = z.object({
  ref: z.string(),
  cap: z.number(),
  directions: z.record(z.string(), z.object({ count: z.number(), shots: z.array(MissShotResolved) })),
});
export type MissShotsBlock = z.infer<typeof MissShotsResolved>;

/** A block as drawn: the design choices plus the figures, copied from the reads. */
const MissPatternResolved = z.object({
  type: z.literal('miss_pattern'),
  total: z.number(),
  no_direction: z.number(),
  inside_15: z.number(),
  inside_25: z.number(),
  wedges: z.array(z.object({ direction: z.string(), count: z.number(), avg_left_ft: z.number().nullable() })),
  shots: MissShotsResolved.optional(),
});
const PuttProfileResolved = z.object({
  type: z.literal('putt_profile'),
  buckets: z.array(z.object({ id: z.string(), label: z.string(), attempts: z.number(), made: z.number(), rate: z.number().nullable(), season_rate: z.number().nullable().optional() })),
});
const SeasonBand = z.object({ mean: z.number(), lo: z.number(), hi: z.number(), n: z.number() }).nullable();
const SeasonCompareResolved = z.object({ type: z.literal('season_compare'), metric: z.string(), this_season: SeasonBand, last_season: SeasonBand, method: z.string() });
const HoleStripResolved = z.object({ type: z.literal('hole_strip'), holes: z.array(z.object({ hole_number: z.number(), to_par: z.number().nullable() })) });
export type MissPatternBlock = z.infer<typeof MissPatternResolved>;
export type PuttProfileBlock = z.infer<typeof PuttProfileResolved>;
export type SeasonCompareBlock = z.infer<typeof SeasonCompareResolved>;
export type HoleStripBlock = z.infer<typeof HoleStripResolved>;

export const ResolvedBlock = z.discriminatedUnion('type', [
  z.object({ type: z.literal('headline'), measurement: Measurement, label: z.string().nullable() }),
  z.object({ type: z.literal('kpis'), measurements: z.array(Measurement).min(1) }),
  z.object({ type: z.literal('trend'), series: MeasurementSeries, reference: z.enum(['average', 'benchmark', 'none']) }),
  z.object({ type: z.literal('bands'), series: MeasurementSeries, highlight: z.string().nullable() }),
  z.object({
    type: z.literal('ranking'),
    measurements: z.array(Measurement).min(2),
    order: z.enum(['best_first', 'as_read']),
    highlight: z.string().nullable(),
  }),
  z.object({ type: z.literal('split'), measurements: z.array(Measurement).min(2) }),
  z.object({ type: z.literal('compare'), measurements: z.array(Measurement).min(2) }),
  z.object({ type: z.literal('note'), kind: NoteKind, text: z.string() }),
  MissPatternResolved,
  PuttProfileResolved,
  SeasonCompareResolved,
  HoleStripResolved,
  ChartResolved,
]);
export type ResolvedBlock = z.infer<typeof ResolvedBlock>;

/** What is stored in the message and drawn: validated, immutable, hashed. */
export const ValidatedComposition = z.object({
  artifactId: z.string(),
  schemaVersion: z.union([z.literal(COMPOSITION_SCHEMA_VERSION), z.literal(COMPOSITION_SCHEMA_V2)]),
  kind: z.literal('compose'),
  title: z.string(),
  lede: z.string().nullable(),
  layout: z.enum(['stack', 'split']),
  blocks: z.array(ResolvedBlock).min(1),
  /** The reads this composition draws in full. The thread hides their generic evidence blocks, and only theirs. */
  evidenceRefs: z.array(z.string()),
  /** Coverage notes of the reads it hides ("2 of 12 rounds have no putts recorded"), so hiding a block never hides a caveat. */
  coverageNotes: z.array(z.string()),
  dataHash: z.string(),
  createdAt: z.string(),
});
export type ValidatedComposition = z.infer<typeof ValidatedComposition>;

/**
 * `show_visual`'s input: one tool, two scenes. A provider tool schema must be a
 * plain object at its root, so the scenes share one object and `kind` says
 * which fields apply; each scene is re-parsed with its own strict schema.
 */
export const ShowVisualInput = VisualSpec.extend({
  kind: z.enum(['sg_anatomy', 'compose']),
  /** sg_anatomy: the reads behind the legs. compose: optional (each block names its own reads). */
  evidenceRefs: z.array(Ref).max(6).default([]),
  lede: CompositionSpec.shape.lede,
  layout: CompositionSpec.shape.layout,
  /** compose only: the building blocks, in order. */
  blocks: z.array(CompositionBlockSpec).max(6).optional(),
});
export type ShowVisualInput = z.infer<typeof ShowVisualInput>;

/** Ask v2's blocks, offered to the model only with `askV2` on: Fairway's tool schema stays what it was. Each is drawn from a read's `detail`, never from the spec. */
const DetailBlockSpec = z.discriminatedUnion('type', [
  z.object({ type: z.literal('miss_pattern'), ref: Ref }),
  z.object({ type: z.literal('putt_profile'), ref: Ref }),
  z.object({ type: z.literal('season_compare'), ref: Ref }),
  z.object({ type: z.literal('hole_strip'), ref: Ref }),
]);
export const CompositionBlockSpecV2 = z.union([CompositionBlockSpec, DetailBlockSpec, ChartSpec]);
export type CompositionBlockSpecV2 = z.infer<typeof CompositionBlockSpecV2>;
/**
 * One block against its own type's schema. The union above answers a bad block with "Invalid input" and nothing else, so the model could not
 * tell what to fix and sent the same block again; this names the field.
 */
export function parseBlockSpec(raw: unknown): { ok: true; block: CompositionBlockSpecV2 } | { ok: false; why: string } {
  const type = (raw as { type?: unknown } | null)?.type;
  const schema = type === 'chart' ? ChartSpec : DetailBlockSpec.options.some((o) => o.shape.type.value === type) ? DetailBlockSpec : CompositionBlockSpec;
  const parsed = schema.safeParse(raw);
  return parsed.success ? { ok: true, block: parsed.data } : { ok: false, why: blockProblem(parsed.error) };
}
export const CompositionSpecV2 = CompositionSpec.extend({ blocks: z.array(CompositionBlockSpecV2).min(1).max(6) });
export const ShowVisualInputV2 = ShowVisualInput.extend({ blocks: z.array(CompositionBlockSpecV2).max(6).optional() });

/** "season_compare: this_season: Expected object, received …": the first schema problem of a block, in one line for a log or the model. */
export function blockProblem(error: z.ZodError): string {
  return inputProblems(error.issues, 1).replace(/^input: /, 'block: ') || 'invalid block';
}

/**
 * A stored composition that fails the whole parse, drawn as far as it can be: every block that is a valid `ResolvedBlock` is
 * kept, in order, and the rest are named in `dropped` (one bad block used to hide the whole visual, silently). Null when the
 * frame itself (title, layout, refs) is not a composition, or no figure block survives.
 */
export function salvageComposition(raw: unknown): { composition: ValidatedComposition | null; dropped: string[] } {
  const whole = ValidatedComposition.safeParse(raw);
  if (whole.success) return { composition: whole.data, dropped: [] };
  const frame = ValidatedComposition.omit({ blocks: true }).safeParse(raw);
  const rawBlocks = (raw as { blocks?: unknown } | null)?.blocks;
  if (!frame.success || !Array.isArray(rawBlocks)) return { composition: null, dropped: [`composition: ${blockProblem(whole.error)}`] };
  const blocks: ResolvedBlock[] = [];
  const dropped: string[] = [];
  rawBlocks.forEach((b, i) => {
    const one = ResolvedBlock.safeParse(b);
    if (one.success) blocks.push(one.data);
    else dropped.push(`block ${i + 1} (${String((b as { type?: unknown } | null)?.type ?? 'unknown')}): ${blockProblem(one.error)}`);
  });
  if (!blocks.some((b) => b.type !== 'note')) return { composition: null, dropped };
  return { composition: { ...frame.data, blocks }, dropped };
}
