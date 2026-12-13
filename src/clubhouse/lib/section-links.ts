/**
 * How the phone's section links are found in the document (owner, 13 Dec 2026: the section menu is the phone's one
 * section switcher; the strip is retired). The menu's tiles and rows carry `data-ch-section`, and the menu's root lists
 * every section the role has in `data-ch-roots` (space-separated paths), Home included though it is not a tile or row
 * (SPEC 2). The navigation classifier (lib/nav-motion.ts) and the kept section places (lib/section-scroll.ts) read them.
 */
export const CH_SECTION_LINK = '[data-ch-section]';

/** The phone's section roots: every section of the role, as the menu writes them on its root. */
export function chSectionRoots(doc: Document = document): string[] {
  const list = doc.querySelector<HTMLElement>('[data-ch-roots]')?.dataset.chRoots ?? '';
  return list
    .split(' ')
    .filter(Boolean)
    .map((href) => new URL(href, location.href).pathname);
}
