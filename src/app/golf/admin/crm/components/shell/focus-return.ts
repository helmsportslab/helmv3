/**
 * Where the keyboard goes when a window closes: the key that opened it. A menu's item is gone by then, so its menu's
 * key stands in, and a window opened from another window that has closed goes back to what opened that one.
 */
const openers = new WeakMap<Element, readonly HTMLElement[]>();

/** Read as the window opens, while its opener still has the focus. */
export function openedFrom(): readonly HTMLElement[] {
  let from = document.activeElement;
  for (let menu = from?.closest('[role="menu"]'); menu; menu = from?.closest('[role="menu"]')) {
    const key = document.getElementById(menu.getAttribute('aria-labelledby') ?? '');
    if (!key || key === from) break;
    from = key;
  }
  if (!(from instanceof HTMLElement) || from === document.body) return [];
  const dialog = from.closest('[role="dialog"]');
  return [from, ...((dialog && openers.get(dialog)) ?? [])];
}

export function remember(dialog: Element | null, from: readonly HTMLElement[]) {
  if (dialog) openers.set(dialog, from);
}

/** True when there was somewhere to go back to. */
export function goBack(from: readonly HTMLElement[]): boolean {
  const to = from.find((el) => el.isConnected);
  to?.focus({ preventScroll: true });
  return to !== undefined;
}
