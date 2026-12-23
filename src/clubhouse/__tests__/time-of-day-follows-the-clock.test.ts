import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * settings-33: Home said 15:30 and Practice said 3:30 PM, because a screen could format a time of day and never ask which clock
 * the person reads. A file that draws one names the clock (`useChClock`, `useChClockText`, or a `ChClock` it is given). Reading an
 * hour as a key (`hourCycle: 'h23'`) is not drawing it.
 *
 * WAITING holds the files that still draw 12 hours for everyone. It only gets shorter: move a file, then take its line out.
 */
const ROOT = join(process.cwd(), 'src/clubhouse');
const DRAWN = ['screens', 'shell', 'ui', 'live'];

const WAITING = new Set([
  'screens/coachhelm/plan/sheet/plan-sheet-model.ts',
  'screens/home/todays-plan-model.ts',
  'screens/practice/NewPlanSheet.tsx',
  'screens/practice/PlanAlerts.tsx',
  'screens/practice/PlanRun.tsx',
  'screens/practice/PlayerPracticeHome.tsx',
  'screens/practice/builder/PlayerPreview.tsx',
  'screens/practice/builder/builder-model.ts',
  'screens/practice/builder/call-sheet-model.ts',
  'screens/practice/new-practice.ts',
  'screens/qualifiers/board-v2/BoardV2Zones.tsx',
  'screens/rounds/TeamRounds.tsx',
  'screens/tournaments/HoleEntry.tsx',
  'screens/tournaments/LiveRound.tsx',
  'screens/tournaments/PlayerEvent.tsx',
  'screens/tournaments/format.ts',
  'shell/menu-data.ts',
  'shell/quick-chat/earlier-today.ts',
  'ui/DraftOffer.tsx',
]);

/** A model that writes 12 hours because the component beside it rewrites the words for the reader's clock. */
const RESTYLED_BY: Readonly<Record<string, string>> = {
  'screens/coachhelm/chat/studio/from.ts': 'screens/coachhelm/chat/studio/components.tsx',
  'screens/home/event-links.ts': 'screens/home/UpNext.tsx',
};

const TIME_OF_DAY = /hour: ?'(?:numeric|2-digit)'|\bformatClock\(|\bformatWallClock\(|toLocaleTimeString\(|timeStyle:/;
const NAMES_THE_CLOCK = /\buseChClock|\brestyleClock\(|\bChClock\b/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === '__tests__') return [];
    const path = join(dir, e.name);
    if (e.isDirectory()) return files(path);
    return /\.tsx?$/.test(e.name) ? [path] : [];
  });
}

const twelveOnly = DRAWN.flatMap((d) => files(join(ROOT, d)))
  .filter((path) => {
    const source = readFileSync(path, 'utf8');
    const draws = source.split('\n').some((line) => TIME_OF_DAY.test(line) && !line.includes("hourCycle: 'h23'"));
    return draws && !NAMES_THE_CLOCK.test(source);
  })
  .map((path) => relative(ROOT, path))
  .sort();

describe('a time of day follows the clock the person chose', () => {
  it('no new screen writes 12 hours for everyone', () => {
    expect(twelveOnly.filter((f) => !WAITING.has(f) && !(f in RESTYLED_BY))).toEqual([]);
  });

  it('a file that has moved is off the waiting list', () => {
    expect([...WAITING].filter((f) => !twelveOnly.includes(f))).toEqual([]);
  });

  it('a model that leaves it to its component has one that does it', () => {
    expect(Object.values(RESTYLED_BY).filter((f) => !NAMES_THE_CLOCK.test(readFileSync(join(ROOT, f), 'utf8')))).toEqual([]);
  });
});
