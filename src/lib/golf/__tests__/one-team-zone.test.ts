import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Settings saves a team's time zone in `golf_team_settings`. `golf_teams.timezone` is an older copy that nothing writes, so a
 * reader of it keeps a Pacific team on Eastern time (settings-15, team-hub-31).
 */
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === '__tests__' ? [] : files(join(dir, e.name))) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );

const OLD_COPY = /from\(\s*['"]golf_teams['"]\s*\)\s*\.select\(\s*(['"`])(?:(?!\1)[\s\S])*\btimezone\b/;

/** Two readers other people hold; their one-line change is written up for them. Take a line off when it lands; add none. */
const WAITING = ['src/app/golf/actions/whats-new.ts', 'src/lib/coachhelm/v3/chat/player-context.ts'];

describe('one time zone for a team', () => {
  it('nothing new reads the zone from golf_teams', () => {
    expect(files('src').filter((f) => OLD_COPY.test(readFileSync(f, 'utf8'))).sort()).toEqual(WAITING);
  });
});
