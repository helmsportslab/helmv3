import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ channel: vi.fn(), removeChannel: vi.fn() }) }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn(), setQualifierRoundCourses: vi.fn(), updateGolfQualifierDetails: vi.fn(), updateQualifierStatus: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));

import { ToastProvider } from '../../../../ui/Toast';
import { QualifierDetail } from '../../QualifierDetail';
import { raceOf } from '../derive';
import { lanesOf } from '../BoardV2Race';
import { DETAIL_INDEX, previewDetail } from '../../../../preview/fixtures-qualifiers';

const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
const real = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE })) as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = real;
  cleanup();
});

const wrap = (node: ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const writes = () => ({ create: vi.fn(), saveEdit: vi.fn(), saveRules: vi.fn(async () => ({ success: true })), setStatus: vi.fn(async () => ({ success: true })), courses: vi.fn(async () => []), tees: vi.fn(async () => []) });
const live = () => previewDetail(DETAIL_INDEX.live!, 'coach');


const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();

describe('the board v2 race plot, "Pace to the line"', () => {
  it('flag off: not drawn', () => {
    wrap(<QualifierDetail data={live()} writes={writes()} live={false} />);
    expect(document.querySelector('.ch-qv2-race')).toBeNull();
  });

  it('one dot a scored player, in the zone raceOf gives, the score line where raceOf puts it', () => {
    const data = live();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const race = raceOf(data.board!, new Set());
    const dots = [...document.querySelectorAll<HTMLElement>('.ch-qv2-race__dot')];
    expect(dots.map((d) => [text(d), d.getAttribute('data-zone')])).toEqual(race.dots.map((d) => [d.initials, d.zone]));
    const pct = (x: number) => ((x - race.axis.min) / (race.axis.max - race.axis.min)) * 100;
    expect(document.querySelector<HTMLElement>('.ch-qv2-race__line')!.style.left).toBe(`${pct(race.scoreLine!)}%`);
    expect([...document.querySelectorAll('.ch-qv2-race__h > *')].map(text)).toEqual(['Pace to the line', 'Average to par a round']);
  });

  // The redesign (30 Dec) shows these values to everyone in a disclosure under the plot, keyed by the dots' initials.
  it('the players and averages disclosure carries each player’s average and the score line', () => {
    const data = live();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const key = document.querySelector('.ch-qv2-race details')!;
    expect(key.querySelector('summary')!.textContent).toBe('Players and averages');
    const items = [...key.querySelectorAll('li')].map(text);
    expect(items[0]).toMatch(/^SA · Sofia Alvarez, average −?\d+\.\d a round$/);
    expect(items.at(-1)).toMatch(/^Score line at /);
  });

  it('a player on the course now wears the mint dot', () => {
    const data = live();
    const row = data.board!.rows[0]!;
    const lane = { roundId: 'x', playerId: row.playerId, name: row.name, initials: 'AB', roundType: 'qualifier', qualifierId: data.id, qualifierRound: 2, courseId: null, courseName: null, roundDate: '2026-12-16', holesPlanned: 18, startPosition: 1, currentHole: 12, share: 'coach', phase: 'on_course', thru: 12, toPar: -1, strokes: null, holes: [], lastHoleAt: null, heardAt: new Date().toISOString(), startedAt: null, endedAt: null, seq: 1, source: 'tracking' };
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 onCourse={{ snapshot: { lanes: [lane] } as never, teamId: 't1', heldBack: false }} />);
    const mint = document.querySelectorAll('.ch-qv2-race__dot[data-live]');
    expect(mint).toHaveLength(1);
    expect(text(mint[0]!)).toBe(raceOf(data.board!, new Set([row.playerId])).dots.find((d) => d.playerId === row.playerId)!.initials);
  });

  it('hidden until two players have posted', () => {
    const data = live();
    data.board!.rows = data.board!.rows.map((r, i) => (i === 0 ? r : { ...r, played: 0, toPar: null, total: null, rounds: [] }));
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    expect(document.querySelector('.ch-qv2-race')).toBeNull();
  });
});

describe('lanesOf', () => {
  const dot = (playerId: string, x: number) => ({ playerId, initials: playerId, x, zone: 'inside' as const, live: false });
  it('keeps dots that are far apart in one lane and stacks ones that would overlap', () => {
    const lanes = lanesOf([dot('a', 0), dot('b', 0.2), dot('c', 3), dot('d', 3.1), dot('e', 3.2)]);
    expect(lanes.get('a')).toBe(0);
    expect(lanes.get('b')).toBe(1);
    expect(lanes.get('c')).toBe(0);
    expect(lanes.get('d')).toBe(1);
    expect(lanes.get('e')).toBe(2);
  });
  it('reuses a lane once the dot before it has cleared the gap', () => {
    const lanes = lanesOf([dot('a', 0), dot('b', 0.5), dot('c', 1)]);
    expect([lanes.get('a'), lanes.get('b'), lanes.get('c')]).toEqual([0, 1, 0]);
  });
});
