# P007 — Changelog

## 2026-12-13 — Messages: reachable acknowledgement keys, text that scales

```text
Design package: none (signed-in iPhone 18 Pro passes and a premium review against docs/design/UI_CONSTITUTION.md, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/messages-inbox.css`: Acknowledge and Open reach 44pt to a finger;
  the acknowledgement body follows Text Size with its title (NA-9 reading
  scale); the eyebrow icon scales with its text and sits on the first line; a
  pinned face's bubble keeps the XXL cap, so it no longer covers the face.

### Why

- Found in the signed-in iPhone passes of 12 Dec 2026; each finding was checked
  in code before it was fixed.

### Verification

- Seen on the iPhone 18 Pro simulator, signed in on staging, in light, dark,
  the largest text size, Bold Text, Increase Contrast and Reduce Transparency
  (`tools/ios/bin/helm-ios signed-in`); the labelled screens are in the PR.
- `npm run typecheck`, `npm run clubhouse:check` and the screen's tests pass.
