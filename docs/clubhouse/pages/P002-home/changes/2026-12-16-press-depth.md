# Up next card reads pushed in

The player's Up next card (`screens/home/UpNext.tsx`) carries the deep press
well (`ui.css .ch-press-well.is-deep`) over its existing deeper-green press
tint, so a press reads as the card sinking. It still never scales (CH-1606).
Every filled key on Home (`ui/Button`) takes the well too. Shared piece:
`docs/clubhouse/changes/2026-12-16-press-depth.md`.
