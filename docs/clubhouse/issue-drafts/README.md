# Clubhouse issue drafts (2026-12-12)

Drafts written to [the issue standard](../../operations/ISSUE_STANDARD.md),
waiting to be filed on GitHub with screenshots. They were written in a cloud
session that could not run a browser, so each one has a `SCREENSHOTS_PENDING`
line listing the shots it needs (fixture, viewport, theme).

## How to file one

1. Each draft is a `.txt` file, so the issue body keeps its line breaks.
   Line 1 is the title (`TITLE:`), line 2 the labels (`LABELS:`). The rest is
   the body.
2. Take the listed shots from the dev fixtures (`/clubhouse-preview/<fixture>`,
   list in `e2e/clubhouse-ui-check/screens.ts`), phone 402 and desk 1440, light
   and dark. Never sign in to production, and use fixture data only: this repo
   is public.
3. Replace the `SCREENSHOTS_PENDING` block with a Screenshots section, then file
   the issue.
4. File `TRACKING.txt` last, replacing each `ISSUE_*` key with the real number,
   and replace the same keys in [ORIENTATION.md](../ORIENTATION.md).
5. Never add `agent:ready`.

Delete this folder once every draft is filed.

## Index

| Key | Severity | Title |
| --- | --- | --- |
| CAL_INSPECTOR | p2 | Clubhouse · Calendar inspector (both, desk): green Today plate says "Nothing on the team calendar today" and offers no next event |
| CAL_LIST | p2 | Clubhouse · Calendar List (both, phone and desk): blank list with a lone "Show N earlier days" button when the range holds only past events |
| CH_CHARTS | p2 | Clubhouse · CoachHelm Team and Stats (coach, phone and desk): charts drawn on the green feature card |
| CH_HEAD | p2 | Clubhouse · CoachHelm (coach, desk): page title is screen-reader only, so the desk page has no visible head |
| CH_OPTIONF | p2 | Clubhouse · CoachHelm Team (coach, desk): green card title bars contradict law 5; owner to settle the doc or the code |
| CH_RECHECK | p2 | Clubhouse · CoachHelm Team (coach, desk): a lone "Re-check reads" card under the board when the team record is empty |
| CONST_AI | p2 | Clubhouse · CoachHelm Ask (both, phone and desk): the chat never says it is an AI that can be wrong, and an answer has no way to say it was wrong |
| CONST_COPY | p3 | Clubhouse · Onboarding and sign-in errors (both, phone and desk): failures still say "Please", "Something went wrong" and "An unexpected error occurred", and the error-copy test misses them |
| CONST_DRAG | p2 | Clubhouse · Settings CoachHelm priorities (coach, phone): reordering is touch-and-hold drag only; the Move up and Move down buttons are hidden from touch |
| CONST_IPAD | p3 | Clubhouse · Every tab (both, iPad portrait 744 and 820): the phone breakpoint sits exactly on the iPad Air and 10th-generation iPad width, so those iPads get the phone layout while an 834 iPad gets the desk |
| CONST_KEYS | p2 | Clubhouse · Every tab, Calendar, Live and CoachHelm reads (both, desk): single-letter shortcuts (G then a letter, /, ?, N, T, R, J, K) cannot be turned off |
| CONST_LOOP | p3 | Clubhouse · Sign in and onboarding (both, phone and desk): the golf-course scene loops for as long as the page is open and has no pause control |
| CONST_PUSH | p2 | Clubhouse · Push notifications and the bell (both, phone lock screen and desk bell): a sender's email address becomes the title, and the other titles are Title Case with "Please" and hyphen minus signs |
| CONST_SELECT | p3 | Clubhouse · Every tab (both, native iOS app): text outside paragraphs and headings cannot be selected or copied, because the body is user-select none |
| CONST_SPARKLE | p3 | Clubhouse · Shell, Stats, Roster, Settings, Classes and Welcome (both, phone and desk): the sparkle icon means five different things, and CoachHelm already has its own mark |
| CONST_TRUST | p2 | Clubhouse · Settings > Account (both, phone and desk): "Signs you out on this device" signs you out everywhere, and Delete account never says how long it takes or what is kept |
| DARK_KEY | p3 | Clubhouse · Every tab (both, phone and desk, dark): primary button label reads 4.98:1, under the 7:1 direction; owner call |
| DOCS | p3 | Clubhouse · Design documents (none, docs): the design language, rules, Constitution and MOBILE.md contradict each other |
| HOME_PERF | p2 | Clubhouse · Home (both, phone and desk): measure first open with Server-Timing before changing the loader |
| HUB_FILE | p3 | Clubhouse · Team Hub Files tile (both, phone and desk): file icons lose their border along the folded corner |
| HUB_LATEST | p1 | Clubhouse · Team Hub (both, phone and desk): "Latest post" says "No announcements yet" while the Updates tile lists announcement updates |
| PLACEHOLDER | p3 | Clubhouse · Log a round and Tournaments live entry (both, phone and desk): placeholders "72.8", "134" and "72" read as entered data |
| QF_RULE | p3 | Clubhouse · Qualifiers list (both, phone): section heads "Active", "Upcoming" and "Concluded" draw a 3 px double rule |
| SEASON | p2 | Clubhouse · Settings Team and Join team (both, phone and desk): the free-text season ("2025-26") is still shown |
| SG | p1 | Clubhouse · Stats and CoachHelm Team (coach, phone and desk): team strokes gained reads -5.7 on Stats and -5.6 on CoachHelm for the same window |
| TAP | p2 | Clubhouse · Stats and every tab (both, phone): small segmented controls (26 px keys) and small buttons (30 px) under the 44 pt target |
| TOURN_EMPTY | p2 | Clubhouse · Tournaments (player, phone and desk): empty state is a floating trophy tile and one line with no card and no next step |
| TRACKING | | Tracking issue, filed last |

[CONSTITUTION_CHECK.md](CONSTITUTION_CHECK.md) is the article-by-article table
behind the `CONST_*` drafts.

## Vibe-coded look and design rules (second batch)

[`vibe/`](vibe/) holds 65 drafts on what makes Clubhouse look generated on
phone and desk, plus `vibe/TRACKING.txt`, which opens with the Apple-level
point of view and lists every draft by area.
[`design-rules/`](design-rules/) holds 10 drafts on rules that limit the
design (all `needs-partner-decision`) and `KEEP.txt`, the rules to keep, which
is a note and not an issue.

These drafts use the same `TITLE:` and `LABELS:` lines and a
`SCREENSHOTS_PENDING` marker under a Screenshots section that lists each shot
(fixture, viewport, theme, what to outline). Replace the marker and the list
with the pictures. References like `vibe/HOME_01` point to other drafts in
this batch; replace them with issue numbers when filing. File
`vibe/TRACKING.txt` last.
