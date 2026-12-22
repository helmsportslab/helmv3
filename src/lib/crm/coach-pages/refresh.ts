/** One run of the job: reads the schools that are due and saves what each page says. It changes no coach. */
import { untypedRpc } from '@/lib/coachhelm/v3/standing/refresh-queue';
import type { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRows } from '@/lib/supabase/fetch-all-rows';
import { fromUntyped } from '@/lib/supabase/untyped';
import { describeError } from '@/lib/utils/describe-error';
import { findChanges } from './find-changes';
import type { FoundSite, SiteFrom } from './find-site';
import { createReader, type PageReader } from './polite-fetch';
import { nothing, readSchool, type CoachOnFile, type ReadResult, type SchoolOnFile, type SchoolRead } from './read-school';
import { groupSchools, isUnderAnotherName, missingSchools } from './schools';

type Admin = ReturnType<typeof createAdminClient>;

/** A Sidearm site asks for 30 seconds between pages, so a school with its coaches' own pages takes three minutes. Different sites are read side by side. */
const AT_ONCE = 16;
export const SCHOOLS_A_RUN = 32;
const RUN_MS = 270_000;
const PER_SCHOOL_MS = 240_000;
/** The least a school needs to get anywhere: three pages. */
const LEAST_MS = 100_000;

const DAY = 86_400_000;
/** When to ask again. A site that refused is left alone for a season. */
const DAYS_UNTIL: Readonly<Record<ReadResult, number>> = {
  read: 30, no_coaches: 30, missing: 30, no_site: 60, not_confirmed: 60, robots: 90, refused: 90, unreachable: 3, no_time: 1,
};
/** A member with no golf team seldom starts one. */
const DAYS_UNTIL_GOLF = 180;

export interface SchoolPageRow {
  school_key: string;
  site: string | null;
  site_from: SiteFrom | null;
  due_at: string;
}

/** A site somebody pasted in first, then never tried, then whoever has waited longest. */
export function dueSchools(schools: readonly SchoolOnFile[], pages: readonly SchoolPageRow[], now: number): SchoolOnFile[] {
  const dueAt = new Map(pages.map((page) => [page.school_key, Date.parse(page.due_at)]));
  const pasted = new Set(pages.filter((page) => page.site_from === 'person').map((page) => page.school_key));
  return schools
    .filter((school) => (dueAt.get(school.key) ?? 0) <= now)
    .sort((a, b) => Number(pasted.has(b.key)) - Number(pasted.has(a.key)) || (dueAt.get(a.key) ?? 0) - (dueAt.get(b.key) ?? 0));
}

/** What crm_save_school_read takes. `started`: when the reading began, so that a site typed in meanwhile stays due. */
export function asSaved(school: SchoolOnFile, read: SchoolRead, now: number, everyone: readonly CoachOnFile[], started = now) {
  const isMissing = school.coaches.length === 0;
  const { changes, checks } = isMissing && isUnderAnotherName(school.school, read, everyone) ? { changes: [], checks: [] } : findChanges(school, read, everyone);
  const isOutage = (why: SchoolRead['problem'] | ReadResult) => why === 'no_time' || why === 'unreachable';
  const days = isMissing && (read.result === 'no_coaches' || changes.length === 0) && !isOutage(read.result)
    ? DAYS_UNTIL_GOLF
    // A page that was down is there again tomorrow. One that said no, or is too big, says so again.
    : read.result === 'read' && isOutage(read.problem) ? 1 : DAYS_UNTIL[read.result];
  return {
    key: school.key,
    school: school.school,
    started_at: new Date(started).toISOString(),
    // Only a whole read can show that a suggestion is out of date.
    complete: read.complete,
    // Only a site that turned out to be theirs is kept.
    site: read.result === 'read' ? read.site?.host ?? null : null,
    site_from: read.result === 'read' ? read.site?.from ?? null : null,
    page: read.page ?? (read.site ? `https://${read.site.host}/` : null),
    result: read.result,
    due_at: new Date(now + days * DAY).toISOString(),
    checks: checks.map(({ coachId, ...check }) => ({ coach_id: coachId, ...check })),
    changes: changes.map(({ coachId, oldValue, newValue, ...change }) => ({ coach_id: coachId, old_value: oldValue, new_value: newValue, ...change })),
  };
}

/** The code and what went wrong. Its details can hold a whole row. */
const errorText = ({ code, message }: { code?: string | null; message?: string | null }) => describeError({ code, message });

export interface RefreshOutcome {
  due: number;
  tried: number;
  read: number;
  couldNotRead: number;
  suggestions: number;
  notSaved: number;
}

export async function refreshCoachPages(admin: Admin, { reader = createReader(), now = Date.now }: { reader?: PageReader; now?: () => number } = {}): Promise<RefreshOutcome> {
  const until = now() + RUN_MS;
  const [coaches, pages] = await Promise.all([
    fetchAllRows((from, to) => fromUntyped(admin, 'crm_coaches').select('id, name, title, email, phone, cell_phone, school, conference, division, program, athletics_url, is_archived, source').order('id').range(from, to)) as Promise<CoachOnFile[]>,
    fetchAllRows((from, to) => fromUntyped(admin, 'crm_school_pages').select('school_key, site, site_from, due_at').order('school_key').range(from, to)) as Promise<SchoolPageRow[]>,
  ]);
  const known = new Map(pages.flatMap((page): Array<[string, FoundSite]> => (page.site && page.site_from ? [[page.school_key, { host: page.site, from: page.site_from }]] : [])));
  const onFile = groupSchools(coaches, known);
  const due = dueSchools([...onFile, ...missingSchools(onFile, known)], pages, now());
  const waiting = due.slice(0, SCHOOLS_A_RUN);
  const outcome: RefreshOutcome = { due: due.length, tried: 0, read: 0, couldNotRead: 0, suggestions: 0, notSaved: 0 };
  let lastError = '';
  const save = async (school: SchoolOnFile, read: SchoolRead, started: number): Promise<number | null> => {
    const { data, error } = await untypedRpc(admin)('crm_save_school_read', { p_read: asSaved(school, read, now(), coaches, started) });
    if (!error) return Number(data) || 0;
    lastError = errorText(error);
    return null;
  };

  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (now() + LEAST_MS < until) {
        const school = waiting.shift();
        if (!school) return;
        const started = now();
        outcome.tried += 1;
        // Down as tried before it is: whatever happens next, a school has one turn a day and the others get theirs.
        if ((await save(school, nothing('no_time'), started)) === null) {
          outcome.notSaved += 1;
          continue;
        }
        let read: SchoolRead;
        let saved: number | null;
        try {
          read = await readSchool(school, reader, Math.min(until, started + PER_SCHOOL_MS));
          saved = await save(school, read, started);
        } catch (error) {
          // A page nobody thought of. It is one school's trouble, and the reason goes to the log below.
          console.error('[refresh-coach-pages] a school could not be read', { school: school.key, error: describeError(error).slice(0, 300) });
          read = nothing('unreachable');
          saved = await save(school, read, started);
        }
        if (read.result === 'read') outcome.read += 1;
        else outcome.couldNotRead += 1;
        if (saved === null) outcome.notSaved += 1;
        else outcome.suggestions += saved;
      }
    }),
  );
  // Nothing saved is a broken job. One school that wouldn't save has its next turn tomorrow.
  if (outcome.tried > 0 && outcome.notSaved === outcome.tried) throw new Error(`No school could be saved: ${lastError}`);
  return outcome;
}
