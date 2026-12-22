/**
 * Whether a message field holds more than one line of words. Its box is a capsule at one line; a capsule that grows is an oval, so with
 * more the boxes (Ask's and quick chat's) take a corner, and their keys stay at the foot beside the last line. The style sheets read
 * `[data-tall]` on the field.
 */
export function holdsLines(field: HTMLTextAreaElement): boolean {
  const cs = getComputedStyle(field);
  const px = (v: string) => parseFloat(v) || 0;
  const line = px(cs.lineHeight) || 22;
  // One line is drawn no shorter than the field's floor (a 44 pt target), which at a small Text Size is most of two lines.
  const one = Math.max(line + px(cs.paddingTop) + px(cs.paddingBottom), px(cs.minHeight));
  return field.scrollHeight > one + line / 4;
}

export function markTall(field: HTMLTextAreaElement): void {
  field.toggleAttribute('data-tall', holdsLines(field));
}
