// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RD-006 PR 2 (C-1 to C-4): the sheet wears Ask's option A. Its header is one row that never changes: the brass wheel, the
 * name, New chat (dimmed while the sheet is fresh), the way into Ask with its name, Close. The activity island is not in it.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/sheet-drag', () => ({ sheetSettleHaptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
// Today's thread is still being read for the whole test: the starts must show anyway.
vi.mock('../earlier-today', () => ({ readTodayThread: vi.fn(() => new Promise(() => undefined)), isoDay: () => '2026-12-17' }));
vi.mock('../useDictation', () => ({ useDictation: () => ({ available: false, on: false, toggle: () => {} }) }));
const turn = vi.hoisted(() => ({ busy: false, id: null as string | null }));
const fakeChat = vi.hoisted(() => () => ({
  messages: [],
  status: 'ready',
  error: undefined,
  busy: turn.busy,
  conversationId: turn.id,
  context: [],
  addContext: () => {},
  removeContext: () => {},
  send: () => {},
  stop: () => {},
  retry: () => {},
  newConversation: () => {},
  approve: () => {},
  deny: () => {},
}));
vi.mock('@/hooks/coachhelm/useCoachHelmChat', () => ({ useCoachHelmChat: fakeChat }));

import { ClubhouseMarker } from '../../context';
import { QcCtx, type Ctx } from '../qc-context';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../__tests__/_scan';
import QuickChatSession from '../QuickChatSession';

const COACH = 'coach' as const;
const SCREEN = 844;

/** jsdom has no layout: the panel stands on the viewport, the composer at its resting place. */
function stubLayout() {
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: SCREEN });
  const geometry = (el: HTMLElement) => {
    // The composer's offset is from the panel (717 + the panel's 50 = 767 on the screen).
    if (el.classList.contains('cmp')) return { top: 717, height: 44 };
    if (el.id === 'ch-qc-panel') return { top: 50, height: 786 };
    return null;
  };
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return geometry(this)?.top ?? 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return geometry(this)?.height ?? 0;
  });
  // Only the panel is positioned: every other element's offsets are taken from it, and the panel's from the viewport.
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
    return this.id === 'ch-qc-panel' ? null : (document.getElementById('ch-qc-panel') as HTMLElement | null);
  });
}

function stubViewport(width = 390) {
  const vv = Object.assign(new EventTarget(), { width, height: SCREEN, offsetTop: 0, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: vv });
  return vv;
}

const ctx = (over: Partial<Ctx> = {}): Ctx => ({
  pathname: '/golf/dashboard/calendar',
  on: true,
  open: true,
  setOpen: () => {},
  toggle: () => {},
  warm: () => {},
  run: { state: 'idle', label: '' },
  setRun: () => {},
  flag: false,
  setFlag: () => {},
  keyRef: { current: null },
  session: null,
  setSession: () => {},
  ...over,
});

function show() {
  const key = document.createElement('span');
  document.body.appendChild(key);
  return render(
    <ClubhouseMarker role={COACH}>
      <QcCtx.Provider value={ctx({ keyRef: { current: key }, session: turn.id ? ({ conversationId: turn.id } as never) : null })}>
        <QuickChatSession open onClose={() => {}} looking={{ label: 'Calendar', playerId: null, playerName: null }} pathname="/golf/dashboard/calendar" />
      </QcCtx.Provider>
    </ClubhouseMarker>,
  );
}
const panel = () => document.getElementById('ch-qc-panel') as HTMLElement;

beforeEach(() => {
  turn.busy = false;
  turn.id = null;
  Element.prototype.animate = (() => ({ cancel() {}, finish() {}, commitStyles() {}, finished: Promise.resolve(), onfinish: null, playbackRate: 1 })) as never;
  stubLayout();
  stubViewport();
  window.matchMedia = ((query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** The header's row, as a coach sees it: each control by its name, the title, and whether a wheel and an island are there. */
const header = () => {
  const h = panel().querySelector('.qc__h') as HTMLElement;
  return {
    h,
    names: Array.from(h.querySelectorAll('button, b')).map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim()),
    island: !!h.querySelector('.qc__isl, .ch-isl'),
    wheel: !!h.querySelector('.qc__mark svg'),
  };
};

describe('the option A sheet header', () => {
  it('takes option A’s scope, so Ask’s colours and type apply inside it', () => {
    show();
    expect(panel().classList.contains('ch-ask')).toBe(true);
    expect(panel().classList.contains('ch-ask-a')).toBe(true);
  });

  it('is the wheel, the name, New chat, Open in Ask and Close, in that order, with no island slot', () => {
    show();
    const { names, island, wheel } = header();
    expect(names).toEqual(['CoachHelm', 'New chat', 'Open in Ask', 'Close']);
    expect(wheel).toBe(true);
    expect(island).toBe(false);
  });

  it('shows the pill’s words on the phone as well (the label is visible text, not a hidden name)', () => {
    show();
    const label = panel().querySelector('.qc__full .qc__full-l') as HTMLElement;
    expect(label.textContent).toBe('Open in Ask');
    expect(css().includes('.qc__full-l { position: absolute')).toBe(false);
  });

  it('keeps New chat in the row while fresh, but not pressable; it comes alive once there is a conversation', () => {
    show();
    const key = () => panel().querySelector('.qc__new') as HTMLButtonElement;
    expect(key().disabled).toBe(true);
    cleanup();
    turn.id = 'c-1';
    show();
    expect(key().disabled).toBe(false);
  });

  it('is the same row while a turn is running: nothing joins it, nothing leaves it', () => {
    turn.id = 'c-1';
    show();
    const idle = header().names;
    cleanup();
    turn.busy = true;
    show();
    const working = header();
    expect(working.names).toEqual(idle);
    expect(working.island).toBe(false);
  });
});

const css = () => readFileSync(join(ROOT, 'styles/quick-chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const askA = () => readFileSync(join(ROOT, 'styles/coachhelm-ask-a.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('option A’s page rules stay on the page', () => {
  it('every one of them that reaches for the page’s bar and canvas excludes the sheet', () => {
    const rules = askA().match(/\.ch-root:has\([^)]*\)[^{,]*/g) ?? [];
    expect(rules.length).toBeGreaterThanOrEqual(10);
    for (const r of rules) expect(r, r).toContain(':has(.ch-ask-a:not(.qc))');
  });
});

describe('the header’s fixed type and its 44 targets', () => {
  it('title 17 and pill label 15 stay those sizes at any Text Size: the header pins the scalable pixel (C-4)', () => {
    expect(css()).toMatch(/\.qc__ttl \{[^}]*font: var\(--ch-type-qc-title\)/);
    expect(css()).toMatch(/\.qc__full \{[^}]*font: var\(--ch-type-qc-pill\)/);
    // The header sets the pixel to 1px and re-reads both roles under it (tokens.css; a custom property is substituted where declared).
    const tokens = readFileSync(join(ROOT, 'styles/tokens.css'), 'utf8');
    expect(tokens).toMatch(/--ch-type-qc-title: 600 calc\(17 \* var\(--ch-type-k\)\)/);
    expect(tokens).toMatch(/--ch-type-qc-pill: 500 calc\(15 \* var\(--ch-type-k\)\)/);
    expect(tokens).toMatch(/\.ch-qcs \.qc__h \{\s*--ch-type-k: calc\(1px \* 1\);\s*--ch-type-qc-title: 600 calc\(17 \* var\(--ch-type-k\)\)/);
  });

  it('New chat and Close are 44 by 44 boxes; the pill is 36 tall in a 44 reach', () => {
    expect(css()).toMatch(/\.qc :is\(\.qc__new, \.qc__x\) \{[^}]*width: 44px; height: 44px/);
    expect(css()).toMatch(/\.qc__full \{[^}]*height: 36px/);
    expect(css()).toMatch(/\.qc__full::after \{ inset: calc\(-1 \* var\(--ch-space-1\)\) calc\(-1 \* var\(--ch-space-1_5\)\)/);
  });
});
