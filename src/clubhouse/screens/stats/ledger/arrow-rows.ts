import type { KeyboardEvent } from 'react';

/** Arrow keys move between the rows' links, as the player list does (changes/2026-10-24-player-list-arrow-keys.md). */
export function arrowRows(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const links = [...(e.currentTarget.closest('.ch-stl-card') ?? document).querySelectorAll<HTMLAnchorElement>('a[data-ch-ledger-player]')];
  const at = links.indexOf(document.activeElement as HTMLAnchorElement);
  if (at < 0) return;
  const next = links[at + (e.key === 'ArrowDown' ? 1 : -1)];
  if (!next) return;
  e.preventDefault();
  next.focus();
}
