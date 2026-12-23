/** The research file, checked before it reaches the database. Nothing in it is trusted: its words come from the open web. */
import { z } from 'zod';
import { liveOn } from './competitors';

const words = z.string().trim().min(1);
// Postgres has no year 0.
const day = z.iso.date().refine((d) => !d.startsWith('0000'), 'is a date that doesn’t exist');

const product = z.object({
  id: words,
  name: words,
  short_name: words,
  company: z.string().nullable(),
  kind: z.enum(['app', 'office', 'gear', 'board']),
  closeness: z.number().int().min(0).max(5),
  price_line: z.string().nullable(),
  profile: z.record(z.string(), z.json()),
});

const proof = z.object({
  competitor_id: words,
  school_name: words,
  division: z.string().nullable(),
  program: words,
  summary: words,
  evidence_type: z.string().nullable(),
  evidence_on: day.nullable(),
  evidence_exact: z.enum(['day', 'month', 'year']).nullable(),
  // The view turns "live 2026-12-22" into a date, and an impossible one would break it for every school.
  evidence_date_text: z.string().nullable().refine((text) => { const live = liveOn(text); return live === null || day.safeParse(live).success; }, 'has a date that doesn’t exist'),
  status: z.enum(['current', 'unclear', 'past']),
  confidence: z.enum(['high', 'medium', 'low']),
  source_url: words,
  page_opened: z.boolean(),
}).refine((p) => (p.evidence_on === null) === (p.evidence_exact === null), 'needs both a date and how exact it is, or neither');

const file = z.object({
  version: z.literal(1),
  products: z.array(product).min(1),
  proofs: z.array(proof).min(1),
});

export type ResearchFile = z.infer<typeof file>;

/** The file's contents, or what is wrong with it in one sentence. */
export function readResearchFile(text: string): { research: ResearchFile } | { error: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { error: 'This isn’t a research file. Choose the competitor-research.json file.' };
  }
  const read = file.safeParse(json);
  if (!read.success) {
    const issue = read.error.issues[0]!;
    if (issue.path.length === 0) return { error: 'This isn’t a research file. Choose the competitor-research.json file.' };
    const [part, row, field] = issue.path;
    const where = [row === undefined ? null : `row ${Number(row) + 1} of ${String(part)}`, row === undefined ? String(part) : field].filter(Boolean).join(', ');
    return { error: `The file can’t be used. Problem at ${where}: ${issue.message}.` };
  }
  const ids = new Set(read.data.products.map((p) => p.id));
  if (ids.size < read.data.products.length) return { error: 'The file can’t be used. Two products have the same id.' };
  const stray = read.data.proofs.find((p) => !ids.has(p.competitor_id));
  if (stray) return { error: `The file can’t be used. It has proof about “${stray.competitor_id}”, which isn’t one of its products.` };
  return { research: read.data };
}
