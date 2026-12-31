import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { boardPlayerCount, boardPlayerWords } from '../data/coachhelm-team-shape';
import { ROOT } from './_scan';

const css = (name: string) => readFileSync(join(ROOT, 'styles', name), 'utf8');

describe('coach desktop polish (owner, 2026-11-05: "it looks sloppy")', () => {
  it('the listed pages take the tight head, with no double rule above the title', () => {
    const shell = css('shell.css');
    // D16 (owner, 19 Nov 2026): no desk head draws the double rule any more, tight or not.
    expect(shell).not.toMatch(/\[data-canopy-head\]::before/);
    for (const file of ['calendar/Calendar', 'calendar/CalendarSkeleton', 'hub/TeamHub', 'hub/HubSkeleton', 'qualifiers/QualifiersList', 'qualifiers/QualifiersSkeleton', 'stats/StatsSkeleton', 'tournaments/parts', 'whats-new/WhatsNew', 'whats-new/WhatsNewSkeleton']) {
      const src = readFileSync(join(ROOT, 'screens', `${file}.tsx`), 'utf8');
      // A head drawn by the one header (dsx-08) asks for the tight canopy through its `tight` prop.
      expect(src, file).toMatch(/data-canopy-head=(?:"tight"|\{phone \? undefined : 'tight'\})|<PageHeader[^>]*\stight[\s=>]/);
      expect(src, file).not.toMatch(/data-canopy-head=(?:""|\{phone \? undefined : ''\})/);
    }
    // Rounds takes its own green masthead, with no canopy head at all (the approved Rounds design A, 31 Dec 2026).
    for (const file of ['rounds/TeamRounds', 'rounds/TeamRoundsSkeleton']) {
      const src = readFileSync(join(ROOT, 'screens', `${file}.tsx`), 'utf8');
      expect(src, file).toMatch(/<RoundsHead\b/);
      expect(src, file).not.toMatch(/data-canopy-head/);
    }
    // Settings takes coach Home's plain head, title 34 with no canopy (the approved screen refresh, 30 Dec 2026).
    for (const file of ['settings/SettingsView', 'settings/SettingsSkeleton']) {
      expect(readFileSync(join(ROOT, 'screens', `${file}.tsx`), 'utf8'), file).toMatch(/<PageHeader[^>]*\slook="home"/);
    }
    expect(readFileSync(join(ROOT, 'screens/stats/StatsTeam.tsx'), 'utf8')).toMatch(/<PageHero\s+tight/);
  });

  it('the Helm key on the desktop bar takes the ghost icon button’s ink, not the green bar’s ivory', () => {
    const src = css('quick-chat.css');
    expect(src).toMatch(/\.ch-qck\.is-desk \.hkey \{[^}]*color: var\(--ch-text-secondary\);/);
    expect(src).toMatch(/\.ch-qck\.is-desk \.hkey \{[^}]*width: 36px;/);
  });

  it('the Team board says whose average its hole figures are', () => {
    const at = (n: number) => ({ team: 1, n });
    expect(boardPlayerCount({ tee: at(1), approach: at(3), short_game: at(2), putting: at(0) } as never)).toBe(3);
    expect(boardPlayerWords(1)).toBe('average of 1 player');
    expect(boardPlayerWords(4)).toBe('average of 4 players');
  });
});
