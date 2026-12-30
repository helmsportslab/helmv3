import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ on: false }));
const prefs = vi.hoisted(() => ({ showAnimations: true }));
vi.mock('../use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('../haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: prefs.showAnimations, updatePreferences: vi.fn() }) }));

import '../../__tests__/dialog-polyfill';
import { Modal } from '../../ui/Modal';
import { chDialogTrigger } from '../dialog-lifetime';
import { chDialogOrigin, chGrowFrom } from '../dialog-origin';
import { CH_DUR, CH_FADE_MS, CH_EASE_OUT, CH_PALETTE_MS } from '../motion';

/**
 * A centred dialog grows out of the control that opened it (motion audit 2026-12-03, Lane 5): its panel's
 * transform-origin goes under that control, measured on the first frame, and back to its centre when a shortcut opened
 * it. The palette's dim comes up with its panel within 100ms and goes over 110ms; an alert's over the quick beat.
 */

const rect = (left: number, top: number, width: number, height: number) =>
  ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect;

describe('chDialogOrigin', () => {
  const box = { cx: 500, cy: 400, w: 520, h: 300 };

  it('puts the origin under the trigger, in px from the panel’s top left', () => {
    // Panel laid out at 240..760 x 250..550.
    expect(chDialogOrigin({ x: 300, y: 260 }, box)).toBe('60px 10px');
    expect(chDialogOrigin({ x: 500, y: 400 }, box)).toBe('260px 150px');
  });

  it('reads a trigger outside the panel, held within half the panel’s size of its edges', () => {
    // A key at the window's far top left: 240px left of and 250px above the panel.
    expect(chDialogOrigin({ x: 0, y: 0 }, box)).toBe('-240px -150px');
    expect(chDialogOrigin({ x: 2000, y: 2000 }, box)).toBe('780px 450px');
  });

  it('grows from the centre with no trigger, or a panel with no size yet', () => {
    expect(chDialogOrigin(null, box)).toBeNull();
    expect(chDialogOrigin({ x: 1, y: 1 }, { ...box, w: 0 })).toBeNull();
  });
});

describe('chGrowFrom', () => {
  it('sets the origin from the trigger’s centre, and clears it again for a shortcut', () => {
    const panel = document.createElement('div');
    const key = document.createElement('button');
    document.body.append(panel, key);
    Object.defineProperty(panel, 'offsetWidth', { value: 400, configurable: true });
    Object.defineProperty(panel, 'offsetHeight', { value: 200, configurable: true });
    // The panel on its first frame, drawn at .96 about its centre (500, 300): a shrunk box around the same centre.
    panel.getBoundingClientRect = () => rect(308, 204, 384, 192);
    key.getBoundingClientRect = () => rect(280, 180, 40, 40);
    chGrowFrom(panel, key);
    expect(panel.style.transformOrigin).toBe('0px 0px');
    chGrowFrom(panel, null);
    expect(panel.style.transformOrigin).toBe('');
    panel.remove();
    key.remove();
  });
});

describe('chDialogTrigger', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('is the control pressed this moment, and nothing a second later', () => {
    render(<button type="button">New event</button>);
    const key = screen.getByRole('button');
    fireEvent.pointerDown(key);
    fireEvent.click(key);
    expect(chDialogTrigger()).toBe(key);
    vi.setSystemTime(Date.now() + 1500);
    expect(chDialogTrigger()).toBeNull();
  });

  it('is never a control that only holds focus (a shortcut opened the dialog)', () => {
    vi.setSystemTime(Date.now() + 10_000);
    render(<button type="button">Focused row</button>);
    const row = screen.getByRole('button');
    row.focus();
    expect(document.activeElement).toBe(row);
    expect(chDialogTrigger()).toBeNull();
  });
});

describe('a desk dialog through the shared Modal', () => {
  let raf: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    phone.on = false;
    raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
  });
  afterEach(() => {
    raf.mockRestore();
    prefs.showAnimations = true;
    cleanup();
  });

  function Harness({ pop, role }: { pop?: 'palette'; role?: 'alertdialog' }) {
    const [open, setOpen] = useState(false);
    return (
      <div className="ch-root" data-ui="clubhouse">
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        <Modal open={open} onClose={() => setOpen(false)} title="Sheet" pop={pop} role={role} panelClassName={pop ? 'ch-cmd-panel' : undefined}>
          <p>Body</p>
        </Modal>
      </div>
    );
  }

  const openWith = (key: HTMLElement) =>
    act(() => {
      fireEvent.pointerDown(key);
      fireEvent.click(key);
    });

  it('grows from the key that opened it', () => {
    const proto = HTMLElement.prototype;
    const width = Object.getOwnPropertyDescriptor(proto, 'offsetWidth');
    const height = Object.getOwnPropertyDescriptor(proto, 'offsetHeight');
    const bounds = proto.getBoundingClientRect;
    Object.defineProperty(proto, 'offsetWidth', { configurable: true, get() { return (this as HTMLElement).classList.contains('ch-modal__panel') ? 520 : 0; } });
    Object.defineProperty(proto, 'offsetHeight', { configurable: true, get() { return (this as HTMLElement).classList.contains('ch-modal__panel') ? 300 : 0; } });
    proto.getBoundingClientRect = function (this: HTMLElement) {
      if (this.classList.contains('ch-modal__panel')) return rect(250, 256, 500, 288); // centre (500, 400) at .96
      if (this.tagName === 'BUTTON' && this.textContent?.trim() === 'Open') return rect(980, 20, 40, 20); // top right
      return rect(0, 0, 0, 0);
    };
    try {
      render(<Harness />);
      openWith(screen.getByRole('button', { name: 'Open' }));
      const panel = document.querySelector<HTMLElement>('.ch-modal__panel')!;
      // Panel laid out at 240..760 x 250..550; the key's centre (1000, 30) is 760px across and 220px above its top,
      // held to half the panel's height (150px) above it.
      expect(panel.style.transformOrigin).toBe('760px -150px');
    } finally {
      if (width) Object.defineProperty(proto, 'offsetWidth', width);
      if (height) Object.defineProperty(proto, 'offsetHeight', height);
      proto.getBoundingClientRect = bounds;
    }
  });

  it('restores the opener without a compositor callback and cancels a pending close on reopen', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const proto = HTMLElement.prototype;
    const original = proto.animate;
    proto.animate = () => ({ cancel: vi.fn(), pause: vi.fn(), play: vi.fn(), playState: 'running' } as unknown as Animation);
    try {
      render(<Harness />);
      const key = screen.getByRole('button', { name: 'Open' });
      key.focus();
      openWith(key);
      const dialog = document.querySelector('dialog')!;
      const cancel = () => act(() => void dialog.dispatchEvent(new Event('cancel', { cancelable: true })));
      cancel();
      act(() => { vi.advanceTimersByTime(CH_FADE_MS - 1); });
      expect(dialog.open).toBe(true);
      openWith(key);
      act(() => { vi.advanceTimersByTime(CH_FADE_MS); });
      expect(dialog.open).toBe(true);
      cancel();
      act(() => { vi.advanceTimersByTime(CH_FADE_MS); });
      expect(dialog.open).toBe(false);
      expect(document.activeElement).toBe(key);
    } finally {
      proto.animate = original;
      vi.useRealTimers();
    }
  });

  it('a dialog that grew from its key leaves where it stands: a 180ms fade on ease-out, its origin kept', () => {
    const calls: Array<{ el: Element; frames: Keyframe[]; opts: KeyframeAnimationOptions }> = [];
    const proto = HTMLElement.prototype as unknown as { animate?: unknown };
    const had = proto.animate;
    proto.animate = function (this: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) {
      calls.push({ el: this, frames, opts });
      return { onfinish: null, cancel: vi.fn(), pause: vi.fn(), play: vi.fn(), playState: 'running' } as unknown as Animation;
    };
    try {
      render(<Harness />);
      openWith(screen.getByRole('button', { name: 'Open' }));
      const panel = document.querySelector<HTMLElement>('.ch-modal__panel')!;
      panel.style.transformOrigin = '40px 12px';
      act(() => void document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true })));
      const exit = calls.filter((c) => c.el === panel).at(-1)!;
      expect(exit.opts.duration).toBe(CH_FADE_MS);
      expect(CH_FADE_MS).toBe(180);
      expect(panel.closest('dialog')!.style.getPropertyValue('--ch-scrim-dur')).toBe('180ms');
      expect(exit.opts.easing).toBe(`cubic-bezier(${CH_EASE_OUT.join(', ')})`);
      expect(exit.frames.at(-1)).toMatchObject({ opacity: 0 });
      // It fades in place: the exit moves nothing, so the origin the entrance used neither matters nor is reset mid-fade.
      expect(exit.frames[0]!.transform).toBe(exit.frames.at(-1)!.transform);
      expect(panel.style.transformOrigin).toBe('40px 12px');
    } finally {
      proto.animate = had;
    }
  });

  it('the palette and an alert open from their centre, not from the key', () => {
    for (const props of [{ pop: 'palette' as const }, { role: 'alertdialog' as const }]) {
      render(<Harness {...props} />);
      openWith(screen.getByRole('button', { name: 'Open' }));
      expect(document.querySelector<HTMLElement>('.ch-modal__panel')!.style.transformOrigin).toBe('');
      cleanup();
    }
  });

  it('with Animations off the palette’s dim is up in the same frame as its panel, with no fade', () => {
    prefs.showAnimations = false;
    // No frame ever runs: the dim must not wait for one.
    raf.mockImplementation(() => 0);
    render(<Harness pop="palette" />);
    openWith(screen.getByRole('button', { name: 'Open' }));
    const palette = document.querySelector<HTMLElement>('dialog.ch-modal')!;
    expect(palette.style.getPropertyValue('--ch-scrim-a')).toBe('1');
    expect(palette.style.getPropertyValue('--ch-scrim-dur')).toBe('0ms');
    expect(palette.querySelector('[data-ch-hold]')).toBeNull();
    expect(palette.hasAttribute('data-ch-hold')).toBe(false);
  });

  it('the palette’s dim comes up with its panel within 100ms; an alert’s over the quick beat', () => {
    render(<Harness pop="palette" />);
    openWith(screen.getByRole('button', { name: 'Open' }));
    const palette = document.querySelector<HTMLElement>('dialog.ch-modal')!;
    expect(palette.dataset.chPop).toBe('palette');
    expect(palette.querySelector('.ch-modal__panel')!.classList.contains('ch-cmd-panel')).toBe(true);
    expect(palette.style.getPropertyValue('--ch-scrim-dur')).toBe(`${CH_PALETTE_MS}ms`);
    expect(CH_PALETTE_MS).toBeLessThanOrEqual(100);
    cleanup();

    render(<Harness role="alertdialog" />);
    openWith(screen.getByRole('button', { name: 'Open' }));
    expect(document.querySelector<HTMLElement>('dialog.ch-modal')!.style.getPropertyValue('--ch-scrim-dur')).toBe(`${CH_DUR.quick * 1000}ms`);
  });
});
