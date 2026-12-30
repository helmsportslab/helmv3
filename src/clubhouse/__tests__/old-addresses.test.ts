/**
 * @vitest-environment node
 *
 * ALL-C34: every layout that sends its address on is answered first, by the proxy (a place per role) or next.config.mjs
 * (one place for both), with the same page. So no old address begins to draw and then loads again, and a new one that
 * is only a layout fails here.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { unstable_getResponseFromNextConfig as fromConfig } from 'next/experimental/testing/server';
import { golfOldAddress } from '@/lib/golf/old-addresses';

let session: { coach?: object; player?: object } = {};
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: (h: string) => {
    throw new Error(`REDIRECT ${h}`);
  },
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => session }));
vi.mock('../gate', () => ({ isClubhouseFor: () => true }));

const ROOT = join(process.cwd(), 'src/app/golf/(dashboard)/dashboard');
const ID = '0b6c1d2e-3f40-4a51-8b62-7c83d94e0f15';
const layouts = (readdirSync(ROOT, { recursive: true }) as string[])
  .filter((f) => f.endsWith('layout.tsx') && readFileSync(join(ROOT, f), 'utf8').includes('redirectToClubhouse('))
  .map((f) => f.replace(/\/?layout\.tsx$/, ''));
const { default: nextConfig } = (await import(pathToFileURL(join(process.cwd(), 'next.config.mjs')).href)) as { default: Parameters<typeof fromConfig>[0]['nextConfig'] };

async function layoutAnswer(folder: string): Promise<string | null> {
  const { default: Layout } = (await import(join(ROOT, folder, 'layout.tsx'))) as { default: (p: object) => Promise<unknown> };
  try {
    await Layout({ children: null, params: Promise.resolve({ id: ID, playerId: ID }) });
    return null;
  } catch (e) {
    const to = /^REDIRECT (.*)$/.exec((e as Error).message)?.[1];
    if (!to) throw e;
    return to;
  }
}

async function firstAnswer(path: string, role: 'coach' | 'player'): Promise<string | null> {
  const res = await fromConfig({ url: `https://app.example.com${path}`, nextConfig });
  const to = res.headers.get('location');
  if (to) {
    expect(res.status, path).toBe(307);
    return to.replace('https://app.example.com', '');
  }
  return golfOldAddress(path, new URLSearchParams(), role);
}

describe('an old address answers before its layout does, with the same page', () => {
  it('there are layouts to hold it to', () => expect(layouts.length).toBeGreaterThan(12));

  it.each(layouts.flatMap((l) => [[l, 'coach'] as const, [l, 'player'] as const]))('%s for a %s', async (folder, role) => {
    session = { [role]: {} };
    const fromLayout = await layoutAnswer(folder);
    if (!fromLayout) return;
    // The player pages hold no page of their own: Game is the one an old link opens.
    const path = `/golf/dashboard/${folder === 'players/[playerId]' ? `${folder}/game` : folder}`.replace(/\[\w+\]/g, ID);
    const first = await firstAnswer(path, role);
    // Genome's own layout knows no Game detail; every other answer is the same to the letter.
    expect(folder === 'coachhelm/genome/[playerId]' ? first?.replace('&tab=game', '') : first).toBe(fromLayout);
  });

  it('a player link in any shape is one hop to Stats, and never to another old address', async () => {
    for (const tail of ['', '/game', '/game/print', '/genome']) {
      expect(await firstAnswer(`/golf/dashboard/players/${ID}${tail}`, 'coach'), tail).toBe(`/golf/dashboard/stats?player=${ID}&tab=game`);
    }
    expect(await firstAnswer('/golf/dashboard/coachhelm/genome/compare', 'coach')).toBe('/golf/dashboard/stats');
  });
});
