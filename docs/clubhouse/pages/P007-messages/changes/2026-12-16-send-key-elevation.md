# P007 — Changelog

## 2026-12-16 — The send key sits on the green drop, no lit rim (#2920)

```text
Design package: issue #2920 (DESIGN_LANGUAGE §4: no lit inset rim)
PR/commit:      agent/ch-dec12-lanes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/messages.css`: the ready send key (`.ch-ms-send.is-ready`) reads
  `--ch-drop-green-3` in place of `--ch-messages-x4` (a white lit top rim) and
  the local `--ch-ms-send-drop`; both variables are gone.

### Verification

- `lit-rims.test` (messages.css now 0) and the send key in WebKit at 390 wide.
