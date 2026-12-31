import { describe, expect, it } from 'vitest';
import { hits, ROOT, walk } from './_scan';

/**
 * CONS-26: a page's title is its nav label (Roster, Rounds), and no title ends in a full stop; Home's greeting is
 * "Good morning, Maya". Qualifiers' title against its nav waits on the owner.
 */
describe('page titles (CONS-26)', () => {
  it('no literal title ends in a full stop', () => {
    expect(hits(/<(h1|LargeTitle)[^>]*>[^<{]*\.<\/(h1|LargeTitle)>/, walk(ROOT, /\.tsx$/))).toEqual([]);
  });

  it('Roster and Rounds are titled by their nav labels', () => {
    // A phone section root's title is ui/LargeTitle (owner decision 4), an h1 unless the bar holds the page's heading.
    const titles = hits(/<(h1|LargeTitle)[^>]*>(Roster|Rounds)<\/(h1|LargeTitle)>/, walk(ROOT, /\.tsx$/)).map((h) => h.file).sort();
    expect(titles).toEqual(expect.arrayContaining(['screens/roster/Roster.tsx', 'screens/roster/TeamRoster.tsx']));
    // Rounds' title goes through its masthead (approved design A, 31 Dec 2026). The coach's iPhone page keeps "Rounds" in the
    // bar and names the season in the masthead.
    const heads = hits(/title="Rounds"|const title = .*'Rounds'/, walk(ROOT, /\.tsx$/)).map((h) => h.file);
    expect(heads).toEqual(expect.arrayContaining(['screens/rounds/RoundsLibrary.tsx', 'screens/rounds/TeamRounds.tsx']));
  });
});
