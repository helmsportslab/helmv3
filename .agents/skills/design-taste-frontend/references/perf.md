# Performance

Measure with Helm's own tools (`npm run clubhouse:perf`, the `helm-safari-performance` skill), not the budgets of a
website kit.

- **No shift.** Reserve space for images, bars, counters and anything that loads later. Give every image a `width` and
  `height` or an `aspect-ratio`.
- **Size images.** Serve about twice the shown width, no more. Lazy-load below the first screen, never in it.
- **Animate transform and opacity.** Never height, padding or layout.
- **No layout reads in move or scroll handlers.** Use an observer or a CSS timeline.
- **Every visual renders.** A chart, photo or canvas that shows only its background is a fault at every width. Each has a
  loading, empty and failed state.
- **Fonts.** Load only the weights in use.
- **Judge smoothness by dropped frames** over a full scroll, not by the average. Take the median of several runs: one run
  on a busy machine is noise, and a wide spread means run it again.
