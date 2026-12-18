# Prototype

`index.html` is the HTML of the picked design: the "Zones + Race" tab (option 5)
of Nick's claude.ai artifact "Qualifier leaderboard, 4 iPhone options". Open it
with `?o=5`.

Parameters: `o=1..5` option, `st=live|final|first|empty|loading|offline|error`,
`t=light|dark`, `phase=pre|post|final`, `open=<player id>`, `ins=1` (Insights
open), `toast=1`, `static=1` (no animation).

How this copy was made: the artifact was read through the artifact tool and
written out by hand, with two differences from the original.

- The original embeds the "Instrument" typeface as a base64 woff2 (about 140
  KB). It is left out here. The CSS keeps
  `font-family:"Instrument",-apple-system,system-ui,sans-serif`, so the page
  falls back to the system face. Letter shapes and widths differ a little from
  the artifact; layout sizes do not.
- Nothing else was changed. It was not diffed byte for byte against the
  artifact. Where this copy and the artifact differ, the artifact is the design.

All data in it is sample data.
