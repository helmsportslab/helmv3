import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ channel: vi.fn(), removeChannel: vi.fn() }) }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn(), setQualifierRoundCourses: vi.fn(), updateGolfQualifierDetails: vi.fn(), updateQualifierStatus: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));

import { ToastProvider } from '../../../ui/Toast';
import { QualifierDetail } from '../QualifierDetail';
import { boardCaption, buildBoard, courseFact, lineGapText, placesSentence, roundsDue, stageNoteText, viewerVsLines, type ChQRound } from '../model';
import { DETAIL_INDEX, previewDetail } from '../../../preview/fixtures-qualifiers';

const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
const real = window.matchMedia;
const phone = () => {
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE })) as typeof window.matchMedia;
};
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

const FIELD = ['Theo Marchetti', 'Eli Brandt', 'Ava Lindqvist', 'Jonah Reyes'].map((name) => ({ playerId: name.split(' ')[0]!.toLowerCase(), name, classYear: null }));
const rd = (playerId: string, number: number, toPar: number, holes = 18): ChQRound =>
  ({ id: `${playerId}-${number}`, playerId, number, total: (holes === 9 ? 36 : 72) + toPar, toPar, date: '2026-09-01', holesPlayed: holes, courseName: null }) as unknown as ChQRound;
const base = { entrants: FIELD, squad: 2, picks: 0, numRounds: 2, selections: null };
const detail = (role: 'coach' | 'player' = 'coach') => previewDetail(DETAIL_INDEX.live!, role);
const rowsText = (sel: string) => [...document.querySelectorAll(sel)].map((e) => e.textContent!.replace(/\s+/g, ' ').trim());

describe('places won on score, and the coach’s picks', () => {
  it('with every place a pick, nothing says "Top 0"', () => {
    expect(placesSentence(3, 2)).toBe('Top 3 qualify on score; 2 coach’s picks.');
    expect(placesSentence(5, 0)).toBe('Top 5 qualify on score.');
    expect(placesSentence(0, 5)).toBe('All 5 places are the coach’s picks.');
    expect(boardCaption({ topScore: 0, tieRule: 'coach' }, 5, 3, 'in_progress')).not.toContain('Top 0');
    expect(stageNoteText(0, { topN: 0, picks: 5 })).not.toContain('top 0');
  });

  it('the page says it too, on desktop and the phone', () => {
    const rounds = FIELD.flatMap((f, i) => [rd(f.playerId, 1, i)]);
    const data = { ...detail(), squad: 2, picks: 2, board: buildBoard({ ...base, picks: 2, rounds, status: 'in_progress', selectionState: 'open' }) };
    const { unmount } = wrap(<QualifierDetail data={data} writes={writes()} live={false} />);
    expect(document.body.textContent).not.toMatch(/Top 0|0 on score|0 qualify/);
    expect(document.body.textContent).toContain('Travel cut · 2 places, coach’s picks');
    unmount();
    phone();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} />);
    expect(document.body.textContent).not.toMatch(/Top 0|0 on score|0 qualify/);
  });
});

describe('the board once the squad is confirmed', () => {
  // Jonah is last on score and is the coach's pick; Eli, second on score, was not chosen.
  const selections = [{ playerId: 'theo', type: 'top_score' as const, reasoning: null }, { playerId: 'jonah', type: 'coach_pick' as const, reasoning: null }];
  const rounds = FIELD.flatMap((f, i) => [rd(f.playerId, 1, i), rd(f.playerId, 2, i)]);
  const make = (loaded = true) => ({
    ...detail(), status: 'completed' as const, squad: 2, picks: 1, selectionState: 'selected' as const, selections: loaded ? selections : null,
    board: buildBoard({ ...base, picks: 1, rounds, status: 'completed', selectionState: 'selected', selections: loaded ? selections : null }),
  });

  it.each(['desktop', 'phone'])('%s: who made it, then who did not, and no cut lines', (where) => {
    if (where === 'phone') phone();
    wrap(<QualifierDetail data={make() as never} writes={writes()} live={false} />);
    const board = document.querySelector('.ch-qf-board') ?? document.querySelector('.ch-qf-lbrow')!.closest('section')!;
    expect([...board.querySelectorAll('.ch-qf-line')].map((e) => e.textContent)).toEqual(['Made the team · 2 of 2', 'Not selected · 2 players']);
    const said = board.textContent!;
    const at = ['Theo', 'Jonah', 'Not selected', 'Eli', 'Ava'].map((w) => said.indexOf(w));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('a squad that did not load draws neither the groups nor the lines', () => {
    wrap(<QualifierDetail data={make(false) as never} writes={writes()} live={false} />);
    expect(document.querySelectorAll('.ch-qf-line')).toHaveLength(0);
  });

  it('the player’s card is their result, not "You vs the line"', () => {
    wrap(<QualifierDetail data={{ ...make(), role: 'player', viewerPlayerId: 'jonah' } as never} writes={writes()} live={false} />);
    expect(screen.getByRole('heading', { name: 'Your result' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'You vs the line' })).toBeNull();
  });
});

describe('uneven cards while play is on', () => {
  it('the phone row shows to par per 18, the figure that sets the order, with the total under it', () => {
    phone();
    // Theo is +3 over two rounds, Eli +2 over one: Theo leads per 18 with the higher total.
    const rounds = [rd('theo', 1, 1), rd('theo', 2, 2), rd('eli', 1, 2), rd('ava', 1, 5), rd('jonah', 1, 6)];
    wrap(<QualifierDetail data={{ ...detail(), squad: 2, picks: 0, numRounds: 2, board: buildBoard({ ...base, rounds, status: 'in_progress', selectionState: 'open' }) }} writes={writes()} live={false} />);
    expect(rowsText('.ch-qfm-lb__row .ch-qf-plate').slice(0, 2)).toEqual(['+1.5', '+2']);
    expect(rowsText('.ch-qfm-lb__tot').slice(0, 2)).toEqual(['+3', '+2']);
    expect(document.querySelector('.ch-qfm-lbhead__stack')!.textContent).toBe('Per 18To par');
  });

  it('even cards keep the total and the strokes', () => {
    phone();
    const rounds = FIELD.map((f, i) => rd(f.playerId, 1, i));
    wrap(<QualifierDetail data={{ ...detail(), squad: 2, picks: 0, numRounds: 2, board: buildBoard({ ...base, rounds, status: 'in_progress', selectionState: 'open' }) }} writes={writes()} live={false} />);
    expect(document.querySelector('.ch-qfm-lbhead__stack')!.textContent).toBe('To parTotal');
  });

  it('a nine-hole card against a full one gives no gap, and says why', () => {
    const b = buildBoard({ ...base, rounds: [rd('theo', 1, 0), rd('eli', 1, 1), rd('ava', 1, 1, 9), rd('jonah', 1, 9)], status: 'in_progress', selectionState: 'open' });
    const v = viewerVsLines(b, 'ava', 'open', 2)!;
    const g = v.gaps[0]!;
    expect(g.strokes).toBeNull();
    expect(lineGapText(g, v.me, 2, (n) => n.split(' ')[0]!)).toMatch(/cover different numbers of holes, so the gap isn’t comparable\.$/);
  });
});

describe('level in first place', () => {
  it('names both players on the final head, and counts the team against its places', () => {
    phone();
    const rounds = [rd('theo', 1, 0), rd('eli', 1, 0), rd('ava', 1, 3), rd('jonah', 1, 5)];
    const board = buildBoard({ ...base, numRounds: 1, rounds, status: 'completed', selectionState: 'closed' });
    wrap(<QualifierDetail data={{ ...detail(), status: 'completed', selectionState: 'closed', squad: 2, picks: 0, numRounds: 1, board } as never} writes={writes()} live={false} boardV2 />);
    expect(document.querySelector('.ch-qv2-winner')!.textContent).toMatch(/^Level in first place(Theo and Eli|Eli and Theo)/);
    expect(document.querySelector('.ch-qv2-made')!.textContent).toBe('On score2 of 2 places');
  });
});

describe('what the head counts', () => {
  it('a player out of the field leaves no rounds due', () => {
    expect(roundsDue({ submitted: 5, owed: 1 }, 4, 2)).toBe(6);
    expect(roundsDue({ submitted: 5 }, 4, 2)).toBe(8);
    expect(roundsDue(null, 4, 2)).toBe(8);
  });

  it('names the one course, or how many there are', () => {
    const plan = (o: Record<number, string>) => new Map(Object.entries(o).map(([n, name]) => [Number(n), { name }]));
    expect(courseFact('Old Mill', 3, plan({}))).toBe('Old Mill');
    expect(courseFact(null, 2, plan({ 1: 'Old Mill', 2: 'old mill ' }))).toBe('old mill');
    expect(courseFact('Old Mill', 3, plan({ 2: 'Pine Hill', 3: 'Tobacco Road' }))).toBe('3 courses');
    expect(courseFact(null, 2, plan({}))).toBeNull();
  });

  it.each([false, true])('the phone page prints the description (new board: %s)', (boardV2) => {
    phone();
    wrap(<QualifierDetail data={{ ...detail(), description: 'Five spots for the fall opener.' }} writes={writes()} live={false} boardV2={boardV2} />);
    expect(screen.getByText('Five spots for the fall opener.')).toBeTruthy();
  });
});
