import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * The Ask composer's `@` picker (P013, CH-13821) where it is hosted outside the Ask page: the shell's Ask sheet, which
 * loads no roster (`roster={false}`), and any host that clips it (the sheet's panel). The picker's keys and rows on the
 * Ask page are in coachhelm-ask.test.tsx.
 */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { ASK_PLAYERS } from '../preview/fixtures-ask-thread';
import { AskComposer, type AskComposerProps } from '../screens/coachhelm/chat/Composer';
import { ToastProvider } from '../ui/Toast';

const box = () => screen.getByRole('textbox') as HTMLTextAreaElement;
const pickPanel = () => document.querySelector('.ch-ask-pick') as HTMLElement;
const names = (list: HTMLElement) => within(list).getAllByRole('option').map((o) => o.querySelector('.ch-ask-pick__name')?.textContent ?? o.textContent);

function show(props: Partial<AskComposerProps> = {}, clip = false) {
  const composer = (
    <AskComposer variant="dock" phone={false} players={[]} busy={false} failed={false} blocked={false} onSend={vi.fn()} onStop={vi.fn()} {...props} />
  );
  return render(<ToastProvider>{clip ? <div className="host-panel" style={{ overflow: 'hidden' }}>{composer}</div> : composer}</ToastProvider>);
}

/** Lays the page out: jsdom has no layout, so each element the picker measures gets the rectangle a browser would give it. */
function layout(rects: Record<string, { top: number; bottom: number }>) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const hit = Object.entries(rects).find(([selector]) => this.matches(selector));
    const r = hit ? hit[1] : { top: 0, bottom: 0 };
    return { top: r.top, bottom: r.bottom, left: 0, right: 400, width: 400, height: r.bottom - r.top, x: 0, y: r.top, toJSON: () => ({}) } as DOMRect;
  });
}

beforeAll(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true });
});
afterAll(() => {
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CH-13821 the picker without a roster (the shell’s Ask sheet)', () => {
  it('offers the stats alone: no Players group, and no “No active players” that is not true of the team', async () => {
    show({ roster: false });
    await userEvent.type(box(), '@');
    const list = screen.getByRole('listbox', { name: 'Mention a stat' });
    expect(within(list).queryByRole('group', { name: 'Players' })).toBeNull();
    expect(screen.queryByText('No active players')).toBeNull();
    expect(names(within(list).getByRole('group', { name: 'Stats' }))[0]).toBe('Scoring average');
    await userEvent.keyboard('{Enter}');
    expect(box().value).toBe('@Scoring average ');
  });

  it('says so when no stat matches, as one dimmed row', async () => {
    show({ roster: false });
    await userEvent.type(box(), '@zz');
    expect(screen.getByRole('option', { name: 'No stat by that name' })).toHaveAttribute('aria-disabled', 'true');
    expect(box()).not.toHaveAttribute('aria-activedescendant');
  });

  it('with a roster the players come back (the default)', async () => {
    show({ players: ASK_PLAYERS });
    await userEvent.type(box(), '@');
    expect(names(within(screen.getByRole('listbox', { name: 'Mention a player or stat' })).getByRole('group', { name: 'Players' }))[0]).toBe('Jonah Okafor');
  });
});

describe('CH-13821 the picker never runs past the edge that would clip it', () => {
  it('above the box, it is capped to the room between the box and the clipping panel’s top', async () => {
    layout({ '.host-panel': { top: 100, bottom: 420 }, '.ch-ask-cmp__box': { top: 250, bottom: 300 } });
    show({ roster: false }, true);
    await userEvent.type(box(), '@');
    // 250 - 100, less the 8px gap to the box and 8px kept from the edge.
    expect(pickPanel().style.getPropertyValue('--ch-ask-pick-room')).toBe('134px');
  });

  it('below the desktop’s new-chat box while there is room there, capped to the room under the box', async () => {
    layout({ '.host-panel': { top: 0, bottom: 900 }, '.ch-ask-cmp__box': { top: 300, bottom: 420 } });
    show({ variant: 'hero', players: ASK_PLAYERS }, true);
    await userEvent.type(box(), '@');
    // The window (jsdom's 768px) is nearer than the panel's 900: 768 - 420, less the gap and the edge.
    expect(pickPanel().style.getPropertyValue('--ch-ask-pick-room')).toBe('332px');
    expect(pickPanel()).not.toHaveAttribute('data-side');
  });

  it('above the new-chat box when the room under it is short (owner’s preview: 80px for 23 rows)', async () => {
    layout({ '.host-panel': { top: 0, bottom: 520 }, '.ch-ask-cmp__box': { top: 300, bottom: 420 } });
    show({ variant: 'hero', players: ASK_PLAYERS }, true);
    await userEvent.type(box(), '@');
    // Under: 520 - 420 - 16 = 84, short of 240. Over: 300 - 0 - 16 = 284.
    expect(pickPanel()).toHaveAttribute('data-side', 'up');
    expect(pickPanel().style.getPropertyValue('--ch-ask-pick-room')).toBe('284px');
  });

  it('stays below when it is short on both sides but shorter above', async () => {
    layout({ '.host-panel': { top: 250, bottom: 520 }, '.ch-ask-cmp__box': { top: 300, bottom: 420 } });
    show({ variant: 'hero', players: ASK_PLAYERS }, true);
    await userEvent.type(box(), '@');
    // Under 84, over 34: below is the roomier side.
    expect(pickPanel()).not.toHaveAttribute('data-side');
    expect(pickPanel().style.getPropertyValue('--ch-ask-pick-room')).toBe('84px');
  });

  it('with nothing clipping it, the visible viewport is the edge', async () => {
    layout({ '.ch-ask-cmp__box': { top: 500, bottom: 560 } });
    show({ players: ASK_PLAYERS });
    await userEvent.type(box(), '@');
    expect(pickPanel().style.getPropertyValue('--ch-ask-pick-room')).toBe('484px');
  });

  it('EAR-C19: measures again when the page makes room for the app’s keyboard, which no window event reports', async () => {
    const watched = new Map<Element, () => void>();
    const gone = vi.fn();
    vi.stubGlobal('ResizeObserver', class { constructor(private cb: () => void) {} observe(el: Element) { watched.set(el, this.cb); } unobserve() {} disconnect() { gone(); } });
    try {
      // The box as it stands while the keyboard is still on its way, high on the page; then where the page has settled.
      const boxAt = { top: 167, bottom: 220 };
      layout({ '.host-panel': { top: 100, bottom: 420 }, '.ch-ask-cmp__box': boxAt });
      const { unmount } = show({ variant: 'dock', phone: true, players: ASK_PLAYERS }, true);
      await userEvent.type(box(), '@');
      expect(pickPanel().style.getPropertyValue('--ch-ask-pick-room')).toBe('51px');
      boxAt.top = 344;
      boxAt.bottom = 397;
      const host = document.querySelector('.host-panel')!;
      act(() => watched.get(host)!());
      expect(pickPanel().style.getPropertyValue('--ch-ask-pick-room')).toBe('228px');
      unmount();
      expect(gone).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('EAR-C19: on the phone the list keeps room for its heading and three names, however little the keyboard leaves', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm-ask.css'), 'utf8');
    const rule = css.match(/\.ch-ask-cmp\.is-phone \.ch-ask-pick__list \{([^}]*)\}/)![1]!;
    expect(rule).toMatch(/--ch-ask-pick-three: calc\(3 \* 44px \+/);
    expect(rule).toMatch(/max-height: min\(212px, max\(var\(--ch-ask-pick-three\), .*\), var\(--ch-ask-pick-room, 212px\)\);/);
  });
});

describe('CH-13821 the picker on the phone, with the app’s keyboard (RD-007 fix 1)', () => {
  const root = () => document.documentElement;
  afterEach(() => {
    root().style.removeProperty('--keyboard-height');
    document.body.classList.remove('keyboard-open');
    document.querySelector('.ch-topbar')?.remove();
  });
  const room = () => pickPanel().style.getPropertyValue('--ch-ask-pick-room');

  it('measures again when the app publishes a new keyboard height', async () => {
    const rects = { '.ch-ask-cmp__box': { top: 500, bottom: 560 } };
    layout(rects);
    show({ players: ASK_PLAYERS });
    await userEvent.type(box(), '@');
    expect(room()).toBe('484px');
    // The app keeps the web view's height: only the property and the class say the keyboard came.
    rects['.ch-ask-cmp__box'] = { top: 300, bottom: 360 };
    root().style.setProperty('--keyboard-height', '336px');
    document.body.classList.add('keyboard-open');
    await waitFor(() => expect(room()).toBe('284px'));
  });

  it('stops at the title bar on a phone, not the top of the screen', async () => {
    const bar = document.createElement('div');
    bar.className = 'ch-topbar';
    document.body.append(bar);
    layout({ '.ch-topbar': { top: 0, bottom: 100 }, '.ch-ask-cmp__box': { top: 500, bottom: 560 } });
    show({ players: ASK_PLAYERS, phone: true });
    await userEvent.type(box(), '@');
    // 500 - 100, less the gap and the edge.
    expect(room()).toBe('384px');
  });

  it('the list waits while the box rides, and marks itself for its own cap', async () => {
    const view = show({ players: ASK_PLAYERS, phone: true, riding: true });
    await userEvent.type(box(), '@');
    expect(pickPanel()).toBeNull();
    expect(box()).not.toHaveAttribute('aria-controls');
    view.rerender(
      <ToastProvider>
        <AskComposer variant="dock" phone players={ASK_PLAYERS} busy={false} failed={false} blocked={false} onSend={vi.fn()} onStop={vi.fn()} />
      </ToastProvider>,
    );
    expect(pickPanel()).toHaveClass('ch-ask-pick--at');
  });
});
