import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: nav.refresh, back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ channel: vi.fn(), removeChannel: vi.fn() }) }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn(), setQualifierRoundCourses: vi.fn(), updateGolfQualifierDetails: vi.fn(), updateQualifierStatus: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));

import { ToastProvider } from '../../../../ui/Toast';
import { ClubhouseMarker } from '../../../../shell/context';
import { QualifierDetail } from '../../QualifierDetail';
import { QualifierDetailSkeleton } from '../../QualifiersSkeleton';
import { clockLabel } from '../../QualifierSections';
import { boardStateOf, firstRoundPlayer, offlineBanner, offlineLabel } from '../derive';
import { DETAIL_INDEX, previewDetail } from '../../../../preview/fixtures-qualifiers';

const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
const real = window.matchMedia;
const READ_AT = new Date('2026-09-28T16:12:00').getTime();
let online = true;
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE })) as typeof window.matchMedia;
  online = true;
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
  nav.refresh.mockClear();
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
const text = (el: Element | null) => el!.textContent!.replace(/\s+/g, ' ').trim();
const feed = { feed: 'live' as const, updatedAt: READ_AT };

describe('boardStateOf and the state helpers (STATES.md)', () => {
  const live = previewDetail(DETAIL_INDEX.live!, 'coach');
  it('names each state from the loader’s answers', () => {
    expect(boardStateOf({ board: live.board, entriesError: true, roundsError: false, status: 'in_progress' })).toBe('field');
    expect(boardStateOf({ board: null, entriesError: false, roundsError: true, status: 'in_progress' })).toBe('scores');
    expect(boardStateOf({ board: null, entriesError: false, roundsError: false, status: 'in_progress' })).toBe('scores');
    expect(boardStateOf({ board: previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', false, 'empty').board, entriesError: false, roundsError: false, status: 'in_progress' })).toBe('empty');
    expect(boardStateOf({ board: previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', false, 'first').board, entriesError: false, roundsError: false, status: 'in_progress' })).toBe('first');
    expect(boardStateOf({ board: live.board, entriesError: false, roundsError: false, status: 'in_progress' })).toBe('live');
    expect(boardStateOf({ board: live.board, entriesError: false, roundsError: false, status: 'completed' })).toBe('concluded');
  });

  it('firstRoundPlayer: the one scored player while live, nobody otherwise', () => {
    const first = previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', false, 'first');
    expect(firstRoundPlayer(first.board, 'in_progress')).toBe(first.board!.rows.find((r) => r.played > 0)!.playerId);
    expect(firstRoundPlayer(first.board, 'completed')).toBeNull();
    expect(firstRoundPlayer(live.board, 'in_progress')).toBeNull();
    expect(firstRoundPlayer(null, 'in_progress')).toBeNull();
  });

  it('the offline copy, with and without a read time', () => {
    expect(offlineLabel('4:12 PM')).toBe('Offline · from 4:12 PM');
    expect(offlineLabel(null)).toBe('Offline');
    expect(offlineBanner('4:12 PM').map((p) => p.text).join('')).toBe('You’re offline. This is the board from 4:12 PM. It updates when you’re back.');
    expect(offlineBanner('4:12 PM')[0]).toEqual({ text: 'You’re offline.', bold: true });
  });
});

describe('the board v2 states on the coach’s phone (flag clubhouse_qualifier_board_v2)', () => {
  it('empty: the waiting card, then every entrant as a chip under Entered', () => {
    const data = previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', false, 'empty');
    wrap(<QualifierDetail data={data} writes={writes()} live={false} feed={feed} boardV2 />);
    const board = document.querySelector('.ch-qv2-board')!;
    expect(board.getAttribute('data-board-state')).toBe('empty');
    expect(text(board.querySelector('[data-ch-code="CH-09304"]'))).toContain('Awaiting first round');
    expect(text(board.querySelector('[data-ch-code="CH-09304"]'))).toContain(`${data.entrants} players entered. Standings appear once a player submits a round.`);
    const entered = board.querySelector('[data-zone="entered"]')!;
    expect(text(entered.querySelector('.ch-qv2-zpill'))).toBe('Entered');
    expect(entered.querySelectorAll('.ch-qv2-chip')).toHaveLength(data.entrants);
    expect(board.querySelector('.ch-qv2-widgets, .ch-qv2-race, .ch-qv2-card')).toBeNull();
    // The head still says the feed is live, with the read time.
    expect(text(board.querySelector('.ch-qf-feed'))).toBe(`Live · updated ${clockLabel(READ_AT)}`);
  });

  it('empty with the flag off: today’s card and no Entered zone', () => {
    const data = previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', false, 'empty');
    wrap(<QualifierDetail data={data} writes={writes()} live={false} feed={feed} />);
    expect(document.querySelector('[data-ch-code="CH-09304"]')).not.toBeNull();
    expect(document.querySelector('[data-zone="entered"], .ch-qv2-board')).toBeNull();
  });

  it('first round: one card, open on this visit; no widgets or race; the rest yet to post; the first-round insight', () => {
    const data = previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', false, 'first');
    const first = data.board!.rows.find((r) => r.played > 0)!;
    wrap(<QualifierDetail data={data} writes={writes()} live={false} feed={feed} boardV2 />);
    const board = document.querySelector('.ch-qv2-board')!;
    expect(board.getAttribute('data-board-state')).toBe('first');
    const cards = board.querySelectorAll('.ch-qv2-card');
    expect(cards).toHaveLength(1);
    expect(cards[0]!.querySelector('.ch-qv2-card__btn')!.getAttribute('aria-expanded')).toBe('true');
    expect(cards[0]!.querySelector('.ch-qv2-panel')).not.toBeNull();
    expect(board.querySelector('.ch-qv2-widgets, .ch-qv2-race')).toBeNull();
    expect(board.querySelector('[data-zone="yet"]')!.querySelectorAll('.ch-qv2-chip')).toHaveLength(data.entrants - 1);
    expect(text(board.querySelector('.ch-qv2-ins'))).toBe(`${first.name} posted the first round, a ${first.total}.`);
  });

  it('error, scores: the error card with Try again, and no feed in the head', () => {
    const data = { ...previewDetail(DETAIL_INDEX.live!, 'coach'), roundsError: true, board: null };
    wrap(<QualifierDetail data={data} writes={writes()} live={false} feed={feed} boardV2 />);
    const board = document.querySelector('.ch-qv2-board')!;
    expect(text(board.querySelector('[data-ch-code="CH-09204"]'))).toContain('Scores didn’t load');
    expect(text(board.querySelector('[data-ch-code="CH-09204"]'))).toContain('The field isn’t shown without its scores, so nobody reads a wrong order.');
    expect([...board.querySelectorAll('button')].map(text)).toContain('Try again');
    expect(board.querySelector('.ch-qf-feed')).toBeNull();
    expect(board.querySelector('.ch-qv2-card')).toBeNull();
  });

  it('error, field: "The field didn’t load"', () => {
    const data = { ...previewDetail(DETAIL_INDEX.live!, 'coach'), entriesError: true, board: null, entrants: 0 };
    wrap(<QualifierDetail data={data} writes={writes()} live={false} feed={feed} boardV2 />);
    expect(text(document.querySelector('.ch-qv2-board [data-ch-code="CH-09203"]'))).toContain('The field didn’t load');
  });

  it('offline: the pill, the head and the banner say so with the read time; back online re-reads the page', () => {
    const data = previewDetail(DETAIL_INDEX.live!, 'coach');
    wrap(<QualifierDetail data={data} writes={writes()} live={false} feed={feed} boardV2 />);
    expect(document.querySelector('.ch-qv2-offline')).toBeNull();
    act(() => {
      online = false;
      window.dispatchEvent(new Event('offline'));
    });
    const at = clockLabel(READ_AT);
    expect(text(document.querySelector('.ch-qv2-pill'))).toBe('Offline');
    expect(text(document.querySelector('.ch-qv2-board .ch-qf-feed'))).toBe(`Offline · from ${at}`);
    expect(text(document.querySelector('.ch-qv2-offline'))).toBe(`You’re offline. This is the board from ${at}. It updates when you’re back.`);
    expect(document.querySelector('.ch-qv2-board')!.hasAttribute('data-offline')).toBe(true);
    // The board itself stays, frozen.
    expect(document.querySelectorAll('.ch-qv2-card').length).toBe(data.board!.rows.length);
    expect(nav.refresh).not.toHaveBeenCalled();
    act(() => {
      online = true;
      window.dispatchEvent(new Event('online'));
    });
    expect(document.querySelector('.ch-qv2-offline')).toBeNull();
    expect(text(document.querySelector('.ch-qv2-pill'))).toBe('Live');
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it('offline: a player on the course says when they were last heard from, not "thru"', () => {
    const data = previewDetail(DETAIL_INDEX.live!, 'coach');
    const row = data.board!.rows[0]!;
    const heard = new Date();
    const lane = { roundId: 'x', playerId: row.playerId, name: row.name, initials: 'AB', roundType: 'qualifier', qualifierId: data.id, qualifierRound: 2, courseId: null, courseName: null, roundDate: '2026-12-16', holesPlanned: 18, startPosition: 1, currentHole: 12, share: 'coach', phase: 'on_course', thru: 12, toPar: -1, strokes: null, holes: [], lastHoleAt: null, heardAt: heard.toISOString(), startedAt: null, endedAt: null, seq: 1, source: 'tracking' };
    wrap(<QualifierDetail data={data} writes={writes()} live={false} feed={feed} boardV2 onCourse={{ snapshot: { lanes: [lane] } as never, teamId: 't1', heldBack: false }} />);
    const line = () => text(document.querySelector('.ch-qv2-card[data-live] .ch-qv2-card__l'));
    expect(line()).toContain('thru 12');
    act(() => {
      online = false;
      window.dispatchEvent(new Event('offline'));
    });
    expect(line()).toBe(`On course at ${new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(heard)}`);
  });

  it('offline with the flag off: today’s board, no offline pill or banner', () => {
    online = false;
    wrap(<QualifierDetail data={previewDetail(DETAIL_INDEX.live!, 'coach')} writes={writes()} live={false} feed={feed} />);
    expect(document.querySelector('.ch-qv2-offline, .ch-qv2-pill')).toBeNull();
  });
});

describe('the board v2 loading skeleton (STATES.md, loading)', () => {
  it('flag on, a coach: the Zones + Race shape inside the route’s busy page', () => {
    render(
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      <ClubhouseMarker role="coach">
        <QualifierDetailSkeleton boardV2 />
      </ClubhouseMarker>,
    );
    const main = document.querySelector('main')!;
    expect(main.getAttribute('aria-label')).toBe('Loading the qualifier');
    expect(main.getAttribute('aria-busy')).toBe('true');
    const skel = main.querySelector('.ch-qfm-skel .ch-qv2-skel')!;
    expect(skel.querySelectorAll('.ch-qv2-tiles > div')).toHaveLength(4);
    expect(skel.querySelectorAll('.ch-qv2-widget')).toHaveLength(3);
    expect(skel.querySelectorAll('.ch-qv2-race')).toHaveLength(1);
    expect(skel.querySelectorAll('.ch-qv2-card')).toHaveLength(5);
    expect(main.querySelector('.ch-qfm-lb')).toBeNull();
  });

  it('flag on, a player: today’s phone skeleton', () => {
    render(
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      <ClubhouseMarker role="player">
        <QualifierDetailSkeleton boardV2 />
      </ClubhouseMarker>,
    );
    expect(document.querySelector('.ch-qv2-skel')).toBeNull();
    expect(document.querySelector('.ch-qfm-skel .ch-qfm-lb')).not.toBeNull();
  });

  it('flag off: today’s phone skeleton', () => {
    render(
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      <ClubhouseMarker role="coach">
        <QualifierDetailSkeleton />
      </ClubhouseMarker>,
    );
    expect(document.querySelector('.ch-qv2-skel')).toBeNull();
    expect(document.querySelector('.ch-qfm-skel .ch-qfm-lb')).not.toBeNull();
  });
});
