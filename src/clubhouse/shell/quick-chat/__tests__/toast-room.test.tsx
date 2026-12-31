import { afterEach, expect, it } from 'vitest';
import { liftToasts } from '../QuickChatSession';

/** A toast ("Copied") over quick chat stands above the message box, so Send is never under it; with room under the panel it stays in its usual place. */
const box = (el: HTMLElement, top: number, height: number) => {
  Object.defineProperty(el, 'offsetTop', { configurable: true, value: top });
  Object.defineProperty(el, 'offsetHeight', { configurable: true, value: height });
};
const draw = (window_: number) => {
  document.body.innerHTML = '<div class="ch-root"><div class="qc"><div class="qc__foot"></div></div></div>';
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: window_ });
  const panel = document.querySelector<HTMLElement>('.qc')!;
  box(panel, 60, 740);
  box(document.querySelector<HTMLElement>('.qc__foot')!, 0, 100);
  return { root: document.querySelector<HTMLElement>('.ch-root')!, panel };
};
afterEach(() => {
  document.body.innerHTML = '';
  delete (document.documentElement as { clientHeight?: number }).clientHeight;
});

it('lifts over the message box, and over the keyboard under it', () => {
  const { root, panel } = draw(810);
  liftToasts(panel, 0);
  expect(root.dataset.qcToast).toBe('');
  expect(root.style.getPropertyValue('--ch-qc-toast-lift')).toBe('110px');
  liftToasts(panel, 300);
  expect(root.style.getPropertyValue('--ch-qc-toast-lift')).toBe('410px');
});

it('leaves toasts alone where there is room under the panel, and once the panel is put away', () => {
  const tall = draw(1000);
  liftToasts(tall.panel, 0);
  expect(tall.root.dataset.qcToast).toBeUndefined();
  const { root, panel } = draw(810);
  liftToasts(panel, 0);
  panel.hidden = true;
  liftToasts(panel, 0);
  expect(root.dataset.qcToast).toBeUndefined();
  expect(root.style.getPropertyValue('--ch-qc-toast-lift')).toBe('');
});
