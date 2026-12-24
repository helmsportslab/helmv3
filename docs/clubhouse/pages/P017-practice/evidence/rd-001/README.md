# RD-001 call sheet: side by side with the picked design

Status: evidence for the RD-001 pull request (branch
`claude/rd-001-practice-plan`, 17 Dec 2026). Committed at
Nick's request ("commit them into the PR"); the house rule is that screenshots
are not committed
(`scripts/clubhouse/shots.mjs`), so this folder can be dropped before merge if
he prefers.

Each image is the design picture on the left (option A "Call sheet", the phone
pictures with their 47 px status bar
cropped) and the build on the right, or a grey "no picture for this state" panel
where the design has none. The
build is Playwright WebKit (1.63) on
`/clubhouse-preview/coachhelm-practice-builder?state=<state>`, the design's
sample data, flag forced on in the preview. Images are WebP at quality 72;
desktop pairs are scaled to two thirds.

## Files

`<width>-<state>[-dark|-big].webp`

| Width | Settings | States |
| --- | --- | --- |
| 390 x 844 | light, dark | all 22 |
| 390 x 844 | Text Size XXL (`-big`, `--ch-type-scale: 1.235`) | loaded, sent, many, stations |
| 390 x 844 | `bigtype` state (the largest standard size, 1.353) | bigtype |
| 402 x 874 | light | all 22 |
| 1440 x 900 | light, dark | all 22 |

`many` also has `many-end` (scrolled to the end, as A_p_many is).

States: loaded, empty, loading, failed, offline, long, many, bigtype, sent,
republish, stale, errors, add, team,
stations, course, time, more, rain, ghosts, kept, notloaded.

Design pictures used: A_p_loaded (loaded), A_p_edit (stations), A_p_empty,
A_p_loading, A_p_error (failed),
A_p_offline, A_p_long, A_p_many (many-end), A_p_big (bigtype, loaded-big),
A_p_sent, A_p_dark (loaded-dark),
A_d_loaded (1440 loaded), A_d_edit (1440 stations).

## Contrast

Every visible text run in 20 states (all but loading and bigtype), its colour
against the composited background
under it, WCAG 2.1: 4.5:1 for text under 24 px (18.66 px bold), 3:1 above.
Colours were read in Chromium
(computed styles), not WebKit.

| Width | Theme | Text runs | Below the need | Lowest |
| --- | --- | --- | --- | --- |
| 390 | light | 801 | 0 | 5.13:1, "Fix 1 thing before publishing." on the error card |
| 390 | dark | 769 | 0 | 4.98:1, "Add a warm-up" (ivory on green) |
| 1440 | light | 1561 | 0 | 4.74:1, the coach-clash line on a selected row |
| 1440 | dark | 1561 | 0 | 4.98:1, "Publish" (ivory on green) |

The header rows Nick flagged ("Fix this text no contrast") read 16.4:1 light and
15.8:1 dark on the 17 Dec page colours.
