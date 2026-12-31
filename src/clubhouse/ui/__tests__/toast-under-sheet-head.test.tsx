import { act, cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast, type ToastInput } from '../Toast';

/** Over a sheet that reaches the top of the screen a notice stands under its head, never over its title and close (31 Dec 2026). */
let show!: (t: ToastInput) => void;
function Capture() {
  const toast = useToast();
  useEffect(() => {
    show = toast;
  }, [toast]);
  return null;
}

/** Lays the stack out at 12 to 60 and the head at `top`, 56 high. */
function layout(top: number) {
  const box = (y: number, h: number) => ({ top: y, bottom: y + h, left: 0, right: 400, width: 400, height: h, x: 0, y, toJSON: () => ({}) });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.matches('.ch-toasts') ? box(12, 48) : this.matches('.ch-modal__head') ? box(top, 56) : box(0, 800);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.ch-modal__head') ? top : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches('.ch-modal__head') ? 56 : 48;
  });
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function placeOver(top: number, entry = false) {
  layout(top);
  render(
    <div className="ch-root" data-ch-entry={entry ? '' : undefined}>
      <ToastProvider>
        <Capture />
        <dialog open>
          <header className="ch-modal__head">New event</header>
        </dialog>
      </ToastProvider>
    </div>,
  );
  await act(async () => show({ title: 'Stopped waiting' }));
  const stack = document.querySelector<HTMLElement>('dialog .ch-toasts')!;
  expect(stack).not.toBeNull();
  return stack.style.getPropertyValue('--ch-toast-top');
}

describe('A notice over an open sheet', () => {
  it('stands under the head of a sheet that reaches the top', async () => expect(await placeOver(10)).toBe('74px'));
  it('keeps its place where the head is lower down', async () => expect(await placeOver(400)).toBe(''));
  it('is left as it was on shot entry', async () => expect(await placeOver(10, true)).toBe(''));
});

describe('The "Still loading" line', () => {
  it('rests in view on a long loading page, shot entry left out', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/shell.css'), 'utf8');
    const sticky = [...css.matchAll(/([^{}]*\.ch-stall)\s*\{([^{}]*)\}/g)].filter((m) => /position: sticky/.test(m[2]!));
    expect(sticky).toHaveLength(1);
    expect(sticky[0]![1]).toContain('.ch-root:not([data-ch-entry])');
  });
});
