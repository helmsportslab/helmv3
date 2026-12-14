TITLE: Clubhouse · Design documents (none, docs): the design language, rules, Constitution and MOBILE.md contradict each other
LABELS: clubhouse, documentation, product:golfhelm, design-system, severity:p3, source:claude

## Where

- Files: `design/refresh/DESIGN_LANGUAGE.md`, `docs/clubhouse/DESIGN_RULES.md`, `docs/design/UI_CONSTITUTION.md`, `docs/clubhouse/MOBILE.md`, `CONTRIBUTING.md`, `docs/clubhouse/ORIENTATION.md`
- No route, role, viewport or theme: this is a documentation issue.

## Screenshots

SCREENSHOTS_PENDING
- No screen is involved. No screenshots needed; the line references below are the evidence.

## Steps to reproduce

1. Open each file at `b0a82e2` at the lines listed below.
2. Compare the paired statements.

## Actual

Each row is a pair of statements that cannot both be true. Lines are on `b0a82e2` and were re-read for this issue.

| ID | Topic | One doc says | Another says | What the code does |
|---|---|---|---|---|
| C3 | Elevations | "Three elevations and no others" (`DESIGN_LANGUAGE.md:27`) | "Four named elevations" (`:208`), heading "The four named elevations" (`:134`), and the banned list bans "A fourth elevation" (`:305`) | Four tokens: flat, card, raised, overlay |
| C4 | Contrast target | "Target 4.9:1 for all text, floor 4.5:1" (`DESIGN_LANGUAGE.md:42`) | 7:1 aim in law 1 (`:25`) and `UI_CONSTITUTION.md:39` | Body text aims at 7:1; the dark primary key is 4.98:1 (ISSUE_DARK_KEY) |
| C5 | Type roles | "Nine roles" (`DESIGN_LANGUAGE.md:248`, `:307`; `DESIGN_RULES.md:33`) | The type-role table lists 13 roles (`DESIGN_LANGUAGE.md:169-187`, generated from tokens) | 13 role tokens |
| C6 | Push duration | 462 ms (`DESIGN_LANGUAGE.md:274`) | 260 ms (`MOBILE.md:88`); 520 ms push and 312 ms pop (`DESIGN_RULES.md:35`) | Tokens and `motion-durations-pinned.test.ts`: 520 / 312 ms |
| C7 | Tab bar | "No tab bar" (`DESIGN_LANGUAGE.md:242`) | "tab bar" (`MOBILE.md:42, 83, 86`) | Section strip, no tab bar |
| C8 | Minimum text size | "No text under 11 pt" (`UI_CONSTITUTION.md:108`) | The 11-13 audit's F-0014 (CR-03) expects "Phone text ≥ 12 px" (`docs/clubhouse/audit/2026-11-13/findings.jsonl:14`) | Not checked for this issue |
| C9 | Tap target | 44 × 44 for touch (`UI_CONSTITUTION.md:77`; `MOBILE.md:76`) | "Block at 24, report at 44" (`UI_CONSTITUTION.md:682`) | sm segments 26 px, sm buttons 30 px (ISSUE_TAP) |
| C14 | Screenshots in git | "Screenshots do not belong in the tree … `git lfs ls-files` returns zero" (`CONTRIBUTING.md:73-80`) | — | `git ls-tree` on `b0a82e2` lists 591 tracked png/jpg/gif/webp files, 330 of them under `design/refresh/` |

Also wrong in the new orientation page: `docs/clubhouse/ORIENTATION.md` (design-doc conflicts table, "Desk title" row) says "Law 2: 30 px title (L26)". On `b0a82e2`, `DESIGN_LANGUAGE.md:26` is law 2 about the page paint and does not mention a 30 px title; the "30px large title" wording is only in a dated change note, `docs/clubhouse/pages/P001-shell/changes/2026-11-20-desk-shell.md:16`, superseded by the 40 px decision (`docs/clubhouse/changes/2026-11-24-desk-title.md`). The orientation table also cites the dark key at `tokens.css:1344,1428`; the tokens are at 1345 and 1429.

Left out on purpose:
- C1 (law 5 vs Option F green title bars) needs an owner decision and is ISSUE_CH_OPTIONF.
- C10 (viewport 390 vs 402), C11 (rules location `.claude/rules` vs `DESIGN_RULES.md`), C12 (ghost button undecided vs shipped) and C13 (Segmented deferred vs shipped) were fixed in PR #2852.

## Expected

One statement per topic, matching the code, with the other documents pointing to it. `DESIGN_LANGUAGE.md` is "the one source for how Clubhouse looks" (`:3`), so it wins unless an owner decision says otherwise.

## Measurements

- Contradictions open: 8 (C3 to C9, C14) plus 2 wrong citations in `ORIENTATION.md`.
- Tracked rasters on `b0a82e2`: 591 (330 under `design/refresh/`).

## Code

- C3: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L27, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L134, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L208, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L305
- C4: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L42, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/design/UI_CONSTITUTION.md#L39
- C5: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L169-L187, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L248, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L307, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/clubhouse/DESIGN_RULES.md#L33
- C6: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L274, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/clubhouse/MOBILE.md#L88, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/clubhouse/DESIGN_RULES.md#L35
- C7: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/design/refresh/DESIGN_LANGUAGE.md#L242, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/clubhouse/MOBILE.md#L42, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/clubhouse/MOBILE.md#L83-L86
- C8: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/design/UI_CONSTITUTION.md#L108, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/clubhouse/audit/2026-11-13/findings.jsonl#L14
- C9: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/design/UI_CONSTITUTION.md#L77, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/design/UI_CONSTITUTION.md#L682, https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/clubhouse/MOBILE.md#L76
- C14: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/CONTRIBUTING.md#L73-L80
- 30 px wording: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/docs/clubhouse/pages/P001-shell/changes/2026-11-20-desk-shell.md#L16

## Cause

Owner decisions and token changes landed in code and change notes without a matching edit to every document that restates them.

## Proposed fix

Proposal, docs only:
- C3: say four elevations everywhere (`:27`, `:305`), matching the tokens.
- C4: make `:42` say "aim 7:1 for text, floor 4.5:1" to match law 1 and the Constitution; mention the dark key exception or its issue.
- C5: say "thirteen roles" or regroup the table into nine; the table is generated, so change the prose (`:248`, `:307`, `DESIGN_RULES.md:33`).
- C6: state 520 / 312 ms in `DESIGN_LANGUAGE.md:274` and `MOBILE.md:88`, citing the pinned test.
- C7: replace "tab bar" in `MOBILE.md` with "section strip".
- C8: pick 11 pt or 12 px as the floor and write it in both places.
- C9: state 44 pt as the rule and 24 px as what the automated check blocks, in one sentence, in both documents.
- C14: correct `CONTRIBUTING.md` to say rasters are tracked today (591 on `b0a82e2`) and that new screenshots go to PRs or the `issue-assets` branch; moving the existing files is a separate chore.
- Fix the two `ORIENTATION.md` citations.
- C4 and C8 touch values Nick set; if a chosen number differs from his, ask in the PR.

## Acceptance criteria

- [ ] Each of C3, C4, C5, C6, C7, C8, C9 and C14 reads the same in every listed document and matches the code.
- [ ] `ORIENTATION.md` no longer cites a 30 px law 2 or `tokens.css:1344,1428`.
- [ ] `npm run clubhouse:check` passes (it checks the generated token tables in `DESIGN_LANGUAGE.md`).

## Verify

- `npm run clubhouse:check`
- `grep -n "Three elevations\|Nine roles\|nine roles\|462ms\|tab bar\|260ms" design/refresh/DESIGN_LANGUAGE.md docs/clubhouse/MOBILE.md docs/clubhouse/DESIGN_RULES.md` returns nothing that contradicts the fix.

## Links

- Contradiction list: the 2026-12-12 docs read (C1 to C14, kept outside the repo) and `docs/clubhouse/ORIENTATION.md` design-doc conflicts table.
- PR #2852 (fixed C10 to C13).
- Related: ISSUE_CH_OPTIONF (C1), ISSUE_DARK_KEY (C4), ISSUE_TAP (C9).
- Tracking: ISSUE_TRACKING
