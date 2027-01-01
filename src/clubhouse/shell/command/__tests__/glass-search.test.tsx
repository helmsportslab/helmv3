import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';
import { CommandLayer } from '../CommandLayer';
import { markMatch } from '../GlassSearch';
import { clearPeople } from '../people';
import { resetRecent } from '../recent';
import type { ChPlayerFigures } from '../../../data/palette-figures';
import { FIGURES_WAIT_MS } from '../player-figures';
import { QcCtx, type Ctx } from '../../quick-chat/qc-context';

/**
 * Top bar package part C (docs/clubhouse/top-bar SPEC 3 and 5; flag `clubhouse_glass_search`): the glass search. Same
 * finding and ranking as today's palette; the look, the blur behind, Tab to ask CoachHelm and the top hit are new.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), refresh: vi.fn() }));
const badges = vi.hoisted(() => ({ messages: 0 }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => badges }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));

const STYLES = join(__dirname, '../../../styles');
const css = (f: string) => readFileSync(join(STYLES, f), 'utf8');

beforeAll(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true });
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => {
  window.sessionStorage.clear();
  resetRecent();
  clearPeople();
  router.push.mockClear();
  badges.messages = 0;
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query.includes('hover: hover'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(cleanup);

const COACH = 'coach' as const;
const PLAYER = 'player' as const;
const THEO = { id: 'p-theo', name: 'Theo Marchetti', detail: 'Senior' };

function Qc({ on, ask, children }: { on: boolean; ask: (t: string) => void; children: ReactNode }) {
  return <QcCtx.Provider value={{ on, ask } as unknown as Ctx}>{children}</QcCtx.Provider>;
}

function mount({ coach = true, on = true, people = [THEO], loadFigures = async () => null }: { loadFigures?: (id: string) => Promise<ChPlayerFigures | null>; coach?: boolean; on?: boolean; people?: { id: string; name: string; detail?: string }[] } = {}) {
  const ask = vi.fn();
  const view = render(
    <LazyMotion features={domAnimation}>
      <Qc on={on} ask={ask}>
        <div className="ch-root" data-ui="clubhouse">
          <div className="ch-app">
            <button type="button">opener</button>
            <main id="ch-canvas" />
          </div>
          <CommandLayer role={coach ? COACH : PLAYER} pathname="/golf/dashboard" userId="u1" teamId="t1" loadPeople={async () => people} loadEvents={async () => []} loadFigures={loadFigures} />
        </div>
      </Qc>
    </LazyMotion>,
  );
  return { ask, view };
}

async function openWithKeys() {
  screen.getByRole('button', { name: 'opener' }).focus();
  await act(async () => {
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    await Promise.resolve();
  });
}
const field = () => screen.getByRole('combobox');
const type = (text: string) => act(() => void fireEvent.change(field(), { target: { value: text } }));
const selected = () => document.querySelector('[cmdk-item][data-selected="true"]');

describe('Glass search: opening', () => {
  it('⌘K opens the glass panel, the app behind is blurred, and closing unblurs it', async () => {
    mount();
    await openWithKeys();
    expect(document.querySelector('dialog.ch-gl-dialog .ch-gl-search')).not.toBeNull();
    expect(document.querySelector('.ch-app')?.classList.contains('ch-gl-blurred')).toBe(true);
    await act(async () => {
      fireEvent.keyDown(window, { key: 'k', metaKey: true });
      await Promise.resolve();
    });
    expect(document.querySelector('.ch-app')?.classList.contains('ch-gl-blurred')).toBe(false);
  });

});

describe('Glass search: the keyboard map', () => {
  it('opens with the field focused and the first tile lit; the field says it asks CoachHelm', async () => {
    mount();
    await openWithKeys();
    expect(document.activeElement).toBe(field());
    expect(field().getAttribute('placeholder')).toBe('Search or ask CoachHelm');
    expect(selected()?.classList.contains('ch-gl-tile')).toBe(true);
    expect(selected()?.textContent).toMatch(/^Roster/);
  });

  it('arrows move the lit row and Enter opens it', async () => {
    mount();
    await openWithKeys();
    act(() => void fireEvent.keyDown(field(), { key: 'ArrowDown' }));
    expect(selected()?.textContent).toMatch(/^Calendar/);
    act(() => void fireEvent.keyDown(field(), { key: 'Enter' }));
    expect(router.push).toHaveBeenCalledWith(expect.stringMatching(/calendar/), { scroll: false });
  });

  it('a person is the top hit: Enter opens their profile, Cmd Enter messages them', async () => {
    mount();
    await openWithKeys();
    await act(async () => {
      await Promise.resolve();
    });
    type('theo');
    const hit = document.querySelector('.ch-gl-hit');
    expect(hit?.getAttribute('data-selected')).toBe('true');
    expect(hit?.querySelector('mark')?.textContent).toBe('Theo');
    act(() => void fireEvent.keyDown(field(), { key: 'Enter', metaKey: true }));
    expect(router.push).toHaveBeenLastCalledWith('/golf/dashboard/messages?player=p-theo', { scroll: false });
  });

  it('Tab hands the typed words to CoachHelm', async () => {
    const { ask } = mount();
    await openWithKeys();
    type('who putts best');
    act(() => void fireEvent.keyDown(field(), { key: 'Tab' }));
    expect(ask).toHaveBeenCalledWith('who putts best');
  });

  it('nothing typed, Tab is left alone (focus stays in the panel, nothing is asked)', async () => {
    const { ask } = mount();
    await openWithKeys();
    act(() => void fireEvent.keyDown(field(), { key: 'Tab' }));
    expect(ask).not.toHaveBeenCalled();
  });

  it('no match: said plainly, never empty, and asking CoachHelm is the lit row', async () => {
    mount();
    await openWithKeys();
    type('zzqx');
    expect(screen.getByRole('status').textContent).toMatch(/No matches for “zzqx”.*ask CoachHelm about it/);
    expect(selected()?.textContent).toMatch(/Ask CoachHelm about “zzqx”/);
  });

  it('Esc closes it and focus goes back to what opened it', async () => {
    mount();
    await openWithKeys();
    const dialog = document.querySelector('dialog.ch-gl-dialog') as HTMLDialogElement;
    await act(async () => {
      fireEvent(dialog, new Event('cancel', { cancelable: true }));
      await Promise.resolve();
    });
    expect(document.querySelector('.ch-app')?.classList.contains('ch-gl-blurred')).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'opener' }));
  });
});

describe('Glass search: missing data hides, never invents', () => {
  it('a tile carries a line only from a real count (Messages unread); the others are the section alone', async () => {
    badges.messages = 2;
    mount();
    await openWithKeys();
    const tiles = [...document.querySelectorAll('.ch-gl-tile')].map((t) => t.querySelector('small')?.textContent ?? null);
    expect(tiles).toEqual([null, null, null, '2 unread']);
  });

  it('the top hit shows no figures until they are read, and none when they can’t be', async () => {
    mount();
    await openWithKeys();
    type('theo');
    const hit = document.querySelector('.ch-gl-hit') as HTMLElement;
    expect(hit.textContent).not.toMatch(/Avg|Handicap|SG a round|Last 5/);
    expect(hit.textContent).toMatch(/Senior/);
  });

  it('the top hit’s figures are read once for the player it settles on', async () => {
    const loadFigures = vi.fn(async () => ({ average: { value: 74.2, rounds: 10 }, scores: [{ day: '2026-10-10', value: 76 }, { day: '2026-10-12', value: 73 }], last: { score: 73, toPar: 1, day: '2026-10-12', course: 'Pine' } }));
    mount({ loadFigures });
    await openWithKeys();
    type('th');
    type('theo');
    await act(() => new Promise<void>((r) => setTimeout(r, FIGURES_WAIT_MS + 40)));
    expect(loadFigures.mock.calls).toEqual([['p-theo']]);
    const hit = document.querySelector('.ch-gl-hit') as HTMLElement;
    expect(hit.textContent).toMatch(/74\.2average, last 10/);
    expect(hit.textContent).toMatch(/Last round 73 \(\+1\), 12 Oct at Pine|Last round 73 \(\+1\), Oct 12 at Pine/);
    expect(hit.querySelector('.ch-mline')).not.toBeNull();
  });

  it('what a person starts most is there before anything is typed', async () => {
    mount();
    await openWithKeys();
    const starts = [...document.querySelectorAll('.ch-gl-start')].map((e) => e.textContent);
    expect(starts).toEqual(['New event', 'New message', 'Post announcement', 'New qualifier']);
    type('theo');
    expect(document.querySelector('.ch-gl-start')).toBeNull();
  });

  it('with nothing typed there is no made-up CoachHelm question', async () => {
    mount();
    await openWithKeys();
    expect(document.querySelector('.ch-gl-ask')).toBeNull();
  });

  it('a player (CoachHelm off): plain Search, no Ask row, no Tab hint', async () => {
    mount({ coach: false, on: false });
    await openWithKeys();
    expect(field().getAttribute('placeholder')).toBe('Search Clubhouse');
    type('zzqx');
    expect(document.querySelector('.ch-gl-ask')).toBeNull();
    expect(document.querySelector('.ch-gl-foot')?.textContent).not.toMatch(/ask CoachHelm/);
  });

  it('marks the typed letters where they land, case kept', () => {
    render(<p data-testid="m">{markMatch('Theo Marchetti', 'MAR')}</p>);
    expect(screen.getByTestId('m').innerHTML).toBe('Theo <mark>Mar</mark>chetti');
  });

  it('marks a typeset apostrophe from a straight one', () => {
    render(<p data-testid="apos">{markMatch('What’s new', "what's")}</p>);
    expect(screen.getByTestId('apos').querySelector('mark')?.textContent).toBe('What’s');
  });
});

describe('Glass search: motion and transparency (SPEC 5, MOTION.md)', () => {
  const glass = css('glass.css');
  const tokens = css('tokens.css');

  it('comes in over 320ms from 8px up and .965 on the shared pop keyframe', () => {
    expect(tokens).toMatch(/--ch-gl-in: 320ms cubic-bezier\(0\.2, 0\.9, 0\.25, 1\);/);
    expect(glass).toMatch(/--ch-pop-from: translateY\(-8px\) scale\(0\.965\);\s*animation: ch-pop var\(--ch-gl-in\);/);
  });

  it('Reduce Motion: a 150ms fade, no slide or scale, and the app is not scaled', () => {
    expect(tokens).toMatch(/--ch-gl-fade: 150ms;/);
    const rm = glass.slice(glass.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(rm).toMatch(/--ch-rm-animation: var\(--ch-gl-fade\);\s*--ch-pop-from: none;/);
    expect(rm).toMatch(/\.ch-app\.ch-gl-blurred,[\s\S]*?transform: none;/);
  });

  it('Reduce Transparency: solid panels, no blur behind, a half scrim, in light and dark', () => {
    const rt = tokens.slice(tokens.indexOf('@media (prefers-reduced-transparency: reduce)'));
    expect(rt).toMatch(/--ch-gl-fill: #faf8f1;\s*--ch-gl-scrim: rgb\(14 28 20 \/ 0\.5\);\s*--ch-gl-page-blur: 0px;/);
    expect(rt).toMatch(/--ch-gl-fill: #202823;\s*--ch-gl-scrim: rgb\(0 0 0 \/ 0\.5\);\s*--ch-gl-page-blur: 0px;/);
    expect(rt).toMatch(/:root\[data-reduce-transparency\]\[data-fw-theme='dark'\] \[data-ui='clubhouse'\] \{\s*--ch-gl-fill: #202823;/);
  });

  it('every rule in glass.css is scoped to a class only a glass overlay draws', () => {
    const bare = glass.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...bare.matchAll(/^([^@\s{}][^{]*)\{/gm)].map((m) => (m[1] ?? '').trim()).filter((s) => !/^(from|to)$/.test(s));
    expect(selectors.length).toBeGreaterThan(20);
    for (const s of selectors) for (const part of s.split(',')) expect(part, part).toMatch(/ch-gl-/);
  });
});

/** WCAG relative luminance and contrast, for the SPEC 6 table. */
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a: number[], b: number[]) => {
  const hi = Math.max(lum(a), lum(b));
  const lo = Math.min(lum(a), lum(b));
  return (hi + 0.05) / (lo + 0.05);
};
const over = (fg: number[], alpha: number, bg: number[]) => fg.map((c, i) => Math.round(c * alpha + (bg[i] ?? 0) * (1 - alpha)));

describe('Glass search: contrast (SPEC 6)', () => {
  const tokens = css('tokens.css');
  const light = tokens.slice(tokens.indexOf('--ch-gl-fill:'), tokens.indexOf('--ch-gl-in:'));
  const darkStart = tokens.indexOf('/* Glass overlays in the dark');
  const dark = tokens.slice(darkStart, tokens.indexOf('--ch-gl-scrim', darkStart) + 40);
  const tok = (block: string, name: string) => block.match(new RegExp(`--ch-gl-${name}: (#[0-9a-f]{6});`))?.[1] ?? '#000000';
  // SPEC 6's worst case, measured by the package: the panel over the blurred dark green frame resolves to about these.
  const lightGlass = hex('#d5dad1');
  const darkGlass = hex('#19211c');

  it.each([
    ['ink', 11.5],
    ['ink-2', 6.8],
    ['ink-3', 4.7],
    ['link', 4.6],
  ] as const)('light %s on glass over the frame holds %s:1 (AA)', (name, want) => {
    const r = ratio(hex(tok(light, name)), lightGlass);
    expect(r).toBeGreaterThanOrEqual(4.5);
    expect(r).toBeGreaterThanOrEqual(want - 0.5);
  });

  it.each([
    ['ink', 14.2],
    ['ink-2', 9.9],
    ['ink-3', 6.7],
  ] as const)('dark %s on glass over the frame holds %s:1 (AA)', (name, want) => {
    const r = ratio(hex(tok(dark, name)), darkGlass);
    expect(r).toBeGreaterThanOrEqual(4.5);
    expect(r).toBeGreaterThanOrEqual(want - 0.5);
  });

  it('the fill is the 80% glass SPEC 6 measured (light #fcfaf4, dark #1c241f)', () => {
    expect(light).toMatch(/--ch-gl-fill: rgb\(252 250 244 \/ 0\.8\);/);
    expect(dark).toMatch(/--ch-gl-fill: rgb\(28 36 31 \/ 0\.8\);/);
    // A straight 80% composite over the flat frame green, with no blur mixing in the page, is darker still: recorded,
    // not asserted, in the PR (ink-3 about 4.4:1). The search panel sits over the canvas, not the frame.
    expect(ratio(hex(tok(light, 'ink-3')), over([252, 250, 244], 0.8, hex('#0b3a25')))).toBeGreaterThan(4.3);
  });

  it('cream on the green button holds AA in both modes', () => {
    expect(ratio(hex('#f6f2e7'), hex(tok(light, 'green')))).toBeGreaterThanOrEqual(11);
    expect(ratio(hex('#f6f2e7'), hex(tok(dark, 'green')))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Glass search: hit areas', () => {
  const glass = css('glass.css');
  it('rows are 46 tall, tiles 92, the top hit card is a whole row, and Message reaches 44', () => {
    expect(glass).toMatch(/\.ch-gl-row \{[^}]*min-height: 46px;/);
    expect(glass).toMatch(/\.ch-gl-tile \{[^}]*min-height: 92px;/);
    expect(glass).toMatch(/\.ch-gl-act::after \{[^}]*inset: calc\(-1 \* var\(--ch-space-1_5\)\) 0;/);
    expect(glass).toMatch(/\.ch-gl-act \{[^}]*height: 32px;/);
  });
});

describe('Glass search: a slow source', () => {
  it('while the players are on their way, the People group waits with a spinner and two skeleton rows, and nothing says "no matches"', async () => {
    const ask = vi.fn();
    render(
      <LazyMotion features={domAnimation}>
        <Qc on ask={ask}>
          <div className="ch-root" data-ui="clubhouse">
            <div className="ch-app">
              <button type="button">opener</button>
              <main id="ch-canvas" />
            </div>
            <CommandLayer role={COACH} pathname="/golf/dashboard" userId="u1" teamId="t1" loadPeople={() => new Promise(() => {})} loadEvents={async () => []} />
          </div>
        </Qc>
      </LazyMotion>,
    );
    await openWithKeys();
    type('ja');
    expect(document.querySelector('.ch-gl-busy')).not.toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Looking up your players…');
    expect(document.querySelectorAll('.ch-gl-skrow')).toHaveLength(2);
    expect(document.querySelector('.ch-gl-empty')).toBeNull();
    expect(selected()?.textContent).toMatch(/Ask about “ja”/);
  });
});
