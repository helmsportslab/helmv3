# Top bar: motion

Tokens are in `components/tokens-proposed.css`. Animations off (the app setting)
behaves like Reduce Motion.

| Moment | Motion | Token |
| --- | --- | --- |
| Glass opens | Panel from 8px higher, scale 0.965 and opacity 0 to rest, 320ms, ease cubic-bezier(.2,.9,.25,1). Scrim fades in over 260ms. | `--ch-glass-in` |
| Page blurs | Blur 0 to 18px and scale 1 to 1.015 over 280ms, in step with the scrim | `--ch-glass-blur-in` |
| Glass closes | Panel to 4px higher, scale 0.98, opacity 0, 180ms ease-in; blur and scrim go back over the same 180ms | `--ch-glass-out` |
| Search results change | Rows swap in place, no slide; the selection fill moves without animating | none |
| Bell card done or kept | Card slides 120px to the left (cleared) or right (kept) with a 2° tilt and fades over 260ms, cubic-bezier(.3,.7,.2,1); the next card takes its place; its tick fills green or brass | none |
| Caret | Blinks 1.1s, steps | none |
| iPhone groups | Press: fill rgb(255 255 255 / .12) while held, no scale | none |

## Reduce Motion

Glass fades in and out over 150ms with no move or scale. The page blur appears
at once with the fade. Bell cards
cross-fade. The caret does not blink. Spinners turn at a third of the speed.

## Reduce Transparency

The panel is solid (light #faf8f1, dark #202823), the page is dimmed with a 50%
scrim and not blurred.
