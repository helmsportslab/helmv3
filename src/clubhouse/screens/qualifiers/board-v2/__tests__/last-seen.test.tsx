import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ channel: vi.fn(), removeChannel: vi.fn() }) }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn(), setQualifierRoundCourses: vi.fn(), updateGolfQualifierDetails: vi.fn(), updateQualifierStatus: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));

import { ToastProvider } from '../../../../ui/Toast';
import { ClubhouseMarker } from '../../../../shell/context';
import { QualifierDetail } from '../../QualifierDetail';
import { RANK_CHIP_MS } from '../../rank-slide';
import { freshSince, markOf, readSeen, replayPending, SEEN_AFTER_MS, seenBanner, seenKey, writeSeen, type ChFreshRound } from '../last-seen';
import { roundsSig, seenCookie, seenHintValue } from '../seen-hint';
import { renderToString } from 'react-dom/server';
import { ChPhoneHintProvider } from '../../../../lib/use-phone';
import { resetBoardMotion } from '../motion';
import { DETAIL_INDEX, previewDetail } from '../../../../preview/fixtures-qualifiers';

const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
const REDUCE = '(prefers-reduced-motion: reduce)';
const real = window.matchMedia;
let reduce = false;

type Call = { el: Element; frames: Keyframe[] };
let calls: Call[] = [];
const realRect = HTMLElement.prototype.getBoundingClientRect;
const proto = Element.prototype as Element & { animate?: unknown; getAnimations?: unknown };
const realAnimate = proto.animate;
const realGetAnimations = proto.getAnimations;

const clearCookies = () => document.cookie.split(';').forEach((c) => (document.cookie = `${c.split('=')[0]!.trim()}=; path=/; max-age=0`));

beforeEach(() => {
  reduce = false;
  localStorage.clear();
  clearCookies();
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE || (q === REDUCE && reduce) })) as typeof window.matchMedia;
  calls = [];
  resetBoardMotion();
  proto.animate = function (this: Element, frames: Keyframe[]) {
    calls.push({ el: this, frames });
    return { cancel: () => {} } as unknown as Animation;
  };
  proto.getAnimations = () => [];
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const i = [...document.querySelectorAll('[data-rank-id]')].indexOf(this);
    return { top: i < 0 ? 0 : i * 72, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  };
});
afterEach(() => {
  window.matchMedia = real;
  HTMLElement.prototype.getBoundingClientRect = realRect;
  proto.animate = realAnimate;
  proto.getAnimations = realGetAnimations;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  cleanup();
});

const before = () => previewDetail(DETAIL_INDEX.live!, 'coach');
const after = () => previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', true);
const writes = () => ({ create: vi.fn(), saveEdit: vi.fn(), saveRules: vi.fn(async () => ({ success: true })), setStatus: vi.fn(async () => ({ success: true })), courses: vi.fn(async () => []), tees: vi.fn(async () => []) });
const feed = { feed: 'live' as const, updatedAt: new Date('2026-09-28T16:12:00').getTime() };
const text = (el: Element | null) => el!.textContent!.replace(/\s+/g, ' ').trim();

type ShowOptions = { role?: 'coach' | 'player'; userId?: string | null; boardV2?: boolean; seenHint?: string | null };
const tree = (data: ReturnType<typeof after>, { role = 'coach', userId = 'u1', boardV2 = true, seenHint = null }: ShowOptions = {}): ReactNode => (
  <ClubhouseMarker role={role} userId={userId}>
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <QualifierDetail data={data} writes={writes()} live={false} feed={feed} boardV2={boardV2} seenHint={seenHint} />
        </div>
      </ToastProvider>
    </LazyMotion>
  </ClubhouseMarker>
);
const show = (data: ReturnType<typeof after>, opts: ShowOptions = {}) => render(tree(data, opts));
const seed = (userId: string, data = before(), qualifierId = data.id) => writeSeen(userId, qualifierId, markOf(data.board!, 1));
const banner = () => document.querySelector('.ch-qv2-newb');
const newCards = () => [...document.querySelectorAll('.ch-qv2-card[data-new]')].map((c) => c.closest('[data-rank-id]')!.getAttribute('data-rank-id'));

describe('the last-seen mark (DATA-CONTRACT.md fallback: localStorage per coach and qualifier)', () => {
  it('is keyed per coach and per qualifier, and reads back what was written', () => {
    expect(seenKey('u1', 'q1')).toBe('ch.qv2.seen.u1.q1');
    const mark = markOf(before().board!, 5);
    writeSeen('u1', 'q1', mark);
    expect(readSeen('u1', 'q1')).toEqual(mark);
    expect(readSeen('u2', 'q1')).toBeNull();
    expect(readSeen('u1', 'q2')).toBeNull();
    expect(mark.order).toEqual(before().board!.rows.filter((r) => r.played > 0).map((r) => r.playerId));
  });

  it('a malformed or blocked store reads as no mark, and a refused write does not throw', () => {
    localStorage.setItem(seenKey('u1', 'q1'), '{"at":"x"}');
    expect(readSeen('u1', 'q1')).toBeNull();
    localStorage.setItem(seenKey('u1', 'q1'), 'not json');
    expect(readSeen('u1', 'q1')).toBeNull();
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(readSeen('u1', 'q1')).toBeNull();
    expect(() => writeSeen('u1', 'q1', markOf(before().board!, 1))).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });

  it('freshSince: rounds not in the mark, and rounds whose strokes changed since (a correction)', () => {
    const was = markOf(before().board!, 1);
    const now = after().board!;
    const fresh = freshSince(now, was);
    expect(fresh).toHaveLength(3);
    expect(fresh.every((f) => f.number === 3)).toBe(true);
    expect(freshSince(before().board!, was)).toEqual([]);
    const first = before().board!.rows[0]!.rounds[0]!;
    const corrected = { ...was, rounds: { ...was.rounds, [first.id]: (first.total ?? 0) + 1 } };
    expect(freshSince(before().board!, corrected)).toEqual([expect.objectContaining({ playerId: before().board!.rows[0]!.playerId, total: first.total })]);
  });

  it('seenBanner: the copy in STATES.md', () => {
    const f = (name: string, total: number): ChFreshRound => ({ playerId: name, name, number: 1, total });
    const join = (s: ReturnType<typeof seenBanner>) => s.map((p) => p.text).join('');
    expect(join(seenBanner([f('Eli Brandt', 68)], false))).toBe('1 new round since you last looked. Eli Brandt, 68');
    expect(seenBanner([f('Eli Brandt', 68)], false)[0]).toEqual({ text: '1 new round since you last looked.', bold: true });
    expect(join(seenBanner([f('Eli Brandt', 68), f('Ava Lindqvist', 72), f('Jonah Okafor', 75)], false))).toBe('3 new rounds since you last looked. Eli Brandt 68, Ava Lindqvist 72 and 1 more');
    expect(join(seenBanner([f('Eli Brandt', 68), f('Ava Lindqvist', 72)], false))).toBe('2 new rounds since you last looked. Eli Brandt 68 and Ava Lindqvist 72');
    expect(join(seenBanner([f('Theo Marchetti', 73)], true))).toBe('First round in. Theo Marchetti, 73');
    expect(seenBanner([], false)).toEqual([]);
  });
});

describe('new since you last looked on the board (STATES.md, SPEC §7, MOTION.md)', () => {
  it('no mark yet: nothing is new; the mark is written after 3 s on the board', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const data = after();
    show(data);
    expect(banner()).toBeNull();
    expect(newCards()).toEqual([]);
    expect(readSeen('u1', data.id)).toBeNull();
    act(() => void vi.advanceTimersByTime(SEEN_AFTER_MS));
    expect(readSeen('u1', data.id)?.rounds).toEqual(markOf(data.board!, 0).rounds);
  });

  it('rounds since the mark: the banner, New tags, "Posted" lines, the replay; and never twice', () => {
    seed('u1');
    const data = after();
    const fresh = freshSince(data.board!, markOf(before().board!, 1));
    const view = show(data);
    expect(text(banner())).toMatch(/^3 new rounds since you last looked\. \S.* and 1 more$/);
    expect(banner()!.getAttribute('role')).toBe('status');
    expect(newCards().sort()).toEqual([...new Set(fresh.map((f) => f.playerId))].sort());
    for (const f of fresh) {
      const card = document.querySelector(`[data-rank-id="${f.playerId}"] .ch-qv2-card`)!;
      expect(card.querySelector('.ch-qv2-newtag')?.textContent).toBe('New');
      expect(text(card.querySelector('.ch-qv2-card__l[data-new]'))).toBe(`Posted ${f.total}`);
    }
    // The replay: the banner drops in, the movers start from the order last seen, each new round's dot pops.
    expect(calls.some((c) => c.el === banner())).toBe(true);
    for (const f of fresh) expect(calls.some((c) => c.el.matches(`[data-rank-id="${f.playerId}"] .ch-qv2-dots i[data-n="${f.number}"]`))).toBe(true);
    const moved = calls.filter((c) => c.el.matches('.ch-qv2-item'));
    expect(moved.length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.ch-qv2-board .ch-qf-rankchip').length).toBeGreaterThan(0);
    // Leaving writes the mark, so the same rounds are not news again.
    view.unmount();
    calls = [];
    show(after());
    expect(banner()).toBeNull();
    expect(newCards()).toEqual([]);
  });

  it('keyed per coach: another coach’s mark on this device is not this coach’s', () => {
    seed('u2');
    show(after(), { userId: 'u1' });
    expect(banner()).toBeNull();
    expect(newCards()).toEqual([]);
  });

  it('first ever: a mark with no rounds, then one round in', () => {
    const empty = previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', false, 'empty');
    writeSeen('u1', empty.id, markOf(empty.board!, 1));
    show(previewDetail(DETAIL_INDEX.live!, 'coach', 'jonah', false, 'first'));
    expect(text(banner())).toMatch(/^First round in\. .+, \d+$/);
  });

  it('Reduce Motion: the banner and tags show, nothing moves, the rank chips stay', async () => {
    reduce = true;
    seed('u1');
    show(after());
    expect(banner()).not.toBeNull();
    expect(newCards().length).toBe(3);
    expect(calls.filter((c) => c.el.closest('.ch-qv2-board'))).toHaveLength(0);
    const chips = document.querySelectorAll('.ch-qv2-board .ch-qf-rankchip').length;
    expect(chips).toBeGreaterThan(0);
    await act(() => new Promise((r) => setTimeout(r, RANK_CHIP_MS + 100)));
    expect(document.querySelectorAll('.ch-qv2-qchip')).toHaveLength(chips);
  });

  it('the banner goes once it is scrolled past', () => {
    type Cb = (e: Partial<IntersectionObserverEntry>[]) => void;
    const watched = new Map<Element, Cb>();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private cb: Cb) {}
        observe(el: Element) {
          watched.set(el, this.cb);
        }
        unobserve() {}
        disconnect() {}
        takeRecords() {
          return [];
        }
      },
    );
    const fire = (e: Partial<IntersectionObserverEntry>[]) => watched.get(banner()!)!(e);
    seed('u1');
    show(after());
    expect(banner()).not.toBeNull();
    // Below the fold is not past it.
    act(() => fire([{ isIntersecting: false, boundingClientRect: { bottom: 900 } as DOMRect, rootBounds: { top: 0 } as DOMRect }]));
    expect(banner()).not.toBeNull();
    act(() => fire([{ isIntersecting: false, boundingClientRect: { bottom: -10 } as DOMRect, rootBounds: { top: 0 } as DOMRect }]));
    expect(banner()).toBeNull();
    // The cards keep their tags for the visit.
    expect(newCards().length).toBe(3);
  });

  it('flag off, a player, or no signed-in user: nothing is read or written', () => {
    seed('u1');
    const data = after();
    const marked = localStorage.getItem(seenKey('u1', data.id));
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const player = previewDetail(DETAIL_INDEX.live!, 'player', 'jonah', true);
    for (const [d, opts] of [
      [data, { boardV2: false }],
      [player, { role: 'player' as const }],
      [data, { userId: null }],
    ] as const) {
      const v = show(d, opts);
      expect(banner()).toBeNull();
      expect(newCards()).toEqual([]);
      v.unmount();
    }
    expect(set).not.toHaveBeenCalled();
    expect(localStorage.getItem(seenKey('u1', data.id))).toBe(marked);
    set.mockRestore();
  });
});

describe('the server hint (a reload draws the board once, in the order the coach last saw it)', () => {
  const hint = (userId: string, data = before()) => seenHintValue(userId, markOf(data.board!, 0).rounds);

  it('roundsSig: the same rounds in any order give the same eight characters, and a changed score gives another', () => {
    expect(roundsSig({ a: 70, b: 72 })).toBe(roundsSig({ b: 72, a: 70 }));
    expect(roundsSig({ a: 70, b: 72 })).toMatch(/^[0-9a-f]{8}$/);
    expect(roundsSig({ a: 70, b: 72 })).not.toBe(roundsSig({ a: 70, b: 73 }));
    expect(roundsSig({ a: 70 })).not.toBe(roundsSig({ a: 70, b: null }));
    expect(roundsSig({ a: null })).not.toBe(roundsSig({ a: 0 }));
    expect(seenHintValue('abcdef123456', { a: 70 })).toBe(`abcdef12.${roundsSig({ a: 70 })}`);
  });

  it('writing the mark leaves the cookie the route reads: this coach, the rounds seen, nothing else', () => {
    const data = before();
    writeSeen('u1', data.id, markOf(data.board!, 1));
    expect(document.cookie).toContain(`${seenCookie(data.id)}=${hint('u1', data)}`);
    expect(document.cookie).not.toMatch(/Sofia|Theo|Jonah/);
  });

  it('replayPending: only for this coach, and only when the board is not the one seen', () => {
    const b = after().board!;
    expect(replayPending(null, 'u1', b)).toBe(false);
    expect(replayPending(hint('u1'), null, b)).toBe(false);
    expect(replayPending(hint('u1'), 'u1', null)).toBe(false);
    expect(replayPending(hint('u1'), 'u1', b)).toBe(true);
    expect(replayPending(hint('u1', after()), 'u1', b)).toBe(false);
    expect(replayPending(hint('u2'), 'u1', b)).toBe(false);
    expect(replayPending('garbage', 'u1', b)).toBe(false);
  });

  it('the server draws the board held back when there is something to replay, and whole otherwise', () => {
    // As the server does: the phone layout from the device's cookie, the hint from the route.
    const held = (seenHint: string | null, o: ShowOptions = {}) => renderToString(<ChPhoneHintProvider phone>{tree(after(), { seenHint, ...o })}</ChPhoneHintProvider>);
    expect(held(null)).toContain('ch-qv2-board');
    expect(held(hint('u1'))).toContain('data-qv2-pending');
    expect(held(null)).not.toContain('data-qv2-pending');
    expect(held(hint('u1', after()))).not.toContain('data-qv2-pending');
    expect(held(hint('u2'))).not.toContain('data-qv2-pending');
    // A player's own phone has no v2 board to hold back (the route gates it to coaches; the board does too).
    const player = previewDetail(DETAIL_INDEX.live!, 'player', 'jonah', true);
    expect(renderToString(<ChPhoneHintProvider phone>{tree(player, { role: 'player', seenHint: hint('u1') })}</ChPhoneHintProvider>)).not.toContain('data-qv2-pending');
  });

  it('the browser lets go of it as the page hydrates, and the replay starts from the old order', () => {
    seed('u1');
    show(after(), { seenHint: hint('u1') });
    expect(document.querySelector('.ch-qv2-board')!.hasAttribute('data-qv2-pending')).toBe(false);
    expect(banner()).not.toBeNull();
    expect(calls.some((c) => c.el.matches('.ch-qv2-item'))).toBe(true);
  });
});
