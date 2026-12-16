/**
 * Which database a run reaches, and the production refusal (scripts/lib/production-site-guard.mjs, used exactly as
 * scripts/seed/golf-demo-refresh.ts uses it): production is refused, dry run included, unless HELM_ALLOW_PRODUCTION=1.
 */
import { refuseProduction } from '../../lib/production-site-guard.mjs';
import { resolveProjectRef } from '../../lib/prod-target-guard.mjs';

export const SCRIPT_NAME = 'scripts/seed/golf-review-team.ts';

/** The project ref of the target, after the production refusal. Throws on production unless the override is set. */
export function resolveTarget(supabaseUrl: string | undefined, env: Record<string, string | undefined> = process.env): string {
  if (!supabaseUrl) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set (.env.local).');
  refuseProduction({ what: SCRIPT_NAME, supabaseUrl, env });
  const ref = String(resolveProjectRef(supabaseUrl) ?? '');
  if (!ref) throw new Error(`Cannot read a project ref from NEXT_PUBLIC_SUPABASE_URL (${supabaseUrl}).`);
  return ref;
}
