TITLE: Clubhouse · Known issues after the 10 Dec audit (tracking)
LABELS: clubhouse, kind:tracking, product:golfhelm, source:claude, severity:p2

Every open Clubhouse problem left after the 10 Dec 2026 audit and its fix pass (#2827), each checked against `main` `b0a82e274defeea7059767f9aac40fbdf34e756c` on 12 Dec 2026 and filed as one issue in the format of `docs/operations/ISSUE_STANDARD.md`. The same list is in `docs/clubhouse/ORIENTATION.md`, "Known issues by tab".

Screenshots for every issue are taken from the preview fixtures (`/clubhouse-preview/<fixture>`) or the staging demo team, never from a real team. Three issues cannot be drawn from today's fixtures (Team Hub latest post, CoachHelm Re-check card, strokes gained); adding the fixture state is part of each one's acceptance.

## Home

- [ ] ISSUE_HOME_PERF (p2): measure first open with Server-Timing before changing the loader

## CoachHelm

- [ ] ISSUE_CH_RECHECK (p2): lone "Re-check reads" card when the team record is empty
- [ ] ISSUE_CH_HEAD (p2): desk page title is screen-reader only
- [ ] ISSUE_CH_CHARTS (p2): charts drawn on the green feature card (also Stats; 12-10 finding #25)
- [ ] ISSUE_CH_OPTIONF (p2, needs Nick): green card title bars vs law 5

## Stats

- [ ] ISSUE_SG (p1): team strokes gained -5.7 on Stats vs -5.6 on CoachHelm (DB3)
- [ ] ISSUE_TAP (p2): sm segmented keys 26 px and sm buttons 30 px under 44 pt (every tab)

## Calendar

- [ ] ISSUE_CAL_LIST (p2): List blank with a lone "Show N earlier days" button when only past events are in range
- [ ] ISSUE_CAL_INSPECTOR (p2): desk inspector says "Nothing on the team calendar today" with no next event

## Rounds and Tournaments

- [ ] ISSUE_TOURN_EMPTY (p2): empty state is a floating trophy and one line, no card, no next step
- [ ] ISSUE_PLACEHOLDER (p3): placeholders "72.8", "134" and "72" read as data

## Qualifiers

- [ ] ISSUE_QF_RULE (p3): phone section heads draw a 3 px double rule

## Team Hub

- [ ] ISSUE_HUB_LATEST (p1): "No announcements yet" while Updates lists announcements (DB2)
- [ ] ISSUE_HUB_FILE (p3): file icons lose their border at the folded corner

## Settings

- [ ] ISSUE_SEASON (p2): Team field and join card still show the free-text season

## Every tab

- [ ] ISSUE_DARK_KEY (p3, needs Nick): dark primary key 4.98:1, under the 7:1 direction (12-10 finding #28)

## Docs

- [ ] ISSUE_DOCS (p3): design documents contradict each other (C3 to C9, C14, and two wrong citations in ORIENTATION.md)

## Held as owner calls (not filed)

The 12-10 audit held these as product decisions, not defects. They stay as they are until Nick says otherwise:
- Team Hub feature card spent on "No trips planned" (finding #10, `widgets.tsx:242`)
- Qualifiers section heads on the paint (finding #11). ISSUE_QF_RULE is only the phone double border; confirm with Nick that it is outside this hold.
- Practice empty state (finding #26, `PracticeHome.tsx:345`)
- Rounds tee slot (finding #27, `TeamRounds.tsx:125`)
- Not defects by decision: Qualifiers dark plates (#12), CoachHelm coins (#17), Messages "Yo" (#19)

## Fixed in open PR #2841 (not filed)

Still on `main` at `b0a82e2`; PR #2841 (`agent/clubhouse-bug-fixes`) fixes them with tests and needs Nick's word to merge:
- Practice score entry: an older score kept on the phone can overwrite a newer saved one (`ScoreEntry.tsx`, `useKeptScoreSender`)
- Practice score entry: Clear does nothing to a score kept only on the phone (`ScoreEntry.tsx`, `clear()`)
- Nested picker inside the phone event editor opens at full height (`calendar.css`, descendant `.ch-modal__panel` selector)
- Bridge Sentry stack text stored without redaction or a length cap (`src/lib/admin/sentry-stack.ts`)
- Rounds library search ignores the course library name (`RoundsLibrary.tsx:64`)

## Never checked: real iPhone, Sentry

- No audit has closed the device tier (real iPhone, tier D): the 10 Dec audit measured in Chromium, Playwright WebKit and Safari only. Issues that name a real-iPhone check: ISSUE_TAP, ISSUE_HOME_PERF. Older open device items: SMOOTHNESS SM-05 and SM-06, POPUP and ALL_PAGE physical keyboard, VoiceOver and frame pacing, bell badge (12-10 finding #29).
- Sentry was not checked in the 10 Dec audit or for these issues. Production errors on Clubhouse routes are unknown.

### UI Constitution check (2026-12-12)

- [ ] ISSUE_CONST_PUSH
- [ ] ISSUE_CONST_TRUST
- [ ] ISSUE_CONST_KEYS
- [ ] ISSUE_CONST_DRAG
- [ ] ISSUE_CONST_AI
- [ ] ISSUE_CONST_COPY
- [ ] ISSUE_CONST_IPAD
- [ ] ISSUE_CONST_LOOP
- [ ] ISSUE_CONST_SELECT
- [ ] ISSUE_CONST_SPARKLE
