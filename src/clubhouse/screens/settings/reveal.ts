'use client';

import { chMotionModeNow } from '../../lib/reduced-motion';

/** Brings a Settings card into view from a link to it on the same page, and puts the focus on its title, so the keyboard and VoiceOver arrive there too. */
export function revealCard(id: string): void {
  const card = document.getElementById(id)?.closest<HTMLElement>('.ch-tile, .ch-setm-group, .ch-feat') ?? document.getElementById(id);
  if (!card) return;
  card.scrollIntoView({ behavior: chMotionModeNow() === 'full' ? 'smooth' : 'instant', block: 'center' });
  const title = card.querySelector<HTMLElement>('h2') ?? card;
  if (!title.hasAttribute('tabindex')) title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
