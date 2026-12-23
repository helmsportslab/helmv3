import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/**
 * A coach's create actions (RD-003): on a desktop only the page head's "New announcement" and the empty tiles' own buttons
 * make something; the phone top bar's Create menu holds all four. A test that makes a trip or a task from a board that has
 * some draws the phone build, then picks the item from that menu.
 */
const PHONE_QUERY = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
let desktopMatchMedia: typeof window.matchMedia | null = null;

/** Draws Team Hub as the phone build. Call before `render`; `desktopBuild` (an `afterEach`) puts the window back. */
export function phoneBuild() {
  desktopMatchMedia ??= window.matchMedia;
  const real = desktopMatchMedia;
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE_QUERY })) as typeof window.matchMedia;
}
export function desktopBuild() {
  if (desktopMatchMedia) window.matchMedia = desktopMatchMedia;
  desktopMatchMedia = null;
}

/** A create action by its name from the phone top bar's Create menu: "New announcement", "Assign a task", "Plan a trip", "Add files". */
export async function create(user: UserEvent, label: string) {
  await user.click(screen.getByRole('button', { name: 'Create' }));
  await user.click(await screen.findByRole('menuitem', { name: label }));
}
