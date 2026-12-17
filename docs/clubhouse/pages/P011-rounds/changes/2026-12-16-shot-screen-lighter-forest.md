# Shot screen: a lighter forest green, with glass controls

- The phone shot screen is a lighter, softer green by day: the ivory ink
  mixed into the deep green (6, 9 and 12.5 percent), brightening from the
  status bar to the foot of the hole strip and then holding. The hero, the
  drawn hole's ground and trees, and the dock's fade take the same green, so
  it reads as one surface. The shell's sun glow is left off the screen by
  day (the green is the light); it stays at night.
- Exit, Card, Undo and Penalty are translucent white glass with a hairline
  ring. The hole chips are a lighter wash of it; an unplayed hole keeps its
  outline and the current hole is still the ivory plate.
- Disabled Next shot is the same glass with full ivory words, so its label
  keeps 7:1 on the lighter green (it was 6:1 under the old ivory wash).
- "Thru n" reads the gain mint when the round is under par (`is-under` on
  the total, `parts.tsx`); over par and even stay ivory.
- Small labels that were champagne (Hole, Shot n) are paler on the lighter
  green. Phone text measures 7.4:1 or more everywhere above the card.
- Night is unchanged: the same variables resolve to the old values, and the
  four screenshots match pixel for pixel.
- No layout, copy, data or behavior changed. Under-par holes keep the solid
  mint disc (`hole-strip.test.tsx` pins it).

Code: `rounds-track.css` (the phone block's `--ch-rt-paint-*` variables),
`track/parts.tsx`. The CSS ratchet's raw-shadow record is lowered by one
(the total's cover is now a pseudo-element).
Verification: Chromium emulation at 390x844 (not WebKit or a device).
