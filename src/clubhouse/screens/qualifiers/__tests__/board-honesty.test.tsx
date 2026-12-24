import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
import { StandingsSpread } from '../StandingsSpread';
import { buildBoard, lineGapText, otherCourseRounds, viewerVsLines, type ChQRound } from '../model';
import { ViewerLineCard } from '../parts';
import { firstName } from '../../../lib/names';
import { DETAIL_INDEX, previewDetail } from '../../../preview/fixtures-qualifiers';

afterEach(cleanup);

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

/** Coach audit 13 Nov 2026 (§12 #2–#3): Samanyu, 2 of 3 rounds at +14, looked tied with Connor; the rules printed twice as one run-on. */
describe('the qualifier board says what it holds', () => {
  it('a card a round behind the field is drawn hollow on the spread; mid-round, cards level with the field are not', () => {
    const d = previewDetail(DETAIL_INDEX.live!, 'coach');
    const rows = d.board!.rows.filter((r) => r.toPar != null);
    const most = Math.max(...rows.map((r) => r.played));
    // Samanyu's case: everyone else has three rounds in, he has two.
    const field = rows.map((r, i) => (i === rows.length - 1 ? { ...r, played: most - 1 } : { ...r, played: most }));
    const { container, unmount } = render(<StandingsSpread rows={field} topScore={d.board!.topScore} />);
    const hollow = () => [...container.querySelectorAll('.ch-qf-sp__plot li.is-short')];
    expect(hollow()).toHaveLength(1);
    unmount();
    const level = rows.map((r) => ({ ...r, played: most }));
    const again = render(<StandingsSpread rows={level} topScore={d.board!.topScore} />);
    expect(again.container.querySelectorAll('.ch-qf-sp__plot li.is-short')).toHaveLength(0);
  });

  it('the rules show once, keep the coach’s line breaks, and fold when long', async () => {
    const rules = 'Playoffs (if needed) will be Thursday at the Cardinal.\nSudden death.\nBall will be played up through the green on every hole, and the coach decides ties on the day if weather shortens a round.';
    const d = { ...previewDetail(DETAIL_INDEX.live!, 'coach'), rules };
    await act(async () => {
      wrap(<QualifierDetail data={d} writes={writes()} live={false} />);
    });
    const shown = [...document.querySelectorAll('*')].filter((el) => el.childElementCount === 0 && el.textContent?.includes('Sudden death.'));
    expect(shown).toHaveLength(1);
    expect(shown[0]!.classList.contains('ch-qf-rules')).toBe(true);
    expect(shown[0]!.textContent).toContain('Cardinal.\nSudden death.');
    expect(shown[0]!.classList.contains('is-folded')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Show all rules' }));
    expect(shown[0]!.classList.contains('is-folded')).toBe(false);
  });
});

/** Qualifiers C10: with a finished player on the other side of the line, the card says the score that settles it. */
describe('the score a player needs against a finished line', () => {
  const FIELD = [
    { playerId: 'eli', name: 'Eli Brandt', classYear: null },
    { playerId: 'ava', name: 'Ava Lindqvist', classYear: null },
    { playerId: 'mia', name: 'Mia Okafor', classYear: null },
  ];
  const cards = (id: string, toPars: number[]): ChQRound[] =>
    toPars.map((n, i) => ({ id: `${id}${i}`, playerId: id, number: i + 1, total: 72 + n, toPar: n, date: '2026-09-22', course: 'Finley GC', holesPlayed: 18 }));
  const board = (rounds: ChQRound[], extra: { countBest?: number; status?: 'completed' } = {}) =>
    buildBoard({ entrants: FIELD, rounds, squad: 1, picks: 0, status: extra.status ?? 'in_progress', selectionState: extra.status ? 'closed' : 'scoring', selections: null, numRounds: 3, countBest: extra.countBest ?? null });
  const say = (b: ReturnType<typeof board>, id: string) => {
    const v = viewerVsLines(b, id, 'open', 3)!;
    return lineGapText(v.gaps[0]!, v.me, 3, firstName);
  };

  it('one round left and 3 back of a finished line: the exact number that passes', () => {
    // Eli is in at +4; Ava is +7 with a round to go. −3 only draws level, so −4 passes.
    expect(say(board([...cards('eli', [1, 1, 2]), ...cards('ava', [3, 4])]), 'ava')).toBe('Outside. Shoot −4 or better in your last round to pass Eli, who is finished at +4.');
  });

  it('two rounds left: the number is over both, and level par is said in words', () => {
    expect(say(board([...cards('eli', [1, 1, 1]), ...cards('ava', [2])]), 'ava')).toBe('Outside. Shoot even par or better over your last 2 rounds to pass Eli, who is finished at +3.');
  });

  it('inside a finished player: the score that keeps the place', () => {
    expect(say(board([...cards('eli', [1, 1, 2]), ...cards('ava', [1, 1])]), 'ava')).toBe('Inside. Eli is first below, finished at +4: +1 or better in your last round keeps you ahead.');
  });

  it('best rounds count: the last round is held against the rounds it would join', () => {
    // Best 2 of 3. Eli is in at +2 (+1, +1). Ava keeps +1 from (+1, +5), so level par passes.
    expect(say(board([...cards('eli', [1, 1, 6]), ...cards('ava', [1, 5])], { countBest: 2 }), 'ava')).toBe('Outside. Shoot even par or better in your last round to pass Eli, who is finished at +2.');
  });

  it('gives no number while the line player is still playing, or once the standings are final', () => {
    expect(say(board([...cards('eli', [1, 1]), ...cards('ava', [7])]), 'ava')).toBe('Outside. Eli has played 2 of 3 rounds to your 1, so the gap isn’t comparable yet.');
    expect(say(board([...cards('eli', [1, 1, 2]), ...cards('ava', [3, 4])], { status: 'completed' }), 'ava')).not.toMatch(/Shoot|or better/);
  });

  it('the player’s card says it', () => {
    const b = board([...cards('eli', [1, 1, 2]), ...cards('ava', [3, 4])]);
    render(<ViewerLineCard board={b} viewerId="ava" numRounds={3} selection="open" />);
    expect(document.querySelector('[data-ch-code="CH-09908"]')!.textContent).toContain('Shoot −4 or better in your last round');
  });
});

/** Qualifiers C17: a round posted under the wrong number, or at the wrong course, sat in the standings with nothing said. */
describe('a card from another course is named for the coach', () => {
  const names: Record<string, string> = { eli: 'Eli Brandt', ava: 'Ava Lindqvist', mia: 'Mia Okafor' };
  const at = (playerId: string, number: number, course: string | null, courseId?: string): ChQRound => ({ id: `${playerId}${number}`, playerId, number, total: 74, toPar: 2, date: '2026-09-22', course, holesPlayed: 18, ...(courseId ? { courseId } : {}) });
  const flagged = (rounds: ChQRound[], plan: Array<[number, { id: string | null; name: string }]> = []) => otherCourseRounds(rounds, new Map(plan), (id) => names[id]);

  it('two courses under one round number are flagged when no course is set', () => {
    expect(flagged([at('eli', 1, 'Finley GC'), at('ava', 1, 'finley gc'), at('mia', 1, 'Hope Valley CC'), at('eli', 2, 'Hope Valley CC')])).toEqual([
      { number: 1, set: null, played: [{ course: 'Finley GC', names: ['Eli Brandt', 'Ava Lindqvist'] }, { course: 'Hope Valley CC', names: ['Mia Okafor'] }] },
    ]);
  });

  it('with a course set, only the cards from elsewhere are flagged, by the library id where both have one', () => {
    const plan: Array<[number, { id: string | null; name: string }]> = [[1, { id: 'c1', name: 'Finley GC' }]];
    expect(flagged([at('eli', 1, 'UNC Finley Golf Course', 'c1'), at('ava', 1, 'Finley GC'), at('mia', 1, 'Hope Valley CC', 'c2')], plan)).toEqual([{ number: 1, set: 'Finley GC', played: [{ course: 'Hope Valley CC', names: ['Mia Okafor'] }] }]);
    expect(flagged([at('eli', 1, 'Finley GC'), at('ava', 1, null)], plan)).toEqual([]);
  });

  it('the coach reads who played where, desktop and phone; a player’s page never says it', async () => {
    const otherCourses = [{ number: 2, set: 'Finley GC', played: [{ course: 'Hope Valley CC', names: ['Mia Okafor'] }] }];
    await act(async () => {
      wrap(<QualifierDetail data={{ ...previewDetail(DETAIL_INDEX.live!, 'coach'), otherCourses }} writes={writes()} live={false} />);
    });
    const note = document.querySelector('[data-ch-code="CH-09912"]');
    expect(note?.textContent).toContain('Round 2 has a card from another course');
    expect(note?.textContent).toContain('Round 2 is set for Finley GC. Mia played Hope Valley CC.');
    cleanup();
    await act(async () => {
      wrap(<QualifierDetail data={{ ...previewDetail(DETAIL_INDEX.live!, 'player'), otherCourses }} writes={writes()} live={false} />);
    });
    expect(document.querySelector('[data-ch-code="CH-09912"]')).toBeNull();
  });
});
