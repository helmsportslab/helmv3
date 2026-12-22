/**
 * Fills in `{competitor}` on the server, just before an email goes: the one golf app a coach's team is confirmed to use. It is
 * read only when the words ask for it, so every other email goes out whatever state this data is in.
 */
import { competitorToName, type ProductKind, type TeamUse } from './competitors';
import { tagsIn, type Recipient } from './merge-tags';
import { schoolKey } from './school-key';

// Each caller brings its own client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = any;

export const namesCompetitor = (words: { subject: string; body: string }): boolean =>
  tagsIn(`${words.subject}\n${words.body}`).some((t) => t.token === 'competitor');

/** Why an email can't go: it names the app they use, has no words for when that isn't known, and it isn't. */
export const NO_COMPETITOR = 'The email names the app they use, and none is confirmed for their team';
export const lacksCompetitor = (words: { subject: string; body: string }, coach: Pick<Recipient, 'competitor'>): boolean =>
  !coach.competitor && tagsIn(`${words.subject}\n${words.body}`).some((t) => t.token === 'competitor' && !t.otherwise?.trim());

/** The same coaches with their `competitor`. Throws when it can't be read: that is not the same as having none. */
export async function withCompetitor<T extends Pick<Recipient, 'school' | 'program'>>(client: Client, words: { subject: string; body: string }, coaches: readonly T[]): Promise<Array<T & Pick<Recipient, 'competitor'>>> {
  if (!namesCompetitor(words) || coaches.length === 0) return [...coaches];
  const read = async <R>(query: PromiseLike<{ data: R[] | null; error: { message: string } | null }>): Promise<R[]> => {
    const { data, error } = await query;
    if (error || !data) throw new Error(`What their school uses couldn’t be read: ${error?.message ?? 'nothing came back'}.`);
    return data;
  };

  const keys = [...new Set(coaches.map((c) => schoolKey(c.school)).filter(Boolean))];
  const names = await read<{ found_key: string; school_name: string | null }>(client.from('crm_school_names').select('found_key, school_name').in('found_key', keys));
  const joined = new Map(names.flatMap((n) => (n.school_name ? [[n.found_key, schoolKey(n.school_name)] as const] : [])));
  const keyOf = (school: string | null | undefined) => joined.get(schoolKey(school)) ?? schoolKey(school);

  const uses = await read<{ school_key: string; competitor_id: string; word: TeamUse['word']; found_word: TeamUse['foundWord']; programs: string[]; sure_programs: string[]; answer: TeamUse['answer']; answer_program: TeamUse['answerProgram'] }>(
    client.from('v_crm_school_uses').select('school_key, competitor_id, word, found_word, programs, sure_programs, answer, answer_program').in('school_key', [...new Set(keys.map(keyOf))]).eq('word', 'confirmed'));
  const ids = [...new Set(uses.map((u) => u.competitor_id))];
  const products = ids.length === 0 ? [] : await read<{ id: string; kind: ProductKind; short_name: string }>(
    client.from('crm_competitors').select('id, kind, short_name').in('id', ids));
  const byId = new Map(products.map((p) => [p.id, p]));

  return coaches.map((coach) => ({
    ...coach,
    competitor: competitorToName(uses.filter((u) => u.school_key === keyOf(coach.school)).flatMap((u) => {
      const product = byId.get(u.competitor_id);
      return product ? [{ kind: product.kind, shortName: product.short_name, word: u.word, foundWord: u.found_word, programs: u.programs, surePrograms: u.sure_programs, answer: u.answer, answerProgram: u.answer_program }] : [];
    }), coach.program),
  }));
}
