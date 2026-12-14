TITLE: Clubhouse · Shell, Stats, Roster, Settings, Classes and Welcome (both, phone and desk): the sparkle icon means five different things, and CoachHelm already has its own mark
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, design-system, severity:p3, source:claude

## Where

- Production routes: shell account menu and phone account sheet (What's new), `/golf/dashboard/whats-new`, Stats player view, Roster row menu, Settings (CoachHelm section and Preferences), Classes > Import schedule, the post-sign-in Welcome
- Preview fixtures: `/clubhouse-preview/home` (coach, account menu), `/clubhouse-preview/settings?section=coachhelm`, `/clubhouse-preview/settings?section=preferences`, `/clubhouse-preview/coachhelm-ask` (BallMark, for comparison)
- Role: both (What's new and Import are coach-only)
- Viewport: phone 402 × 874 (WebKit) and desk 1440 × 900 (Chromium)
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: account menu open, outlining the sparkle on "What's new"
- coach-desk-light: Stats player view, outlining the sparkle on the "CoachHelm" button
- coach-desk-light: Settings > Preferences, outlining the sparkle beside "Animations" and "Gesture curve (testing)"
- coach-desk-light: Classes > Import schedule, outlining the sparkle on "Read schedule"
- coach-desk-light: CoachHelm Ask home, outlining the BallMark, CoachHelm's own mark

## Steps to reproduce

1. Run `rg -n "\bSparkles?\b" src/clubhouse --glob '!**/__tests__/**' --glob '!src/clubhouse/preview/**' | grep -v "import "`.
2. Open each fixture above and compare what the same icon stands for.

## Actual

17 uses of lucide `Sparkles`/`Sparkle` carry at least five meanings:

| Meaning | Where |
|---|---|
| What's new (an activity feed) | `shell/Sidebar.tsx:169`, `shell/AccountSheet.tsx:115`, `shell/command/commands.ts:81`, `whats-new/WhatsNew.tsx:155` (empty state) |
| CoachHelm (the AI) | `stats/StatsPlayer.tsx:316,394` (button labelled "CoachHelm"), `roster/Roster.tsx:395` ("View insights"), `settings/SettingsView.tsx:39`, `settings/phone/SettingsPhone.tsx:33`, `settings/CoachHelm.tsx:332,378`, `auth/Welcome.tsx:30` |
| An AI action on pasted text | `classes/ImportSchedule.tsx:457` ("Read schedule") |
| Motion preferences | `settings/Preferences.tsx:29` (Animations), `:33` (Gesture curve) |
| Generic "updates" fallback | `auth/Welcome.tsx:46` (any unknown category), `:213` (empty state for messages, rounds and RSVPs) |

Meanwhile CoachHelm has a distinct mark of its own, `BallMark`, used across 7 files (its definition, the Ask home, thinking states). So on Settings the CoachHelm row shows a sparkle, while on the CoachHelm page it is a ball.

## Expected

One icon, one meaning. CoachHelm is shown with its own mark (BallMark) or a plain label; actions are labelled by what they do ("Read schedule" needs no sparkle); What's new and motion preferences get icons that say what they are (or none: a menu row does not need an icon on every line).

Constitution: Article XIII (The tells of vibe-coded UI): "Sparkles for AI … Says 'generated' before the user reads a word … Name the actual action". Article XIX: "the sparkle icon standing in for the action (NN/g found its meaning 'widely and wildly varied'); label the action instead". Article XII: "Show AI work in the product's own components rather than a separate sparkle-branded style."

## Measurements

From source on `b0a82e2`, excluding tests and previews:
- `Sparkles`/`Sparkle` uses: 17 lines in 12 files; distinct meanings: 5.
- `BallMark` (CoachHelm's own mark): 7 files, including its definition.

## Code

- `src/clubhouse/shell/Sidebar.tsx:169`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/shell/Sidebar.tsx#L169
- `src/clubhouse/shell/AccountSheet.tsx:115`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/shell/AccountSheet.tsx#L115
- `src/clubhouse/screens/stats/StatsPlayer.tsx:316`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/stats/StatsPlayer.tsx#L316
- `src/clubhouse/screens/classes/ImportSchedule.tsx:457`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/classes/ImportSchedule.tsx#L457
- `src/clubhouse/screens/settings/Preferences.tsx:29-33`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/Preferences.tsx#L29-L33
- `src/clubhouse/screens/settings/CoachHelm.tsx:332`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/CoachHelm.tsx#L332
- `src/clubhouse/screens/auth/Welcome.tsx:30-46`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/auth/Welcome.tsx#L30-L46

## Cause

Sparkles was picked screen by screen as a friendly "something new or smart" icon, before CoachHelm got its BallMark identity; nothing in the icon ratchets checks meaning.

## Proposed fix

Proposal (owner picks the icons):
- CoachHelm references (Stats, Roster, Settings, Welcome): use `BallMark` at icon size, or drop the icon and keep the label.
- Import schedule: drop the icon; the label "Read schedule" already says the action.
- What's new: a feed or bell-like icon, or no icon in the account menu.
- Preferences: no icons beside row labels (other Settings rows have none), or a motion-specific icon.
- Welcome fallback: a neutral icon (for example `Bell`), not the AI's.
- Optional ratchet: a test that `Sparkles` is imported only where the owner allows.

## Acceptance criteria

- [ ] Each remaining sparkle (if any) has one documented meaning.
- [ ] CoachHelm is shown with the same mark on Settings, Stats, Roster and Welcome as on its own page.
- [ ] "Read schedule", the motion preferences and the Welcome fallback no longer use the AI's icon.

## Verify

- `rg -n "\bSparkles?\b" src/clubhouse --glob '!**/__tests__/**' --glob '!src/clubhouse/preview/**' | grep -v "import "` shows only the allowed uses.
- Fixtures above at 1440 × 900 (Chromium) and 402 × 874 (WebKit).

## Links

- NN/g, The AI sparkles icon problem: https://www.nngroup.com/articles/ai-sparkles-icon-problem/
- `docs/design/UI_CONSTITUTION.md` Articles XII, XIII and XIX.
- Tracking: ISSUE_TRACKING
