import { markTall } from '../../lib/field-lines';

/**
 * RD-006 I-10: the quick chat's field grows with the words up to five lines, then scrolls inside itself. The growth is eased on the
 * keyboard's own beat (`--ch-dur-keyboard-ios`, `--ch-ease-keyboard`), so it moves as one with the composer that rides the keys.
 * The ease is a Web Animation, not a CSS transition: `clubhouse:css` forbids a new layout transition, and the one thing animated
 * here is the field's own height. Reduce Motion, and Animations off (a 0 ms token), jump to the new height.
 */
export const COMPOSER_MAX_LINES = 5;

/** Motion tokens live on `[data-ui='clubhouse']` (a descendant of <html>), so they are read from the field's own Clubhouse root. */
const token = (el: Element, name: string) => getComputedStyle(el.closest("[data-ui='clubhouse']") ?? document.documentElement).getPropertyValue(name).trim();

/** The height the field should have for its words, in the units its `height` is set in (its box model decides). */
export function fieldHeight(el: HTMLTextAreaElement): number {
  const cs = getComputedStyle(el);
  const line = parseFloat(cs.lineHeight) || 22;
  const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  const box = cs.boxSizing === 'border-box' ? pad + border : 0;
  // scrollHeight is the content plus padding; the cap is five lines of content plus the same padding.
  const content = Math.min(el.scrollHeight - pad, COMPOSER_MAX_LINES * line);
  return Math.max(content, line) + box;
}

/** Ease an element from one height to another on the keyboard's beat. Reduce Motion, Animations off and no Web Animations: no ease. */
export function easeHeight(el: HTMLElement, from: number, to: number, reduced: boolean): void {
  if (reduced || Math.abs(from - to) < 1 || typeof el.animate !== 'function') return;
  const ms = parseFloat(token(el, '--ch-dur-keyboard-ios')) || 0;
  if (ms <= 0) return;
  el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: ms, easing: token(el, '--ch-ease-keyboard') || 'ease-out' });
}

export function growField(el: HTMLTextAreaElement, reduced: boolean): void {
  // From where it is drawn, which is part-way while the last change is still easing. That ease ends here: measured through it, the
  // words would seem as tall as the field was being drawn, and a field on its way down would stop there.
  const easing = el.getAnimations?.() ?? [];
  const was = easing.length ? el.offsetHeight : el.style.height ? parseFloat(el.style.height) : NaN;
  for (const a of easing) a.cancel();
  el.style.height = 'auto';
  markTall(el);
  const now = fieldHeight(el);
  el.style.height = `${now}px`;
  el.style.overflowY = el.scrollHeight - 1 > el.clientHeight ? 'auto' : 'hidden';
  if (!Number.isNaN(was)) easeHeight(el, was, now, reduced);
}
