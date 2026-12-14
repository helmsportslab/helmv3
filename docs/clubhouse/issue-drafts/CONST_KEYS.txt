TITLE: Clubhouse · Every tab, Calendar, Live and CoachHelm reads (both, desk): single-letter shortcuts (G then a letter, /, ?, N, T, R, J, K) cannot be turned off
LABELS: clubhouse, kind:bug, product:golfhelm, role:coach, role:player, design-system, severity:p2, source:claude

## Where

- Production routes: every `/golf/dashboard/*` page on a desk (the command layer); `/golf/dashboard/calendar` (N, T); `/golf/dashboard/live` (R); a CoachHelm read page (J, K)
- Preview fixtures: `/clubhouse-preview/home`, `/clubhouse-preview/calendar`, `/clubhouse-preview/live`, `/clubhouse-preview/coachhelm-read`
- Role: both (N is coach-only on Calendar; the rest reach both)
- Viewport: desk 1440 × 900 (Chromium); also an iPad with a hardware keyboard on the desk layout
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: the Keyboard shortcuts sheet (press ? on `/clubhouse-preview/home`) with the "They work anywhere except while you are typing." line and the G-letter list outlined
- coach-desk-light: Settings > Preferences (`/clubhouse-preview/settings?section=preferences`), outlining that no shortcut switch exists
- coach-desk-light: Calendar before and after pressing T with focus on the page (not in a field), to show a bare letter acts

## Steps to reproduce

1. Run the preview server and open `/clubhouse-preview/calendar` at 1440 × 900.
2. Click on the page background so focus is not in a field.
3. Press T (jumps to today), N (opens a new event for a coach), G then S (goes to Stats), / (opens search), ? (opens the shortcuts sheet).
4. Open Settings > Preferences and look for a way to turn these off or change them.

## Actual

Bare letters act anywhere a field or dialog does not have focus. The command layer listens on `window` in the capture phase (`CommandLayer.tsx:219`) and maps G (arm, then any section letter), `/` and `?` with no modifier (`shortcuts.ts:183-190`). Pages add their own: Calendar N and T (`Calendar.tsx:873-876`), Live R (`LiveView.tsx:107`), CoachHelm reads J and K (`ReadPage.tsx:114`). The shortcuts sheet says "They work anywhere except while you are typing." (`ShortcutsSheet.tsx:33`). No setting turns them off or remaps them; Settings > Preferences has Animations, distance, clock and Haptics only.

## Expected

A person who uses speech input or a switch, or who brushes keys, can turn single-character shortcuts off (or remap them, or they act only while a specific control has focus).

Constitution: Article VIII (Native feel on the desktop, "A command palette" row): "Single-key shortcuts need a way to turn them off (WCAG 2.1.4)". WCAG 2.1.4 Character Key Shortcuts is Level A.

## Measurements

From source on `b0a82e2`:
- 4 window-level listeners with bare-letter keys: the command layer (G + letter, `/`, `?`), Calendar (N, T), Live (R), CoachHelm read (J, K).
- The G sequence reaches every sidebar section (one letter each, `navLetters`, `shortcuts.ts:57-91`).
- `lib/roving.ts:45` maps J and K only while focus is inside a list widget; that one is allowed by 2.1.4 (active only on focus) and is out of scope.
- 0 settings or preference keys for shortcuts (`rg -i "shortcut" src/clubhouse/screens/settings` finds none).

## Code

- `src/clubhouse/shell/command/shortcuts.ts:163-190` (`interpretKey`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/shell/command/shortcuts.ts#L163-L190
- `src/clubhouse/shell/command/CommandLayer.tsx:145-219` (window listener): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/shell/command/CommandLayer.tsx#L145-L219
- `src/clubhouse/screens/calendar/Calendar.tsx:873-876`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/calendar/Calendar.tsx#L873-L876
- `src/clubhouse/screens/live/LiveView.tsx:100-111`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/live/LiveView.tsx#L100-L111
- `src/clubhouse/screens/coachhelm/read/ReadPage.tsx:108-118`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/read/ReadPage.tsx#L108-L118
- `src/clubhouse/shell/command/ShortcutsSheet.tsx:33`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/shell/command/ShortcutsSheet.tsx#L33
- Settings > Preferences: `src/clubhouse/screens/settings/Preferences.tsx:20-60`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/Preferences.tsx#L20-L60
- Tests: `src/clubhouse/shell/command/__tests__/shortcuts.test.ts`, `command-layer.test.tsx`, `page-keys.test.tsx`.

## Cause

The shortcut model (Linear's G sequence plus page letters) was built with typing and dialog suppression but no off switch, and each page binds its own letters directly on `window`.

## Proposed fix

Proposal:
- Add a device preference "Keyboard shortcuts" (on by default) beside Animations in Settings > Preferences, stored with the other device prefs (`useDevicePrefs`, `screens/settings/hooks.ts`).
- Pass it into `interpretKey`'s context (`ctx.letters: boolean`) so G, `/` and `?` return `none` when off; Cmd/Ctrl chords (K, comma, digits) keep working.
- Have each page's letter handler (Calendar N and T, Live R, CoachHelm J and K) read the same preference, ideally through one small hook beside `usePageKeys` (`shell/command/page-keys.ts`, which today only registers the keys for the sheet), instead of four separate `window` listeners.
- Name the switch in the shortcuts sheet ("Turn these off in Settings > Preferences").

## Acceptance criteria

- [ ] Settings > Preferences (desk and phone) has a Keyboard shortcuts switch.
- [ ] With it off, G + letter, `/`, `?`, Calendar N and T, Live R and CoachHelm J and K do nothing; Cmd/Ctrl+K, Cmd/Ctrl+comma and Esc still work.
- [ ] `shortcuts.test.ts` covers `interpretKey` with the switch off; `page-keys.test.tsx` covers a page letter with it off.
- [ ] The shortcuts sheet names the switch.

## Verify

- `npm run test:file -- src/clubhouse/shell/command/__tests__/shortcuts.test.ts`
- `npm run test:file -- src/clubhouse/shell/command/__tests__/page-keys.test.tsx`
- `/clubhouse-preview/calendar` and `/clubhouse-preview/settings?section=preferences` at 1440 × 900 (Chromium): press T with the switch on and off.

## Links

- WCAG 2.2 SC 2.1.4 Character Key Shortcuts: https://www.w3.org/TR/WCAG22/#character-key-shortcuts
- `docs/design/UI_CONSTITUTION.md` Article VIII.
- Tracking: ISSUE_TRACKING
