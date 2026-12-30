import 'server-only';
import { fillOwnLines, parseVersionBody, type OwnLineRow, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import type { practiceTables } from '@/lib/golf/practice-db';
import { logServerError } from '@/lib/server-error-logger';

type Db = ReturnType<typeof practiceTables>;

const ownBlocks = (body: PlanBodyV2) => body.variants.main.blocks.flatMap((b) => (b.kind === 'own' ? [b] : []));

/** The draft's own work, as rows: what a failed read of the live lines is compared with, so own work never reads as changed on a guess. */
const linesOf = (draft: PlanBodyV2): OwnLineRow[] => ownBlocks(draft).flatMap((b) => Object.entries(b.lines).map(([player_id, line]) => ({ block_id: b.id, player_id, line })));

/**
 * What players have now, ready to compare with the draft: the published version's body with its Own work lines put back
 * (`golf_practice_plan_publish` stores them apart). The builder, the publish and CoachHelm's publish card all read it here, so the
 * coach is shown the change players are told. `body` is null when there is no version to read, and `error` says when that was a failed read.
 */
export async function readLiveVersion(db: Db, planId: string, version: number, draft: PlanBodyV2 | null): Promise<{ body: PlanBodyV2 | null; error: { code?: string; message: string } | null }> {
  const { data, error } = await db.from('golf_practice_plan_versions').select('body').eq('plan_id', planId).eq('version', version).maybeSingle();
  if (error) return { body: null, error };
  const live = parseVersionBody((data as { body?: unknown } | null)?.body);
  return { body: live ? await withLiveLines(db, planId, version, live, draft) : null, error: null };
}

/** A version body already read, with every player's Own work lines put back. Lines that don't read come from `draft`; with no draft they are left off, and the read is logged. */
export async function withLiveLines(db: Db, planId: string, version: number, live: PlanBodyV2, draft: PlanBodyV2 | null): Promise<PlanBodyV2> {
  if (!ownBlocks(live).length) return live;
  const { data: lines, error: linesError } = await db.from('golf_practice_plan_lines').select('block_id, player_id, line').eq('plan_id', planId).eq('version', version);
  if (linesError) await logServerError(`live own work lines read failed: ${linesError.message}`, { action: 'practice.liveVersion', featureArea: 'practice' }, 'warning');
  return fillOwnLines(live, linesError ? (draft ? linesOf(draft) : []) : ((lines ?? []) as OwnLineRow[]));
}
