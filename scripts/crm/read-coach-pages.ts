/**
 * Tries the coach page reader without a database: reads the schools in a file, writes what it found to another, and
 * changes nothing anywhere. Keep both files out of the repo, because they hold real people.
 *
 *   npx tsx scripts/crm/read-coach-pages.ts --in coaches.json --out found.json [--schools names.json] [--missing 20] [--pages folder]
 *
 * `--in` is a list of crm_coaches rows (id, name, title, email, phone, cell_phone, school, division, program,
 * athletics_url, is_archived, source), all of them: which domains are a school's alone, and who has an address already,
 * depends on the others. `--schools`
 * is a list of the ones to read. `--missing` reads so many NCAA members that none of the rows is at. `--pages` keeps
 * every answer, so that a second run over the same schools asks nobody anything.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findChanges } from '../../src/lib/crm/coach-pages/find-changes';
import { groupSchools, isUnderAnotherName, missingSchools } from '../../src/lib/crm/coach-pages/schools';
import { createReader, type PageReader } from '../../src/lib/crm/coach-pages/polite-fetch';
import { readSchool, type CoachOnFile } from '../../src/lib/crm/coach-pages/read-school';

const option = (name: string) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : undefined;
};
const [input, output, names, missing] = [option('--in'), option('--out'), option('--schools'), Number(option('--missing') ?? 0)];
if (!input || !output) throw new Error('Give it --in and --out.');

const coaches = JSON.parse(readFileSync(input, 'utf8')) as CoachOnFile[];
const onFile = groupSchools(coaches);
const wanted = names ? new Set(JSON.parse(readFileSync(names, 'utf8')) as string[]) : null;
const without = missingSchools(onFile);
// Spread over the alphabet and the divisions, not the first so many.
const some = without.filter((_, i) => i % Math.max(1, Math.floor(without.length / Math.max(1, missing))) === 0).slice(0, missing);
console.log(`${onFile.length} schools on file, ${without.length} NCAA members without a coach`);
const schools = [...onFile.filter((school) => !wanted || wanted.has(school.school)), ...some];
const folder = option('--pages');
const readIfThere = (file: string) => {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
};
const web = createReader();
const reader: PageReader = !folder ? web : {
  read: async (url, until) => {
    mkdirSync(folder, { recursive: true });
    const file = join(folder, `${new URL(url).host}-${createHash('sha256').update(url).digest('hex').slice(0, 12)}.json`);
    const kept = readIfThere(file);
    if (kept) return (JSON.parse(kept) as { answer: Awaited<ReturnType<PageReader['read']>> }).answer;
    const answer = await web.read(url, until);
    // Running out of time is about the run, not the page.
    if (!('why' in answer && answer.why === 'no_time')) writeFileSync(file, JSON.stringify({ asked: url, answer }));
    return answer;
  },
};
const AT_ONCE = 16;
const PER_SCHOOL_MS = 240_000;

const results: unknown[] = [];
const waiting = [...schools];
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let school = waiting.shift(); school; school = waiting.shift()) {
    const started = Date.now();
    const read = await readSchool(school, reader, started + PER_SCHOOL_MS);
    const known = school.coaches.length === 0 && isUnderAnotherName(school.school, read, coaches);
    const { changes, checks } = known ? { changes: [], checks: [] } : findChanges(school, read, coaches);
    results.push({
      school: school.school, division: school.division, result: read.result, site: read.site, page: read.page, complete: read.complete, problem: read.problem, directory: read.directory, teams: read.teams, settled: read.settled, underAnotherName: known, seconds: Math.round((Date.now() - started) / 1000),
      onFile: school.coaches.map(({ id, name, title, email, phone, program, is_archived }) => ({ id, name, title, email, phone, program, is_archived })), golf: read.golf, checks, changes,
    });
    console.log(`${String(results.length).padStart(3)}/${schools.length} ${school.school}: ${read.result}, ${read.golf.length} golf, ${changes.length} changes`);
  }
}));
writeFileSync(output, JSON.stringify(results, null, 1));
