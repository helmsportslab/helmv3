import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GolfSessionProfile } from '@/lib/auth/session';

/**
 * CoachHelm Ask option A (docs/clubhouse/coachhelm-ask/BUILD.md): the one design Ask has, for a coach and a player.
 * The look it replaced is deleted (22 Dec 2026), so no route, preview or test can ask for it. Every rule is scoped to .ch-ask-a (the
 * class Ask always wears), so nothing in the stylesheet reaches another page.
 */

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
const session = vi.hoisted(() => ({ current: null as GolfSessionProfile | null }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => session.current }));
const team = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: team.resolve }));
const gate = vi.hoisted(() => ({ coach: vi.fn() }));
vi.mock('../data/coachhelm', () => ({ emptyCoachHelm: vi.fn(), loadCoachCoachHelm: vi.fn(), loadCoachHelmGate: gate.coach, loadPlayerCoachHelm: vi.fn(), loadPlayerHelmGate: vi.fn() }));
const askRead = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../data/coachhelm-chat', () => ({ loadAskCoachHelm: askRead.load, loadAskPlayer: askRead.load }));
vi.mock('../data/coachhelm-dive', () => ({ loadPlayerDeepDive: vi.fn() }));
vi.mock('../data/coachhelm-profile', () => ({ loadPlayerProfile: vi.fn() }));
vi.mock('../data/coachhelm-standing', () => ({ loadPlayerStanding: vi.fn() }));

import { ClubhouseCoachHelmRoute } from '../routes/coachhelm';
import { Ask } from '../screens/coachhelm/chat/Ask';
import { resolved } from './route-view';

const coach = { coach: { id: 'coach-1', organization_id: 'org-1', onboarding_completed: true }, player: null } as unknown as GolfSessionProfile;
const READY = { status: 'ready', data: { teamName: 'Finley University' } };

async function askElement(): Promise<ReactElement<{ look?: string; load: { status: string } }>> {
  const el = (await resolved(await ClubhouseCoachHelmRoute({ view: 'ask' }))) as ReactElement<{ look?: string; load: { status: string } }>;
  expect(el.type).toBe(Ask);
  return el;
}

beforeEach(() => {
  session.current = coach;
  team.resolve.mockResolvedValue({ role: 'coach', teamId: 'team-c', coachId: 'coach-1' });
  gate.coach.mockResolvedValue({ status: 'on' });
  askRead.load.mockReset();
  askRead.load.mockResolvedValue(READY);
});

describe('the coach’s Ask is option A', () => {
  it('Ask gets look "a" with the read', async () => {
    const el = await askElement();
    expect(el.props).toEqual({ load: READY });
  });

  it('the gate lookup failed: the did-not-load page wears option A too', async () => {
    gate.coach.mockResolvedValue({ status: 'failed' });
    const el = await askElement();
    expect(el.props).toEqual({ load: { status: 'failed' } });
    expect(askRead.load).not.toHaveBeenCalled();
  });

  // 21 Dec 2026: this pinned "a player's Ask never gets option A", from when the design was the coach's alone. The player's page now
  // wears the same look, and what a player may see is held where it is drawn: ask-a-home.test.tsx (no teammate, finding, digest or
  // chat on the home, even when the data holds them) and ask-a-player.test.tsx (the thread).
  it('a player’s Ask is option A too, with the player’s own read', async () => {
    session.current = { coach: null, player: { id: 'player-1', onboarding_completed: true } } as unknown as GolfSessionProfile;
    team.resolve.mockResolvedValue({ role: 'player', teamId: 'team-p', playerId: 'player-1' });
    const el = (await resolved(await ClubhouseCoachHelmRoute({ view: 'ask' }))) as ReactElement<{ look?: string; load: unknown }>;
    expect(el.type).toBe(Ask);
    expect(el.props).toEqual({ load: READY });
  });
});

describe('option A cannot reach today’s page', () => {
  const styles = join(__dirname, '../styles');
  const css = readFileSync(join(styles, 'coachhelm-ask-a.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('every rule in coachhelm-ask-a.css is scoped to option A’s Ask: inside .ch-ask-a, or the shell only while it is on screen (:has)', () => {
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1]!.split(',').map((s) => s.trim())).filter((s) => s && !s.startsWith('@media') && !s.startsWith('@container') && !s.startsWith('(max-height'));
    expect(selectors.length).toBeGreaterThan(5);
    for (const s of selectors) expect(s, s).toMatch(/^(\.ch-ask\.ch-ask-a(?![\w-])|\.ch-root:has\(\.ch-ask-a(?::not\(\.qc\))?\))/);
  });

  it('the option A tokens (--ch-ask-a-*, --ch-type-ask-*, --ch-track-ask-*) are read only by option A’s stylesheet', () => {
    for (const prefix of ['var(--ch-ask-a-', 'var(--ch-type-ask-', 'var(--ch-track-ask-']) {
      const readers = readdirSync(styles).filter((f) => f.endsWith('.css') && f !== 'tokens.css' && readFileSync(join(styles, f), 'utf8').includes(prefix));
      // The home's cards have a sheet of their own (Nick, 1 Jan 2027: more widgets), under the same scope.
      expect(readers.filter((f) => f !== 'coachhelm-ask-board.css'), prefix).toEqual(['coachhelm-ask-a.css']);
    }
  });

  it('the palette has a dark value for every colour (SPEC, Color)', () => {
    const tokens = readFileSync(join(styles, 'tokens.css'), 'utf8');
    const block = (from: string) => {
      const at = tokens.indexOf(from, tokens.indexOf('CoachHelm Ask, option A'));
      return new Set([...tokens.slice(at, tokens.indexOf('}', at)).matchAll(/(--ch-ask-a-[a-z0-9-]+): #/g)].map((m) => m[1]));
    };
    const light = block("[data-ui='clubhouse'] {");
    const dark = block("html[data-fw-theme='dark'] [data-ui='clubhouse'] {");
    // Daylight (RD-010) adds the page, the Chats column's paper, the card, the bar’s gold helm mark, the mention sheet’s sand avatar.
    expect(light.size).toBe(27);
    expect([...light].filter((t) => t !== '--ch-ask-a-on-grf' && !dark.has(t))).toEqual([]);
  });
});
