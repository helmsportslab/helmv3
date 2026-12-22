'use server';

/**
 * What the schools' staff pages say that the CRM doesn't (written by the refresh-coach-pages job), and the answers to
 * it. It all runs as the signed-in admin, so the tables' own rules apply.
 */
import { untypedRpc } from '@/lib/coachhelm/v3/standing/refresh-queue';
import type { ChangeKind, NewPerson } from '@/lib/crm/coach-pages/find-changes';
import type { ReadResult } from '@/lib/crm/coach-pages/read-school';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { isSafePushEndpointShape } from '@/lib/security/ssrf';
import { logServerException } from '@/lib/server-error-logger';
import { fetchAllRows } from '@/lib/supabase/fetch-all-rows';
import { createClient } from '@/lib/supabase/server';
import { fromUntyped } from '@/lib/supabase/untyped';

export interface CoachUpdate {
  id: string;
  kind: ChangeKind;
  coach_id: string | null;
  school: string;
  old_value: string | null;
  new_value: string | null;
  /** With a cell, `likely`: no page calls it one. */
  person: NewPerson | { role: string } | { likely: true } | null;
  page_url: string;
  seen_at: string;
}

export interface UnreadSchool {
  school_key: string;
  result: Exclude<ReadResult, 'read'>;
  page_url: string | null;
  tried_at: string;
}

export interface CoachUpdates {
  updates: CoachUpdate[];
  /** Schools (their keys) whose page was read at least once. NCAA members that aren't in the CRM are among them. */
  schoolsRead: string[];
  unread: UnreadSchool[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const log = (error: unknown, action: string) =>
  logServerException(error, { action: `crm_coach_pages.${action}`, source: 'server_action', sport: 'golf', featureArea: 'crm' });

export async function getCoachUpdates(): Promise<CoachUpdates> {
  await requireAdmin();
  try {
    const db = await createClient();
    const [updates, pages] = await Promise.all([
      fetchAllRows((from, to) =>
        fromUntyped(db, 'crm_coach_proposals').select('id, kind, coach_id, school, old_value, new_value, person, page_url, seen_at').eq('status', 'open').order('school').order('id').range(from, to)) as Promise<CoachUpdate[]>,
      fetchAllRows((from, to) =>
        fromUntyped(db, 'crm_school_pages').select('school_key, result, page_url, tried_at, read_at').not('tried_at', 'is', null).order('school_key').range(from, to)) as Promise<Array<UnreadSchool & { read_at: string | null }>>,
    ]);
    return {
      updates,
      schoolsRead: pages.filter((page) => page.read_at).map((page) => page.school_key),
      unread: pages.filter((page) => (page.result as ReadResult | null) && (page.result as ReadResult) !== 'read').map(({ school_key, result, page_url, tried_at }) => ({ school_key, result, page_url, tried_at })),
    };
  } catch (error) {
    await log(error, 'list');
    throw new Error('Could not load the updates', { cause: error });
  }
}

/** One answer of the API holds 1,000 rows at most; the rest would look as if nothing had been saved. */
const AT_ONCE = 500;

/**
 * Approves or skips. `changed` were overtaken: the CRM no longer holds what they were made against, the page has said
 * something else since, or another window decided. Nothing was written for those. `failed` didn't save and can be tried again.
 */
export async function decideCoachUpdates(ids: string[], approve: boolean): Promise<{ done: string[]; changed: string[]; failed: string[] } | { error: string }> {
  await requireAdmin();
  if (ids.length === 0 || ids.length > 5_000 || !ids.every((id) => UUID.test(id))) return { error: 'Nothing was picked.' };
  const answer = { done: [] as string[], changed: [] as string[], failed: [] as string[] };
  const db = await createClient();
  for (let from = 0; from < ids.length; from += AT_ONCE) {
    const some = ids.slice(from, from + AT_ONCE);
    try {
      const { data, error } = await untypedRpc(db)('crm_decide_coach_proposals', { p_ids: some, p_approve: approve });
      // Its details can quote a coach's row, so they stay out of the log.
      if (error) throw new Error([error.code, error.message].filter(Boolean).join(': '));
      const decided = new Map(((data ?? []) as Array<{ proposal_id: string; outcome: string }>).map((row) => [row.proposal_id, row.outcome]));
      for (const id of some) (decided.has(id) && decided.get(id) !== 'changed' ? answer.done : answer.changed).push(id);
    } catch (error) {
      answer.failed.push(...some);
      await log(error, 'decide');
    }
  }
  return answer.failed.length === ids.length ? { error: 'That didn’t save. Try again.' } : answer;
}

/** The athletics site of a school whose own couldn't be found. The next hourly run reads it. */
export async function saveSchoolSite(schoolKey: string, address: string): Promise<{ site: string } | { error: string }> {
  await requireAdmin();
  const wrong = { error: 'Paste the address of the school’s athletics site, such as https://goexample.com.' };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`);
  } catch {
    return wrong;
  }
  url.protocol = 'https:';
  if (url.port || url.username || url.password || !url.hostname.includes('.') || !isSafePushEndpointShape(url.href)) return wrong;
  try {
    const { data, error } = (await fromUntyped(await createClient(), 'crm_school_pages')
      .update({ site: url.hostname, site_from: 'person', page_url: url.href, result: null, due_at: new Date().toISOString() })
      .eq('school_key', schoolKey)
      .select('school_key')) as { data: unknown[] | null; error: { message: string } | null };
    if (error) throw new Error(error.message);
    if (!data?.length) return { error: 'That school isn’t in the CRM any more.' };
    return { site: url.hostname };
  } catch (error) {
    await log(error, 'save-site');
    return { error: 'The site wasn’t saved. Try again.' };
  }
}
