'use server';

/**
 * What schools use: the products, the proof, and what Nick was told. Research comes in through `importResearch` only;
 * what a person decided is kept apart from it and always wins (see 20261223040000_crm_competitors.sql).
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { readResearchFile } from '@/lib/crm/competitor-file';
import {
  liveOn, type AnswerWord, type Competitors, type Exactness, type FoundWord, type ProductKind, type Proof, type SchoolAnswer, type SchoolName, type Team, type UseWord,
} from '@/lib/crm/competitors';
import { readProfile, type ProductProfile } from '@/lib/crm/product-profile';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { schoolKey } from '@/lib/crm/school-key';
import { logServerException } from '@/lib/server-error-logger';
import { createAdminClient } from '@/lib/supabase/admin';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';

type Admin = ReturnType<typeof createAdminClient>;
type Page<T> = Parameters<typeof fetchAllRowsResult<T>>[0];

/** Null when it worked, or words for the screen. A thrown message never reaches it in production. */
type Outcome = { error: string | null };

const CRM_REVALIDATE_PATH = '/golf/admin/crm';
const NOT_SAVED = 'That didn’t save. Please try again.';

async function log(error: unknown, action: string) {
  await logServerException(error, { action: `crm_competitors.${action}`, source: 'server_action', sport: 'golf', featureArea: 'crm' });
}

/** Every row, or an error: half a list would read as "nothing found". */
async function all<T>(page: Page<T>, what: string): Promise<T[]> {
  const { data, error } = await fetchAllRowsResult<T>(page);
  if (error) throw new Error(`${what} couldn’t be read: ${error.message}`);
  return data ?? [];
}

async function namesOf(admin: Admin): Promise<SchoolName[]> {
  const rows = await all((from, to) => admin.from('crm_school_names').select('found_key, found_name, school_name').order('found_key').range(from, to), 'The matched schools');
  return rows.map((r) => ({ foundKey: r.found_key, foundName: r.found_name, school: r.school_name }));
}

/** Every product, and one row for each school and product that has proof or an answer. */
export async function getCompetitors(): Promise<Competitors> {
  await requireAdmin();
  try {
    const admin = createAdminClient();
    const [products, uses, names] = await Promise.all([
      all((from, to) => admin.from('crm_competitors').select('id, name, short_name, company, kind, closeness, price_line, in_latest').order('id').range(from, to), 'The products'),
      all((from, to) => admin.from('v_crm_school_uses').select('*').order('school_key').order('competitor_id').range(from, to), 'What schools use'),
      namesOf(admin),
    ]);
    return {
      products: products.map((p) => ({
        id: p.id, name: p.name, shortName: p.short_name, company: p.company, kind: p.kind as ProductKind, closeness: p.closeness, price: p.price_line, inLatest: p.in_latest,
      })),
      uses: uses.map((u) => ({
        schoolKey: u.school_key!,
        school: u.school!,
        productId: u.competitor_id!,
        word: u.word as UseWord,
        foundWord: u.found_word as FoundWord | null,
        answer: u.answer as AnswerWord | null,
        answeredAt: u.answered_at,
        answerProgram: u.answer_program as Team | null,
        programs: u.programs ?? [],
        surePrograms: u.sure_programs ?? [],
        proofs: u.proofs ?? 0,
        newestOn: u.newest_on,
        newestExact: (u.newest_exact ?? 'day') as Exactness,
        newestFoundAt: u.newest_found_at,
        inLatest: u.in_latest ?? true,
      })),
      names,
    };
  } catch (error) {
    await log(error, 'get');
    throw error;
  }
}

export async function getProductProfile(productId: string): Promise<ProductProfile> {
  await requireAdmin();
  try {
    const { data, error } = await createAdminClient().from('crm_competitors').select('company, profile').eq('id', productId).single();
    if (error) throw new Error(`The product couldn’t be read: ${error.message}`);
    return readProfile(data.company, data.profile);
  } catch (error) {
    await log(error, 'profile');
    throw error;
  }
}

/** Matches a name whatever its case and spaces, and a few others that the caller sorts out. Has no character PostgREST reads as its own. */
const looseName = (key: string) => key.replace(/[^a-z0-9]+/g, '%');

/** Every proof and every answer about these schools, newest proof first. */
export async function getSchoolProof(schools: string[]): Promise<{ proofs: Proof[]; answers: SchoolAnswer[] }> {
  await requireAdmin();
  try {
    const admin = createAdminClient();
    const names = await namesOf(admin);
    const to = new Map(names.map((n) => [n.foundKey, n.school === null ? null : schoolKey(n.school)]));
    const wanted = new Set(schools.map((s) => to.get(schoolKey(s)) ?? schoolKey(s)));
    // Proof keeps the name it was found under, so the other spellings of these schools are asked for too.
    const spellings = new Set([...wanted, ...names.filter((n) => n.school !== null && wanted.has(schoolKey(n.school))).map((n) => n.foundKey)]);

    const [found, answers] = await Promise.all([
      Promise.all(chunkIds([...spellings], 50).map((keys) => all((from, until) => admin
        .from('crm_school_evidence')
        .select('id, competitor_id, school_name, program, summary, evidence_type, evidence_on, evidence_exact, evidence_date_text, source_url, page_opened, in_latest')
        .ilikeAnyOf('school_name', keys.map(looseName))
        .order('id')
        .range(from, until), 'The proof'))),
      Promise.all(chunkIds([...wanted], 50).map((keys) => all((from, until) => admin
        .from('crm_school_answers')
        .select('competitor_id, school_key, answer, program, said, came_from, answered_at')
        .in('school_key', keys)
        .order('id')
        .range(from, until), 'What you were told'))),
    ]);

    const proofs = new Map<string, Proof>();
    for (const row of found.flat()) {
      const key = schoolKey(row.school_name);
      const at = to.has(key) ? to.get(key) : key;
      if (!at || !wanted.has(at)) continue;
      const live = row.evidence_on ? null : liveOn(row.evidence_date_text);
      proofs.set(row.id, {
        id: row.id,
        productId: row.competitor_id,
        schoolKey: at,
        program: row.program,
        summary: row.summary,
        type: row.evidence_type,
        on: row.evidence_on ?? live,
        exact: live ? 'live' : (row.evidence_exact as Exactness | null),
        url: row.source_url,
        pageOpened: row.page_opened,
        inLatest: row.in_latest,
      });
    }
    return {
      proofs: [...proofs.values()].sort((a, b) => (b.on ?? '').localeCompare(a.on ?? '') || a.id.localeCompare(b.id)),
      answers: answers.flat().map((a) => ({
        productId: a.competitor_id,
        schoolKey: a.school_key,
        answer: a.answer as AnswerWord,
        program: a.program as Team | null,
        said: a.said,
        cameFrom: a.came_from as SchoolAnswer['cameFrom'],
        answeredAt: a.answered_at,
      })),
    };
  } catch (error) {
    await log(error, 'proof');
    throw error;
  }
}

/** The school a name stands for, when he said it is another one's spelling. */
async function realSchool(admin: Admin, school: string): Promise<string> {
  const { data, error } = await admin.from('crm_school_names').select('school_name').eq('found_key', schoolKey(school)).maybeSingle();
  if (error) throw new Error(`The matched schools couldn’t be read: ${error.message}`);
  return data?.school_name ?? school;
}

const school = z.string().trim().min(1).max(300);
const answerInput = z.object({
  school,
  productId: z.string().min(1),
  answer: z.enum(['uses', 'stopped', 'never']),
  program: z.enum(['mens', 'womens', 'both']).nullish(),
  said: z.string().trim().max(2000).nullish(),
  cameFrom: z.enum(['coach', 'check', 'deal']),
  coachId: z.uuid().nullish(),
});
export type AnswerInput = z.infer<typeof answerInput>;

/** Runs a write and turns a failure into words for the screen. */
async function save(action: string, write: (admin: Admin) => Promise<void>): Promise<Outcome> {
  try {
    await write(createAdminClient());
    return { error: null };
  } catch (error) {
    await log(error, action);
    return { error: NOT_SAVED };
  }
}

/** What a coach said, or what he decided. One answer for a school and a product: a newer one takes its place. */
export async function saveSchoolAnswer(input: AnswerInput): Promise<Outcome> {
  const { userId } = await requireAdmin();
  const read = answerInput.safeParse(input);
  if (!read.success) return { error: read.error.issues[0]?.path[0] === 'said' ? 'What they said can be 2,000 characters at most.' : NOT_SAVED };
  const answer = read.data;
  return save('answer', async (admin) => {
    const name = await realSchool(admin, answer.school);
    // Marking a coach won or lost asks less than Add does, so it adds to the same answer and doesn't blank it.
    const { data: before, error: unread } = answer.cameFrom !== 'deal' ? { data: null, error: null } : await admin.from('crm_school_answers')
      .select('program, said').eq('school_key', schoolKey(name)).eq('competitor_id', answer.productId).eq('answer', answer.answer).maybeSingle();
    if (unread) throw new Error(`The answer couldn’t be read: ${unread.message}`);
    const program = answer.program ?? null;
    const { error } = await admin.from('crm_school_answers').upsert({
      school_key: schoolKey(name),
      school_name: name,
      competitor_id: answer.productId,
      answer: answer.answer,
      program: before?.program && before.program !== program ? 'both' : program,
      said: answer.said || before?.said || null,
      came_from: answer.cameFrom,
      coach_id: answer.coachId ?? null,
      answered_by: userId,
      answered_at: new Date().toISOString(),
    }, { onConflict: 'school_key,competitor_id' });
    if (error) throw new Error(`The answer didn’t save: ${error.message}`);
    revalidatePath(CRM_REVALIDATE_PATH);
  });
}

/** Research says otherwise, and he stands by his answer: it counts from now. */
export async function keepSchoolAnswer(name: string, productId: string): Promise<Outcome> {
  await requireAdmin();
  return save('keep', async (admin) => {
    const { error } = await admin.from('crm_school_answers').update({ answered_at: new Date().toISOString() })
      .eq('school_key', schoolKey(name)).eq('competitor_id', productId);
    if (error) throw new Error(`The answer didn’t save: ${error.message}`);
    revalidatePath(CRM_REVALIDATE_PATH);
  });
}

/** Takes his answer away, so what research says counts again. */
export async function removeSchoolAnswer(name: string, productId: string): Promise<Outcome> {
  await requireAdmin();
  return save('remove', async (admin) => {
    const { error } = await admin.from('crm_school_answers').delete().eq('school_key', schoolKey(name)).eq('competitor_id', productId);
    if (error) throw new Error(`The answer wasn’t removed: ${error.message}`);
    revalidatePath(CRM_REVALIDATE_PATH);
  });
}

const namesInput = z.array(z.object({ found: school, school: school.nullable() })).min(1).max(20);

/**
 * Says what a name in the research stands for: one of his schools, a school of its own (the same name again), or
 * nothing to do with him (null). It never changes a coach.
 */
export async function saveSchoolNames(input: Array<{ found: string; school: string | null }>): Promise<Outcome> {
  await requireAdmin();
  const read = namesInput.safeParse(input);
  if (!read.success) return { error: NOT_SAVED };
  return save('names', async (admin) => {
    for (const { found, school: chosen } of read.data) {
      const foundKey = schoolKey(found);
      const name = chosen === null ? null : await realSchool(admin, chosen);
      const { error } = await admin.from('crm_school_names').upsert(
        { found_key: foundKey, found_name: found, school_name: name, decided_at: new Date().toISOString() }, { onConflict: 'found_key' });
      if (error) throw new Error(`The school didn’t save: ${error.message}`);
      if (name === null || schoolKey(name) === foundKey) continue;
      await joinSchool(admin, foundKey, name);
    }
    revalidatePath(CRM_REVALIDATE_PATH);
  });
}

/** Names that already stood for the joined school follow it, and so does what he said about it. */
async function joinSchool(admin: Admin, foundKey: string, name: string) {
  const before = (await namesOf(admin)).filter((n) => n.foundKey !== foundKey && n.school !== null && schoolKey(n.school) === foundKey).map((n) => n.foundKey);
  if (before.length > 0) {
    const { error } = await admin.from('crm_school_names').update({ school_name: name }).in('found_key', before);
    if (error) throw new Error(`The other spellings didn’t save: ${error.message}`);
  }
  const { data, error } = await admin.from('crm_school_answers').select('id, school_key, competitor_id').in('school_key', [foundKey, schoolKey(name)]);
  if (error) throw new Error(`The answers couldn’t be read: ${error.message}`);
  const taken = new Set(data.filter((a) => a.school_key !== foundKey).map((a) => a.competitor_id));
  const moving = data.filter((a) => a.school_key === foundKey && !taken.has(a.competitor_id)).map((a) => a.id);
  if (moving.length === 0) return;
  const { error: failed } = await admin.from('crm_school_answers').update({ school_key: schoolKey(name), school_name: name }).in('id', moving);
  if (failed) throw new Error(`The answers didn’t move: ${failed.message}`);
}

/** Takes back what he said about a name, so it is asked again. */
export async function forgetSchoolName(found: string): Promise<Outcome> {
  await requireAdmin();
  return save('forget', async (admin) => {
    const { error } = await admin.from('crm_school_names').delete().eq('found_key', schoolKey(found));
    if (error) throw new Error(`The school didn’t save: ${error.message}`);
    revalidatePath(CRM_REVALIDATE_PATH);
  });
}

const countsOutput = z.object({
  products_new: z.number(), products_gone: z.number(), proofs_in_file: z.number(), proofs_new: z.number(), proofs_changed: z.number(), proofs_gone: z.number(),
});
export type ImportCounts = z.infer<typeof countsOutput>;

/** Counts what a research file would change, and with `apply` saves it: all of it, or none. */
export async function importResearch(form: FormData): Promise<{ counts: ImportCounts; error: null } | { counts: null; error: string }> {
  await requireAdmin();
  const file = form.get('file');
  if (!(file instanceof Blob)) return { counts: null, error: 'Choose the research file first.' };
  try {
    const read = readResearchFile(await file.text());
    if ('error' in read) return { counts: null, error: read.error };
    const { data, error } = await createAdminClient().rpc('import_crm_competitor_research', {
      p_products: read.research.products, p_proofs: read.research.proofs, p_apply: form.get('apply') === 'yes',
    });
    if (error) throw new Error(`The research didn’t load: ${error.message}`);
    return { counts: countsOutput.parse(data), error: null };
  } catch (error) {
    await log(error, 'import');
    return { counts: null, error: 'The research couldn’t be read into the CRM. Nothing was changed.' };
  }
}
