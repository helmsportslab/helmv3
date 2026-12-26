<!-- markdownlint-disable MD013 -->

# Clubhouse swap looks (RD-011)

Design reference for a restyle, not app code. Nothing here is imported anywhere.

Each option is a stylesheet that goes on top of the current Clubhouse styles. Layout, markup,
content and components stay as they are.

| Layer | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- |
| G gradient | Morning fairway | Low sun | Mown stripes | On the green |
| C cards | Scorecard | Name plate | First light | Scoreboard |
| V charts | Bold ink | Yardage book | Contour | Pegs |
| A contrast and accent | Ink | Fresh cut | Fine line | Mint on pine |

`css/<option>.css` holds one option in light and dark. `css/mix-*.css` holds the four ready mixes.
For any other mix: `node docs/clubhouse/rd-011-swap/generate.cjs G2-C3-V1-A4`.

**Picked: G2-C2-V2-A2.** `css/mix-g2-c2-v2-a2.css` holds it, and `css/v2-tables-and-charts.css` holds the
chart and table styling that goes with it (load it after the mix). `missed-parts.md` lists the parts the mix
does not name yet; each one needs a decision before the swap is done.

When a mix is picked, turn its values into Clubhouse tokens and shared styles, and delete this folder.
These parts draw their own look and need a small edit each: calendar event rows and day panel,
qualifier leaderboard sheet and lifted tiles, the team rounds number block, practice day tiles, the player
drill card, and the desktop team bars in Pegs. CoachHelm Ask is left alone.

## Motion

`motion-spec.md` is what moves, when and for how long, with the Reduce Motion version. It replaces the `lk-*` entrance animations in the css files here, which were for the playground only.
