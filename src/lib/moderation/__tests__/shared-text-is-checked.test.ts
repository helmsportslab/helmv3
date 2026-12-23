/**
 * MSG-C6: every server action here that saves words another person reads must run them past the language filter. The
 * check used to be called by hand in five files, so a file's name, an event's notes, a task and a prospect's notes were
 * never looked at. Add an action to this list when it starts saving text that others read.
 *
 * Not on the list yet, because another lane holds the file (handed over with this change): a repeating event
 * (recurring-events.ts), travel, tournaments, and the names people give themselves (sign-up and Settings).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SAVES_SHARED_TEXT: Record<string, string[]> = {
  'documents.ts': ['createDocumentImpl', 'saveTextDocumentImpl', 'updateDocumentImpl', 'createGolfDocumentImpl'],
  'tasks.ts': ['createTaskImpl', 'createRecurringTaskImpl', 'createTaskTemplateImpl', 'updateTaskTemplateImpl', 'createTaskFromTemplateImpl'],
  'calendar-events.ts': ['createGolfEventImpl', 'updateGolfEventImpl'],
  'recruiting.ts': ['validateRecruitInput', 'createRecruitImpl', 'updateRecruitImpl'],
  'team-management.ts': ['createAnnouncementImpl'],
};

/** The function's own source: from its name to the next function at the top level of the file. */
function bodyOf(file: string, fn: string): string {
  const src = readFileSync(join(process.cwd(), 'src/app/golf/actions', file), 'utf8');
  const start = src.search(new RegExp(`^(?:async )?function ${fn}\\(`, 'm'));
  if (start < 0) throw new Error(`${file} has no ${fn}`);
  const rest = src.slice(start + 1);
  const end = rest.search(/^(?:export )?(?:async )?function /m);
  return end < 0 ? rest : rest.slice(0, end);
}

describe('text other people read goes past the language filter (MSG-C6)', () => {
  for (const [file, fns] of Object.entries(SAVES_SHARED_TEXT)) {
    it.each(fns)(`${file}: %s`, (fn) => {
      expect(bodyOf(file, fn)).toMatch(/(?:anyO|hasO)bjectionableLanguage\(/);
    });
  }
});
