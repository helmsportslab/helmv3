/**
 * True on a page where a player enters a round (ClubhouseFrame marks its root `data-ch-entry`, shell/nav.ts `shotEntry`).
 * Shot entry's look, motion and behavior are held as they are (31 Dec 2026), so a change to a shared part asks this first.
 */
export function onShotEntryPage(): boolean {
  return typeof document !== 'undefined' && document.querySelector('.ch-root[data-ch-entry]') !== null;
}
