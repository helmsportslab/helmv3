/**
 * A released sheet (motion audit 2026-12-03, task B2 and section 1): the settle starts in the pointerup's own frame, set
 * before the handler returns, from where the finger left it; the dim behind it returns on the same length and curve; and
 * on WebKit before 27.3 that curve is the compositor's iOS cubic, never a sampled linear() (B1).
 */
import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../haptics', () => ({ haptic: vi.fn() }));

import { CH_SETTLE_KEY, chResetSettleMode } from '../motion';
import { useSheetDrag } from '../sheet-drag';
import { cssValue } from '@/test/css-value';

function Sheet({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useSheetDrag(ref, onClose);
  return (
    <dialog open>
      <div ref={ref} className="sheet">
        <div className="grab" onPointerDown={drag.onPointerDown} />
      </div>
    </dialog>
  );
}

function pointer(target: EventTarget, type: string, y: number, t: number) {
  const e = new MouseEvent(type, { bubbles: true, clientY: y, button: 0 }) as MouseEvent & { pointerId: number; isPrimary: boolean };
  Object.defineProperties(e, { pointerId: { value: 1 }, isPrimary: { value: true }, timeStamp: { value: t } });
  target.dispatchEvent(e);
}

afterEach(() => {
  localStorage.removeItem(CH_SETTLE_KEY);
  chResetSettleMode();
  document.body.innerHTML = '';
});

describe('a sheet let go short of closing', () => {
  function dragAndLetGo() {
    const onClose = vi.fn();
    render(<Sheet onClose={onClose} />);
    const sheet = document.querySelector<HTMLElement>('.sheet')!;
    Object.defineProperty(sheet, 'offsetHeight', { value: 600 });
    const grab = document.querySelector('.grab')!;
    pointer(grab, 'pointerdown', 100, 0);
    for (let i = 1; i <= 6; i++) pointer(window, 'pointermove', 100 + i * 10, i * 16);
    expect(sheet.style.translate).toBe(cssValue('translate', '0 60px'));
    // Held still a moment before letting go: no flick, so it goes home.
    pointer(window, 'pointerup', 160, 6 * 16 + 120);
    return { sheet, onClose, dialog: document.querySelector('dialog')! };
  }

  it('settles home in the pointerup’s own frame, the dim on the same length and curve', () => {
    localStorage.setItem(CH_SETTLE_KEY, 'linear');
    chResetSettleMode();
    const { sheet, onClose, dialog } = dragAndLetGo();
    // Synchronously, before any frame: the transition is set and the translate let go.
    expect(sheet.style.translate).toBe('');
    expect(sheet.style.transition).toMatch(/^translate \d+ms /);
    const [, ms, easing] = /^translate (\d+)ms (.+)$/.exec(sheet.style.transition)!;
    expect(dialog.style.getPropertyValue('--ch-scrim-dur')).toBe(`${ms}ms`);
    expect(dialog.style.getPropertyValue('--ch-scrim-ease')).toBe(easing);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('on WebKit before 27.3 (the cubic settle) the release and the dim ride the one cubic, not linear()', () => {
    localStorage.setItem(CH_SETTLE_KEY, 'cubic');
    chResetSettleMode();
    const { sheet, dialog } = dragAndLetGo();
    expect(sheet.style.transition).toMatch(/^translate \d+ms cubic-bezier\(0\.29, 0\.51, 0\.03, 1\)$/);
    expect(dialog.style.getPropertyValue('--ch-scrim-ease')).toBe('cubic-bezier(0.29, 0.51, 0.03, 1)');
  });
});

describe('a sheet touched while it is still rising (every-page-05)', () => {
  it('is taken from where it is, and its rise stops', () => {
    render(<Sheet onClose={vi.fn()} />);
    const sheet = document.querySelector<HTMLElement>('.sheet')!;
    Object.defineProperty(sheet, 'offsetHeight', { value: 600 });
    sheet.style.transform = 'translateY(240px)';
    const rise = {
      playState: 'running',
      effect: { getKeyframes: () => [{ transform: 'translateY(100%)' }, { transform: 'none' }] },
      finish: vi.fn(() => {
        sheet.style.transform = '';
      }),
    };
    const lift = { playState: 'running', effect: { getKeyframes: () => [{ translate: '0 0' }] }, finish: vi.fn() };
    sheet.getAnimations = () => [rise, lift] as unknown as Animation[];
    const grab = document.querySelector('.grab')!;
    pointer(grab, 'pointerdown', 100, 0);
    expect(rise.finish).toHaveBeenCalled();
    expect(lift.finish).not.toHaveBeenCalled();
    expect(sheet.style.translate).toBe(cssValue('translate', '0 240px'));
    pointer(window, 'pointermove', 90, 16);
    expect(sheet.style.translate).toBe(cssValue('translate', '0 230px'));
    pointer(window, 'pointercancel', 90, 32);
  });
});

describe('a sheet dragged past the close line whose owner says no (every-page-02: a form asking about unsaved changes)', () => {
  /** Runs the two frames the sheet waits before it looks at whether its owner closed it. */
  async function frames() {
    for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done));
  }

  async function dragPastClosing(onClose: () => void, during?: () => void) {
    render(<Sheet onClose={onClose} />);
    const sheet = document.querySelector<HTMLElement>('.sheet')!;
    Object.defineProperty(sheet, 'offsetHeight', { value: 600 });
    const grab = document.querySelector('.grab')!;
    pointer(grab, 'pointerdown', 100, 0);
    for (let i = 1; i <= 6; i++) pointer(window, 'pointermove', 100 + i * 60, i * 16);
    pointer(window, 'pointerup', 460, 6 * 16 + 120);
    during?.();
    await frames();
    return { sheet, dialog: document.querySelector('dialog')! };
  }

  it('comes back to its full height with the full dim behind it', async () => {
    const refuses = vi.fn();
    const { sheet, dialog } = await dragPastClosing(refuses);
    expect(refuses).toHaveBeenCalledTimes(1);
    expect(sheet.style.translate).toBe('');
    expect(sheet.style.transition).toMatch(/^translate \d+ms /);
    expect(dialog.style.getPropertyValue('--ch-scrim-a')).toBe('1');
  });

  it('is left alone when its owner is closing it', async () => {
    const { sheet } = await dragPastClosing(() => document.querySelector('dialog')!.setAttribute('data-closing', ''));
    expect(sheet.style.translate).toBe(cssValue('translate', '0 360px'));
  });

  it('is left alone when its owner has closed the dialog', async () => {
    const { sheet } = await dragPastClosing(() => document.querySelector('dialog')!.removeAttribute('open'));
    expect(sheet.style.translate).toBe(cssValue('translate', '0 360px'));
  });
});
