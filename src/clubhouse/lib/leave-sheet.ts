'use client';

import { chSetScrim } from './sheet-drag';

/**
 * A row in a sheet that goes to a page (native-feel audit 2026-10-08, P0-3): the sheet and its dim leave at once, in the
 * tap, before the router starts. Left to slide out, they sat in the page transition's snapshot over the old page and the
 * new one.
 */
export function hideSheetForPage(id: string): void {
  const dialog = document.getElementById(id);
  if (!dialog) return;
  dialog.style.visibility = 'hidden';
  chSetScrim(dialog, 0, 0);
}
