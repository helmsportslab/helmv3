import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
import { zonesOf, cutLine } from '../derive';
import { buildBoard } from '../../model';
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
const closed = () => previewDetail(DETAIL_INDEX.completed!, 'coach');
/** The closed sample once the coach confirmed the players on score, which is what lets the board say who made it. */
const confirmed = () => {
  const d = closed();
  d.selectionState = 'selected';
  for (const r of d.board!.rows) if (r.state === 'qualified') r.state = 'selected';
  return d;
};

const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();

describe('the board v2 zones', () => {
  it('flag off: today’s list, none of the zones', () => {
    wrap(<QualifierDetail data={live()} writes={writes()} live={false} />);
    expect(document.querySelector('.ch-qfm-lb')).not.toBeNull();
    expect(document.querySelector('.ch-qv2-zones')).toBeNull();
  });

  it('live: one pill a zone from zonesOf, one card a ranked player, in board order', () => {
    const data = live();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    expect(document.querySelector('.ch-qfm-lb')).toBeNull();
    const zones = zonesOf(data.board!, 'in_progress', data.selectionState);
    const pills = [...document.querySelectorAll('.ch-qv2-zpill')].map(text);
    expect(pills).toEqual(zones.map((z) => z.label));
    const cards = [...document.querySelectorAll('.ch-qv2-card')];
    expect(cards.map((c) => c.querySelector('.ch-qv2-card__n b')!.textContent)).toEqual(zones.filter((z) => z.id !== 'yet').flatMap((z) => z.rows.map((r) => r.name)));
    // The first card is the leader: the brass badge, its to par drawn.
    expect(cards[0]!.querySelector('.ch-qv2-badge')!.hasAttribute('data-lead')).toBe(true);
  });

  it('the cut lines between the zones are the derived sentences: the score line, then the travel cut', () => {
    const data = live();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const words = (line: ReturnType<typeof cutLine>) => line!.map((p) => p.text).join('');
    expect([...document.querySelectorAll('.ch-qv2-cut')].map(text)).toEqual([words(cutLine(data.board!, 'in_progress', 'open', 'score')), words(cutLine(data.board!, 'in_progress', 'open', 'travel'))]);
    expect(text(document.querySelector('.ch-qv2-cut b')!)).toBe('Ava');
  });

  it('players with no round are chips, not cards', () => {
    const data = live();
    data.board!.unscored = [{ ...data.board!.rows[0]!, playerId: 'u-1', name: 'Pat Late', position: null, played: 0, toPar: null, total: null, rounds: [] }];
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const yet = document.querySelector('.ch-qv2-zone[data-zone="yet"]')!;
    expect(within(yet as HTMLElement).getByText('Pat Late')).toBeTruthy();
    expect(yet.querySelectorAll('.ch-qv2-card')).toHaveLength(0);
  });

  it('concluded and confirmed: Made the team, then Not selected, with no line drawn through the names', () => {
    const data = confirmed();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const pills = [...document.querySelectorAll('.ch-qv2-zpill')].map(text);
    expect(pills[0]).toBe('Made the team');
    expect(pills[1]).toBe('Not selected');
    expect(document.querySelectorAll('.ch-qv2-cut')).toHaveLength(0);
    // Nor a distance to a line that no longer decides anything.
    expect(document.querySelector('.ch-qv2-zones')!.textContent).not.toMatch(/shots? (inside|back)/);
  });

  it('closed with nobody confirmed: every place a coach’s pick, and nobody is told they missed', () => {
    const data = closed();
    const field = data.board!.rows.map((r) => ({ playerId: r.playerId, name: r.name, classYear: r.classYear }));
    const rounds = data.board!.rows.flatMap((r) => r.rounds);
    data.selectionState = 'closed';
    data.picks = data.squad;
    data.board = buildBoard({ entrants: field, rounds, squad: data.squad, picks: data.squad, status: 'completed', selectionState: 'closed', selections: null, numRounds: data.numRounds });
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    expect([...document.querySelectorAll('.ch-qv2-zpill')].map(text)).toEqual(['Waiting on your picks']);
    expect(document.querySelector('.ch-qv2-zones')!.textContent).not.toMatch(/Not selected|Made the team/);
    expect(document.querySelectorAll('.ch-qv2-card')).toHaveLength(data.board.rows.length);
  });

  it('two level players on the cut share the Tied at the line zone, with no line drawn between them', () => {
    const data = live();
    const rounds = data.board!.rows.slice(0, 4).map((r, i) => ({ ...r.rounds.find((x) => x.total != null)!, id: `t${i}`, playerId: r.playerId, number: 1, total: [70, 73, 73, 80][i]!, toPar: [-2, 1, 1, 8][i]! }));
    const field = data.board!.rows.slice(0, 4).map((r) => ({ playerId: r.playerId, name: r.name, classYear: r.classYear }));
    data.squad = 2;
    data.picks = 0;
    data.board = buildBoard({ entrants: field, rounds, squad: 2, picks: 0, status: 'in_progress', selectionState: data.selectionState, selections: null, numRounds: data.numRounds });
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    expect([...document.querySelectorAll('.ch-qv2-zpill')].map(text)).toEqual(['Inside the line', 'Tied at the line', 'Outside']);
    const tie = document.querySelector('.ch-qv2-zone[data-zone="tie"]')!;
    expect([...tie.querySelectorAll('.ch-qv2-card__g')].map(text)).toEqual(['Tied', 'Tied']);
    expect(document.querySelectorAll('.ch-qv2-cut')).toHaveLength(0);
  });

  it('tapping a card folds it open and shut, and never opens the sheet by itself', async () => {
    const data = live();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const card = document.querySelector<HTMLElement>('.ch-qv2-card')!;
    const toggle = card.querySelector<HTMLElement>('.ch-qv2-card__btn')!;
    const fold = card.querySelector<HTMLElement>('.ch-qv2-fold')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(fold.hasAttribute('inert')).toBe(true);
    expect(card.querySelector('.ch-qv2-panel')).toBeNull();
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(fold.hasAttribute('inert')).toBe(false);
    expect(card.querySelector('.ch-qv2-panel')).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(fold.hasAttribute('inert')).toBe(true);
  });

  it('the open fold lists every round of the qualifier, played or still open, then Total, Average and Pace', async () => {
    const data = live();
    const row = data.board!.rows.find((r) => r.played >= 1 && r.played < data.numRounds)!;
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const card = [...document.querySelectorAll<HTMLElement>('.ch-qv2-card')].find((c) => c.querySelector('.ch-qv2-card__n b')!.textContent === row.name)!;
    await userEvent.click(card.querySelector<HTMLElement>('.ch-qv2-card__btn')!);
    const items = [...card.querySelectorAll<HTMLElement>('.ch-qv2-rounds > li')];
    expect(items).toHaveLength(data.numRounds);
    expect(items.map((i) => i.getAttribute('data-state'))).toContain('played');
    expect(items.map((i) => i.getAttribute('data-state'))).toContain('open');
    const open = items.find((i) => i.getAttribute('data-state') === 'open')!;
    expect(text(open)).toMatch(/Not played yet.*Round \d is still open/);
    const played = items.find((i) => i.getAttribute('data-state') === 'played')!;
    const first = row.rounds.find((r) => r.total != null)!;
    expect(within(played).getByText(String(first.total))).toBeTruthy();
    expect([...card.querySelectorAll('.ch-qv2-stats dt')].map(text)).toEqual(['Total', 'Average', 'Pace']);
    expect(text(card.querySelector('.ch-qv2-stats div dd')!)).toBe(String(row.total));
  });

  it('a round the coach corrected says so, with what it was', async () => {
    const data = live();
    const row = data.board!.rows.find((r) => r.rounds.some((x) => x.total != null))!;
    row.rounds = row.rounds.map((r, i) => (i === 0 ? { ...r, corrected: { from: 79 } } : r));
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const card = [...document.querySelectorAll<HTMLElement>('.ch-qv2-card')].find((c) => c.querySelector('.ch-qv2-card__n b')!.textContent === row.name)!;
    await userEvent.click(card.querySelector<HTMLElement>('.ch-qv2-card__btn')!);
    expect(text(card.querySelector('.ch-qv2-corrected')!)).toBe('Corrected, was 79');
  });

  it('a lane on the course shows "On course" and how far through, in that round’s row', async () => {
    const data = live();
    const row = data.board!.rows.find((r) => r.played >= 1 && r.played < data.numRounds)!;
    const lane = { roundId: 'x', playerId: row.playerId, name: row.name, initials: 'AB', roundType: 'qualifier', qualifierId: data.id, qualifierRound: row.played + 1, courseId: null, courseName: null, roundDate: '2026-12-16', holesPlanned: 18, startPosition: 1, currentHole: 12, share: 'coach', phase: 'on_course', thru: 12, toPar: -1, strokes: null, holes: [], lastHoleAt: null, heardAt: new Date().toISOString(), startedAt: null, endedAt: null, seq: 1, source: 'tracking' };
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 onCourse={{ snapshot: { lanes: [lane] } as never, teamId: 't1', heldBack: false }} />);
    const card = [...document.querySelectorAll<HTMLElement>('.ch-qv2-card')].find((c) => c.querySelector('.ch-qv2-card__n b')!.textContent === row.name)!;
    await userEvent.click(card.querySelector<HTMLElement>('.ch-qv2-card__btn')!);
    expect(text(card.querySelector('.ch-qv2-rounds > li[data-state="live"]')!)).toMatch(/On course at .* · thru 12/);
  });

  it('Scorecards, inside the fold, opens that player’s rounds sheet as a row does today', async () => {
    const data = live();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const first = document.querySelector<HTMLElement>('.ch-qv2-card')!;
    const name = first.querySelector('.ch-qv2-card__n b')!.textContent!;
    await userEvent.click(first.querySelector<HTMLElement>('.ch-qv2-card__btn')!);
    await userEvent.click(within(first).getByRole('button', { name: 'Scorecards' }));
    expect(await screen.findByRole('dialog', { name })).toBeTruthy();
  });

  it('a player on the course now reads "R2 -1 thru 12" on their card', () => {
    const data = live();
    const row = data.board!.rows[0]!;
    const lane = { roundId: 'x', playerId: row.playerId, name: row.name, initials: 'AB', roundType: 'qualifier', qualifierId: data.id, qualifierRound: 2, courseId: null, courseName: null, roundDate: '2026-12-16', holesPlanned: 18, startPosition: 1, currentHole: 12, share: 'coach', phase: 'on_course', thru: 12, toPar: -1, strokes: null, holes: [], lastHoleAt: null, heardAt: new Date().toISOString(), startedAt: null, endedAt: null, seq: 1, source: 'tracking' };
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 onCourse={{ snapshot: { lanes: [lane] } as never, teamId: 't1', heldBack: false }} />);
    const card = document.querySelector('.ch-qv2-card')!;
    expect(text(card.querySelector('.ch-qv2-card__l')!)).toMatch(/^R2 .*1 thru 12$/);
    expect(card.hasAttribute('data-live')).toBe(true);
  });
});
