import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Medal, Target, Trophy } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { CH_NAV_COACH, CH_NAV_PLAYER, CH_NAV_PRACTICE, CH_NAV_TOURNAMENTS, CH_SECTION_ICON, navFor } from '../shell/nav';
import { ROOT, walk } from './_scan';

/**
 * #2905 (UI Constitution Art. VI, "One icon family"): a nav item and the page it opens draw the same glyph, and no glyph
 * stands for two sections. Tournaments are the trophy, Qualifiers the medal, Practice the target. A screen of one of these
 * sections may not import another section's glyph from lucide; it takes its own from CH_SECTION_ICON.
 */

/** Each section's own folders, and the lucide name of its glyph. */
const SECTIONS = {
  qualifiers: { glyph: 'Medal', dirs: ['screens/qualifiers'] },
  tournaments: { glyph: 'Trophy', dirs: ['screens/tournaments'] },
  practice: { glyph: 'Target', dirs: ['screens/practice', 'screens/coachhelm/plan'] },
  hub: { glyph: 'ClipboardList', dirs: ['screens/hub'] },
} as const;

/** The names a file imports from lucide-react. */
function lucideNames(file: string): string[] {
  const src = readFileSync(file, 'utf8');
  return [...src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'lucide-react'/g)].flatMap((m) =>
    m[1]!
      .split(',')
      .map((n) => n.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]!)
      .filter(Boolean),
  );
}

describe('one glyph per section (#2905)', () => {
  it('draws Tournaments as the trophy, Qualifiers as the medal and Practice as the target, in the nav', () => {
    expect(CH_SECTION_ICON.tournaments).toBe(Trophy);
    expect(CH_SECTION_ICON.qualifiers).toBe(Medal);
    expect(CH_SECTION_ICON.practice).toBe(Target);
    expect(CH_NAV_TOURNAMENTS.icon).toBe(Trophy);
    expect(CH_NAV_PRACTICE.icon).toBe(Target);
    for (const nav of [CH_NAV_COACH, CH_NAV_PLAYER]) expect(nav.find((i) => i.id === 'qualifiers')?.icon).toBe(Medal);
  });

  it('gives no two nav sections the same glyph', () => {
    for (const role of ['coach', 'player'] as const) {
      const nav = navFor(role);
      const seen = new Map<unknown, string>();
      for (const item of nav) {
        const other = seen.get(item.icon);
        expect(other, `${role}: ${item.id} shares its glyph with ${other}`).toBeUndefined();
        seen.set(item.icon, item.id);
      }
    }
  });

  it("keeps each section's screens off another section's glyph", () => {
    const wrong: string[] = [];
    for (const [id, { dirs }] of Object.entries(SECTIONS)) {
      const others = Object.entries(SECTIONS)
        .filter(([o]) => o !== id)
        .map(([, s]) => s.glyph as string);
      for (const dir of dirs) {
        for (const file of walk(join(ROOT, dir), /\.tsx?$/)) {
          for (const name of lucideNames(file)) if (others.includes(name)) wrong.push(`${relative(ROOT, file)} imports ${name}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
