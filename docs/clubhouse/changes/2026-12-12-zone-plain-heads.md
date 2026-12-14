# Shared pieces — Changelog

## 2026-12-12 — Zone: plain heads and a solid big figure (#2925, #2917)

```text
Design package: none (DESIGN_LANGUAGE laws 3-4, §4, §5, §10; issues #2925, #2917)
PR/commit:      agent/ch-round-review
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

`ui/Zone.tsx` drops its `n` and `alt` props and the numbered coin; `def` is
optional. The zone's
heading id comes from its title and `useId`, so two zones never share one. In
`ui.css` the coin, its
forced-colours entry, the gold dash under the title, the 3 px champagne stripe
and `.ch-zn--alt` are
gone: every zone is `--ch-ivory-25` paper with a hairline (`--ch-separator`)
between zones.
`.ch-znbig` is solid `--ch-text-primary` (gain and loss inks when toned); no
gradient-filled type is
left in Clubhouse CSS. Pages: Round review (P011), Stats player (P005) and team
(P004).
