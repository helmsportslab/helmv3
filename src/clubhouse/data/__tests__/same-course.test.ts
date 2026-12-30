import { describe, expect, it } from 'vitest';
import { courseKeyString, groupCourseRounds, parseCourseKey, type ChCourseRoundLite } from '../course-key';
import {
  filterUnderSameCourse,
  joinLine,
  libraryUnderSameCourse,
  likelySameCourse,
  sameCourseGlances,
  sameCourseKey,
  sameCourseOffer,
  underSameCourse,
  type ChCourseNameLine,
} from '../same-course';

/** RND-C23: one course logged under two spellings reads as one course once a coach says so. */
const LIB = '0b3c6a1e-1111-4222-8333-944455556666';
const round = (id: string, name: string | null, courseId: string | null = null, library: string | null = null): ChCourseRoundLite => ({ id, course_id: courseId, course_name: name, course_library_name: library });
const line = (from: string, to: string, toName: string, same = true): ChCourseNameLine => ({ from, fromName: from.slice(2), to, toName, same });
const PINE = line('n-pine', 'n-pine%20hollow', 'Pine Hollow');
const sizes = (rounds: ChCourseRoundLite[]) => [...groupCourseRounds(rounds).values()].map((g) => [courseKeyString(g.key), g.name, g.rounds.map((r) => r.id)]);

describe('rounds under a team’s list of course names', () => {
  const rounds = [round('a', 'Pine'), round('b', 'Pine Hollow'), round('c', 'pine'), round('d', 'Oak')];

  it('two spellings joined by the list give one course group with all rounds', () => {
    expect(sizes(rounds)).toHaveLength(3);
    expect(sizes(underSameCourse(rounds, [PINE]))).toEqual([
      ['n-pine%20hollow', 'Pine Hollow', ['a', 'b', 'c']],
      ['n-oak', 'Oak', ['d']],
    ]);
  });

  it('a typed name joined to a library course joins its rounds, and two typed names meet under it', () => {
    const list = [round('a', 'Finley'), round('b', 'UNC Finley GC', LIB, 'UNC Finley'), round('c', 'Finley Course')];
    const lines = [line('n-finley', LIB, 'UNC Finley'), line('n-finley%20course', LIB, 'UNC Finley')];
    expect(sizes(underSameCourse(list, lines))).toEqual([[LIB, 'UNC Finley', ['a', 'b', 'c']]]);
  });

  it('follows a course that was joined to one that was joined on, and leaves a loop alone', () => {
    const on = line('n-pine%20hollow', 'n-pine%20hollow%20club', 'Pine Hollow Club');
    expect(sameCourseKey('n-pine', [PINE, on])).toBe('n-pine%20hollow%20club');
    const loop = [PINE, line('n-pine%20hollow', 'n-pine', 'Pine')];
    expect(sameCourseKey('n-pine', loop)).toBe('n-pine');
    expect(underSameCourse(rounds, loop)).toBe(rounds);
  });

  it('a pair told apart moves nothing, and neither does an empty list', () => {
    expect(underSameCourse(rounds, [{ ...PINE, same: false }])).toBe(rounds);
    expect(underSameCourse(rounds, [])).toBe(rounds);
  });

  it('leaves the round it was given as it was logged', () => {
    const mine = [round('a', 'Pine')];
    underSameCourse(mine, [PINE]);
    expect(mine[0]!.course_name).toBe('Pine');
  });

  it('a round with no course is in no group either way', () => {
    expect(underSameCourse([round('x', null)], [PINE])[0]!.course_name).toBeNull();
  });
});

describe('what follows the list', () => {
  it('a Stats filter saved with the old name asks for the kept one, once', () => {
    expect(filterUnderSameCourse({ courses: ['Pine', 'Pine Hollow', 'Oak'] }, [PINE]).courses).toEqual(['Pine Hollow', 'Oak']);
    const f = { courses: ['Oak'] };
    expect(filterUnderSameCourse(f, [PINE])).toBe(f);
  });

  it('the Rounds library groups the joined rows and each still reads the name it was logged under', () => {
    const rows = [
      { id: 'a', course: 'Pine', courseId: null, courseRaw: 'pine', courseLibrary: null },
      { id: 'b', course: 'Oak', courseId: null, courseRaw: 'Oak', courseLibrary: null },
    ];
    const out = libraryUnderSameCourse(rows, [PINE]);
    expect(out[0]).toEqual({ id: 'a', course: 'Pine', courseId: null, courseRaw: 'Pine Hollow', courseLibrary: null });
    expect(out[1]).toBe(rows[1]);
  });

  it('round setup finds the joined history under either name', () => {
    const count = (list: ChCourseRoundLite[]) => Object.fromEntries([...groupCourseRounds(list).values()].map((g) => [courseKeyString(g.key), g.rounds.length]));
    expect(sameCourseGlances(count, [round('a', 'Pine'), round('b', 'Pine Hollow')], [PINE])).toEqual({ 'n-pine%20hollow': 2, 'n-pine': 2 });
  });
});

describe('what a coach is asked', () => {
  it.each([
    ['Finley', 'UNC Finley GC', true],
    ['Pine Hollow Golf Club', 'Pine Hollow', true],
    ['Pine Hollow CC', 'pine hollow country club', true],
    ['Pinehurst No. 2', 'Pinehurst No. 4', false],
    ['Pinehurst', 'Pinehurst No. 2', false],
    ['Bethpage', 'Bethpage Black', false],
    ['Finley', 'Oak Hollow', false],
    ['Golf Club', 'Pine Hollow Golf Club', false],
    ['Lakes Course', 'Pine Lakes', false],
  ])('%s and %s: %s', (a, b, likely) => {
    expect(likelySameCourse(a, b)).toBe(likely);
    expect(likelySameCourse(b, a)).toBe(likely);
  });

  const group = (key: string, name: string, n: number) => ({ key: parseCourseKey(key)!, name, rounds: Array.from({ length: n }, (_, i) => i) });

  it('the likeliest other name with the most rounds, never one the coach has answered', () => {
    const here = group('n-pine%20hollow', 'Pine Hollow', 3);
    const groups = [here, group('n-pine%20hollow%20gc', 'Pine Hollow GC', 1), group('n-hollow%20pine', 'Hollow Pine', 2), group('n-oak', 'Oak', 9)];
    expect(sameCourseOffer(here, groups, [])?.name).toBe('Hollow Pine');
    expect(sameCourseOffer(here, groups, [line('n-hollow%20pine', 'n-pine%20hollow', 'Pine Hollow', false)])?.name).toBe('Pine Hollow GC');
  });

  it('never offers one library course as another', () => {
    const here = group(LIB, 'Pine Hollow', 3);
    expect(sameCourseOffer(here, [here, group('1b3c6a1e-1111-4222-8333-944455556666', 'Pine Hollow GC', 1)], [])).toBeNull();
  });

  it('keeps the library course whichever page the coach is on', () => {
    const typed = { key: parseCourseKey('n-finley')!, name: 'Finley' };
    const lib = { key: parseCourseKey(LIB)!, name: 'UNC Finley' };
    const kept = { from: 'n-finley', fromName: 'Finley', to: LIB, toName: 'UNC Finley', same: true };
    expect(joinLine(typed, lib)).toEqual(kept);
    expect(joinLine(lib, typed)).toEqual(kept);
  });
});
