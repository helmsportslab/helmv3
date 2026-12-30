import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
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
import { QualifiersList } from '../QualifiersList';
import { closedNote, findViewer, RANK_RULE, RANK_RULE_LIVE, rankRuleShort, SAVED_LABEL, type ChQRow } from '../model';
import { DETAIL_INDEX, PLAYER_ID, previewDetail, previewList } from '../../../preview/fixtures-qualifiers';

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

const ME = PLAYER_ID.jonah;
/** Jonah's page with Jonah moved off the ranked rows: no round in yet, or out of the field with the rounds played. */
const placeless = (how: 'unscored' | 'withdrawn', index = DETAIL_INDEX.live!, role: 'coach' | 'player' = 'player') => {
  const d = previewDetail(index, role);
  const me = d.board!.rows.find((r) => r.playerId === ME)!;
  const rows = d.board!.rows.filter((r) => r.playerId !== ME);
  const none: ChQRow = { ...me, position: null, tied: false, played: 0, toPar: null, total: null, avg: null, missed: false, state: null, rounds: [] };
  const gone: ChQRow = { ...me, position: null, tied: false, state: null, out: 'withdrawn' };
  return { ...d, board: { ...d.board!, rows, unscored: how === 'unscored' ? [...d.board!.unscored, none] : d.board!.unscored, out: how === 'withdrawn' ? [gone] : [] } };
};
const show = (data: ReturnType<typeof previewDetail>) => wrap(<QualifierDetail data={data} writes={writes()} live={false} />);
const mineCard = () => document.querySelector('[data-ch-code="CH-09908"]');

describe('a player with no place still finds themselves on their own qualifier', () => {
  it('no round in yet: their card, their rounds and the way to play the first one', () => {
    show(placeless('unscored'));
    expect(mineCard()!.textContent).toContain('No rounds in yet');
    expect(mineCard()!.textContent).toContain('You join the standings when your first round is in.');
    const mine = screen.getByRole('region', { name: 'Your rounds' });
    expect(within(mine).getByRole('link', { name: /^Play round 1/ })).toBeTruthy();
  });

  it('withdrawn: the card says so, the rounds stay, and nothing invites another round', () => {
    show(placeless('withdrawn'));
    expect(mineCard()!.textContent).toContain('You hold no place in this qualifier. Your rounds stay here.');
    expect(screen.getByRole('region', { name: 'Your rounds' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Play round/ })).toBeNull();
  });

  it('the list says a withdrawn player withdrew, never that they are entered with no rounds in', () => {
    const list = previewList('player');
    const live = list.items.find((i) => i.status === 'in_progress')!;
    const items = list.items.map((i) => (i.id === live.id ? { ...i, mine: { entered: true, position: null, toPar: null, played: 0, next: null, squad: null, out: 'withdrawn' as const } } : i));
    wrap(<QualifiersList data={{ ...list, items }} />);
    const card = screen.getAllByText(live.name).map((el) => el.closest('section, a')).find((el) => el?.textContent?.includes('You withdrew'));
    expect(card).toBeTruthy();
    expect(card!.textContent).not.toContain('You’re entered');
  });

  it('one lookup finds a viewer ranked, unscored or out, and nobody for a coach', () => {
    const b = placeless('withdrawn').board;
    expect(findViewer(b, ME)?.out).toBe('withdrawn');
    expect(findViewer(b, b.rows[0]!.playerId)?.position).toBe(1);
    expect(findViewer(b, null)).toBeNull();
  });
});

describe('the board says what is settled and what is not', () => {
  it('a confirmed place shows on a player with no round in', () => {
    const d = placeless('unscored', DETAIL_INDEX.selected!, 'coach');
    const unscored = d.board.unscored.map((r) => (r.playerId === ME ? { ...r, state: 'pick' as const } : r));
    show({ ...d, board: { ...d.board, unscored } });
    const row = screen.getAllByRole('row').find((r) => r.textContent!.includes('Jonah Okafor'))!;
    expect(row.textContent).toMatch(/pick/i);
  });

  it('a saved pick reads as saved, not as the squad', () => {
    const d = previewDetail(DETAIL_INDEX.completed!, 'coach');
    const rows = d.board!.rows.map((r) => (r.playerId === ME ? { ...r, saved: true } : r));
    show({ ...d, board: { ...d.board!, rows } });
    expect(screen.getAllByText(new RegExp(SAVED_LABEL))).toHaveLength(1);
  });

  it('a player out of the field keeps their average, total and to par in their own columns', () => {
    const d = placeless('withdrawn', DETAIL_INDEX.live!, 'coach');
    const gone = d.board.out[0]!;
    show(d);
    const row = screen.getAllByRole('row').find((r) => r.textContent!.includes('Jonah Okafor'))!;
    const cells = within(row).getAllByRole('cell').map((c) => c.textContent);
    expect(cells).toContain(String(gone.total));
    expect(cells).toContain(gone.avg!.toFixed(1));
  });

  it('the ranking line follows the state, and no rule claims a tiebreak on rounds played', () => {
    expect(rankRuleShort({ final: false })).toBe('To par per 18 holes while play is on');
    expect(rankRuleShort({ final: true })).toBe('Complete cards first, then total to par');
    expect(RANK_RULE + RANK_RULE_LIVE).not.toContain('more rounds played');
    show(previewDetail(DETAIL_INDEX.live!, 'coach'));
    expect(document.body.textContent).not.toContain('Complete cards first, then total to par');
  });

  it('closed is not final until the squad is confirmed', () => {
    expect(closedNote(false, 'closed').text).toBe('Rounds already started can still be sent in, and the coach has not confirmed the team.');
    expect(closedNote(false, 'selected').text).toBe('These are the final standings.');
    expect(closedNote(true, 'closed').text).toContain('Rounds already started can still be sent in.');
  });
});
