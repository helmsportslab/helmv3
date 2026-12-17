import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GolfSessionProfile } from '@/lib/auth/session';

/**
 * CoachHelm Ask option A, step 1 (docs/clubhouse/coachhelm-ask/BUILD.md): flag clubhouse_coachhelm_ask_v2 reaches the coach's
 * Ask as `look="a"`, and only the coach's. With the flag off Ask gets no look, so it draws exactly as before; every option A
 * rule is scoped to .ch-ask-a (the class Ask adds beside data-ask-look='a'), so nothing in the new stylesheet can reach today's page.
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
const flags = vi.hoisted(() => ({ on: new Set<string>() }));
vi.mock('@/lib/flags', () => ({ isFlagEnabled: (id: string) => flags.on.has(id) }));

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
  flags.on.clear();
  session.current = coach;
  team.resolve.mockResolvedValue({ role: 'coach', teamId: 'team-c', coachId: 'coach-1' });
  gate.coach.mockResolvedValue({ status: 'on' });
  askRead.load.mockReset();
  askRead.load.mockResolvedValue(READY);
});

describe('the coach’s Ask reads its look from clubhouse_coachhelm_ask_v2', () => {
  it('flag off: Ask gets no look, today’s page', async () => {
    const el = await askElement();
    expect(el.props.look).toBeUndefined();
    expect(el.props.load).toBe(READY);
  });

  it('flag on: Ask gets look "a" with the same read', async () => {
    flags.on.add('clubhouse_coachhelm_ask_v2');
    const el = await askElement();
    expect(el.props.look).toBe('a');
    expect(el.props.load).toBe(READY);
  });

  it('flag on and the gate lookup failed: the did-not-load page wears option A too', async () => {
    flags.on.add('clubhouse_coachhelm_ask_v2');
    gate.coach.mockResolvedValue({ status: 'failed' });
    const el = await askElement();
    expect(el.props).toMatchObject({ look: 'a', load: { status: 'failed' } });
    expect(askRead.load).not.toHaveBeenCalled();
  });

  it('a player’s Ask never gets option A, flag on or off', async () => {
    flags.on.add('clubhouse_coachhelm_ask_v2');
    session.current = { coach: null, player: { id: 'player-1', onboarding_completed: true } } as unknown as GolfSessionProfile;
    team.resolve.mockResolvedValue({ role: 'player', teamId: 'team-p', playerId: 'player-1' });
    const el = (await resolved(await ClubhouseCoachHelmRoute({ view: 'ask' }))) as ReactElement<{ look?: string }>;
    expect(el.type).toBe(Ask);
    expect(el.props.look).toBeUndefined();
  });
});

describe('option A cannot reach today’s page', () => {
  const styles = join(__dirname, '../styles');
  const css = readFileSync(join(styles, 'coachhelm-ask-a.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('every rule in coachhelm-ask-a.css is scoped to option A’s Ask: inside .ch-ask-a, or the shell only while it is on screen (:has)', () => {
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1]!.split(',').map((s) => s.trim())).filter((s) => s && !s.startsWith('@media') && !s.startsWith('@container') && !s.startsWith('(max-height'));
    expect(selectors.length).toBeGreaterThan(5);
    for (const s of selectors) expect(s, s).toMatch(/^(\.ch-ask\.ch-ask-a(?![\w-])|\.ch-root:has\(\.ch-ask-a\))/);
  });

  it('the option A tokens (--ch-ask-a-*, --ch-type-ask-*, --ch-radius-ask*) are read only by option A’s stylesheet', () => {
    for (const prefix of ['var(--ch-ask-a-', 'var(--ch-type-ask-', 'var(--ch-radius-ask']) {
      const readers = readdirSync(styles).filter((f) => f.endsWith('.css') && f !== 'tokens.css' && readFileSync(join(styles, f), 'utf8').includes(prefix));
      expect(readers, prefix).toEqual(['coachhelm-ask-a.css']);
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
    expect(light.size).toBe(21);
    expect([...light].filter((t) => t !== '--ch-ask-a-on-grf' && !dark.has(t))).toEqual([]);
  });
});
