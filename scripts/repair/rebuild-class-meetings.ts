/**
 * Put every team's class meetings back in step with its own term dates and breaks (classes-02).
 *
 * Why: until this fix, class times were written from fixed term windows, so classes already on a calendar run through
 * holidays and past the last day of classes. Saving a term or a break now rebuilds them; this does the same once for the
 * teams that saved theirs before. Only meetings from today on change. Teams with no saved term or break are left alone.
 *
 * It prints team ids and counts, never names. Run it on a local copy first, then on real data only with Nick's yes.
 *
 * Usage (a dry run unless you pass --apply; production also needs --allow-prod to write):
 *   DOTENV_CONFIG_PATH=.env.local npx tsx -r dotenv/config scripts/repair/rebuild-class-meetings.ts
 *   Pass --team=<uuid> to scope to one team.
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/types/database';
import { heldTable } from '../../src/lib/supabase/held-table';
import { rebuildTeamClassMeetings } from '../../src/lib/golf/class-calendar-rebuild';
import { helpOnly } from '../lib/cli-guard.mjs';
import { assertSafeTarget } from '../lib/prod-target-guard.mjs';

helpOnly({
  name: 'scripts/repair/rebuild-class-meetings.ts',
  summary: 'Put class meetings, from today on, back in step with each team’s saved term dates and breaks.',
  guard: 'dry run by default; --apply writes; production also needs --allow-prod',
  secrets: 'SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_URL',
});

async function main() {
  const dryRun = !process.argv.includes('--apply');
  const only = process.argv.find((a) => a.startsWith('--team='))?.slice('--team='.length);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  assertSafeTarget({ url, allowProd: process.argv.includes('--allow-prod'), scriptName: 'rebuild-class-meetings', deletes: ['golf_events (class meetings only)'], dryRun });
  const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', { auth: { persistSession: false } });

  const [terms, breaks] = await Promise.all([
    heldTable(admin, 'golf_team_terms').select('team_id'),
    heldTable(admin, 'golf_class_exceptions').select('team_id').is('player_id', null).eq('kind', 'off'),
  ]);
  const failed = terms.error ?? breaks.error;
  if (failed) throw new Error(`could not list teams: ${failed.message}`);
  const rows = [...(terms.data ?? []), ...(breaks.data ?? [])] as unknown as Array<{ team_id: string }>;
  const teams = [...new Set(rows.map((r) => r.team_id))].filter((id) => !only || id === only).sort();

  let behind = 0;
  for (const teamId of teams) {
    try {
      const n = await rebuildTeamClassMeetings(admin, teamId, { dryRun });
      console.log(`${teamId}: ${dryRun ? 'would add' : 'added'} ${n.added}, ${dryRun ? 'move' : 'moved'} ${n.moved}, ${dryRun ? 'take off' : 'took off'} ${n.removed}`);
    } catch (error) {
      behind += 1;
      console.error(`${teamId}: failed, ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  console.log(`${teams.length} teams with a saved term or break, ${behind} failed${dryRun ? '. Dry run: nothing was written.' : '.'}`);
  if (behind) process.exitCode = 1;
}

main().catch((error) => {
  console.error('rebuild-class-meetings failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
