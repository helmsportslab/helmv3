# Clubhouse cross-page changes

## 2026-12-24 — Team Hub workspace layouts (RD-003)

```text
Design package: RD-003 Build Doc, design option C "Score slips"
PR/commit:      #3290
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/team-hub.css`: the `.ch-ws-*` rules for the Rounds, Travel, Week,
  Tasks, Announcements and Documents workspaces. Only Team Hub loads them.

### Why

- Each workspace draws its RD-003 layout. The page's own change note is in
  `pages/P010-hub/changes/2026-12-24-workspaces.md`.

### Verification

- Team Hub tests and the Clubhouse test suite.
