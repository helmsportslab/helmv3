/**
 * Where an element is drawn right now, away from its place in the layout: the running transform's translateY in px and its
 * scale. A second move that starts before the first ends starts from here, so the row never jumps. None: 0 and 1.
 */
export function drawnOffset(el: Element): { y: number; scale: number } {
  const m = /^matrix(3d)?\((.+)\)$/.exec(getComputedStyle(el).transform);
  if (!m) return { y: 0, scale: 1 };
  const v = m[2]!.split(',').map(Number);
  return { y: (m[1] ? v[13] : v[5]) || 0, scale: v[0] || 1 };
}
