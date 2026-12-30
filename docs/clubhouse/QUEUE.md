# Clubhouse work queue

Updated 2026-12-30 against `main` `136aa236c`. This is the list of open
Clubhouse and CoachHelm work and who has it. Read [STATUS.md](STATUS.md) for
what is live. The queue from October to December, with every closed row, is
[history/QUEUE_2026-10_TO_12.md](history/QUEUE_2026-10_TO_12.md).

## How work runs

1. Work arrives as a **package**: one screen or one fix group, with its design,
   spec, code pointers, before pictures and acceptance checks. A package with a
   part missing goes back in one line.
2. The project coordinator adds a row to "Packages" before a thread starts:
   thread, branch, files owned, status. The coordinator keeps this page
   current; a thread does not edit it, so parallel branches never conflict here.
3. One package is one thread, one branch and one pull request. No two running
   packages own the same file. Check a new package's files against the "Files
   owned" cells and "Shared files" below.
4. Order: the redesign first, then urgent and high fixes. Polish waits.
5. Branch from the latest `main`, or from the branch the package names, and
   bring in `main` before a push. No feature flag on a redesign.
6. The pull request stays a draft until every acceptance check passes and real
   screenshots, iPhone and desktop, match the design. It is then handed over
   once for merging. Threads never merge and never deploy.
7. Never hand-edit generated files (`AGENTS.md`, "Commands").

| Status | Meaning |
| --- | --- |
| waiting | The package is here; no thread yet, or it waits on another row |
| building | A thread has it |
| ready | Finished and handed over for merging |
| landed | Merged to `main` |
| blocked | Needs an answer; the row says which |
| held | Set aside on purpose; the row says why |

## Packages

<!-- markdownlint-disable MD013 -->

| Package | What | Thread | Branch and PR | Files owned | Numbers | Status |
| --- | --- | --- | --- | --- | --- | --- |
| premium-ui | Finish the forest green and brass redesign: Home, player statistics, Practice, Messages cards | A separate thread, outside this queue | `agent/golfhelm-premium-ui`, no PR yet | Every file the branch changes, see "Taken by premium-ui" | none seen | building |

<!-- markdownlint-enable MD013 -->

Add a row per package. "Files owned" lists paths or folders. "Numbers" is the
slot from "Bridge IDs and CH codes", or none.

### Taken by premium-ui

Checked 2026-12-30: the branch is 5 commits ahead of `main` and 5 behind. It
conflicts with `main` in `src/clubhouse/styles/roster.css` since #3231.
It changes 146 files, well beyond the four screens in its row:

- **Screens:** `home`, `stats`, `practice`, `messages/thread`,
  `coachhelm/team`, `coachhelm/chat/Ask.tsx`, `calendar/Calendar.tsx`,
  `roster/Roster.tsx`, `rounds/TeamRounds.tsx`, `tournaments/EventDesk.tsx`,
  `qualifiers/StandingsSpread.tsx` and `board-v2/BoardV2Race.tsx`, and two Team
  Hub tiles.
- **Stylesheets:** 28 files in `src/clubhouse/styles/`, nearly every screen's.
- **Shared:** the shell (`ClubhouseFrame`, `SectionMenu`, `TopBar`), the tokens
  and the checks that count raw values.

So a visual package for any screen should branch from it, or wait until it
lands. Get the current list with
`git diff --name-only origin/main...origin/agent/golfhelm-premium-ui`.

## Shared files

Several packages will want these. Each has one owner at a time: the coordinator
names the package in its row, and the others wait or leave the file alone.

<!-- markdownlint-disable MD013 -->

| Files | Why they collide | Owner now |
| --- | --- | --- |
| `src/clubhouse/styles/tokens.css`, `ui.css`, `controls.css`, `shell.css`, `top-bar.css` | Every screen draws from them | premium-ui |
| `src/clubhouse/ui/**` | Shared buttons, cards, sheets and charts | free, except `ui/charts/ChartValues.tsx` (premium-ui) |
| `src/clubhouse/shell/ClubhouseFrame.tsx`, `TopBar.tsx`, `SectionMenu.tsx` | The frame around every page | premium-ui |
| `config/clubhouse/css-ratchet.json`, `scripts/clubhouse/css-owners.mjs`, `src/clubhouse/styles/__tests__/raw-colour-baseline.json` | One count for all stylesheets | premium-ui |
| `docs/design/DESIGN_GUIDE.md`, `design/refresh/DESIGN_LANGUAGE.md` | The design guide and the token reference | premium-ui (`DESIGN_LANGUAGE.md`) |
| `src/app/clubhouse-preview/[screen]/page.tsx`, `src/clubhouse/preview/**` | One switch and one fixture set for every preview | premium-ui (`page.tsx`, `PreviewPracticeOther.tsx`, `fixtures-stats.ts`) |
| `config/clubhouse/bridge-contracts.json`, `config/clubhouse/controls/**` | Any new control or message code; 24 open pull requests change the first | per slot, see below |
| `docs/clubhouse/catalog/*.md`, `docs/clubhouse/pages/*/CONTRACT.md` | The page's codes and contract | the page's package |
| `src/app/golf/actions/unified-notifications.ts`, `src/app/api/coachhelm/v3/chat/stream/route.ts` | Changed by 11 and 10 open pull requests | free |

<!-- markdownlint-enable MD013 -->

## Open work with no package

Fold a row into a package that touches the same screen; close it here when that
package lands.

<!-- markdownlint-disable MD013 -->

| Row | What | Goes with |
| --- | --- | --- |
| lay-02 | Stats overview, phone and desktop, coach side (STATS-TS-03, STATS-TS-08, STATS-D-07). premium-ui has the player side; check its result first | Stats |
| look-05 | One Surface, one ListRow, one Modal and one empty state; the Stats kit's own versions fold in. Partly overtaken by later work, re-measure first | Shared parts, after premium-ui |
| look-06 | Merge the old switch selectors `[data-ch-crh='on']` and `[data-ch-ms-v2]` into their base rules (about 440 mentions of each remain) | Roster, Classes, Messages |
| look-07 | The toggle families that still draw their own look become the one Segmented. Two of the nine are gone (`.ch-qf-pill`, `.ch-th-toggle`) | Shared parts, after premium-ui |
| gap-12 | The public home page still shows mock screens of the retired app: `src/components/landing/mockups/` | A public-pages package |
| gap-11 | Failed-load and empty-state findings handed to other threads in November. Not rechecked one by one | Recheck, then split |
| fix-motion-doctrine | `e2e/clubhouse-gate/motion-known.ts` still lists 25 moves under Reduce Motion (sheets, dialogs, Messages thread, top bar) | A motion fix group |
| polish-margin-reset | `.ch-root p` and `.ch-root h1..h3 { margin: 0 }` in `styles/base.css` outrank one-class page rules, so many margins never apply | Shared parts, after premium-ui |
| pa-ovl-16, 17, 18, 20 | Overlay leftovers from #2554, which merged without them: Bell and quick chat sheets, the inline date picker, tap targets on Qualifiers, Rounds and Roster, the practice plan title. The Bell now uses the shared sheet drag; recheck the rest | Each screen's package |
| AUD-F-0069 and speed steps | The cut-off text browser pass, and the later loading steps of AUD-F-0014, 0032 and 0033 (#2422, "Still open") | Each screen's package |
| GitHub issues | The issues labelled `clubhouse` are the December audit, one issue per problem, tracked in #2960. Many are design findings the redesign may settle | Each screen's package closes its own |

<!-- markdownlint-enable MD013 -->

## Open pull requests on Clubhouse

About 50 pull requests from 2026-12-13 to 24 are still open, nearly all of them
drafts. Before a package starts, look at the ones on its screen: take the work
over, or say it is overtaken. "Merges cleanly" was tested on 2026-12-30 against
`main`; most of the others conflict because they were stacked on branches that
have since been squashed, so read their own commits, not the whole diff.
Whether #3262, #3266 or other later merges already carry some of them was not
checked.

<!-- markdownlint-disable MD013 -->

| Screen | Pull requests | Notes |
| --- | --- | --- |
| Home | #3201, #3208, #3222, #3227, #3237, #3241, #3280 | #3222 and #3280 merge cleanly into `main` but conflict with premium-ui. #3241 is stacked on #3237, which is stacked on #3227 |
| Look, all screens | #3049, #3097, #3110, #3277 | Earlier looks. #3277 is the spec of the look picked 2026-12-23. Likely overtaken by premium-ui; confirm before closing |
| Team Hub | #3158, #3165, #3214, #3276, #3278, #3279 | #3276 and #3278 fix the same fault; #3278 merges cleanly |
| Practice | #3154, #3155, #3162, #3163, #3265 | #3285 already took make-ups out on `main`; check #3265 against it. #3162 and #3163 are database steps |
| Messages, Roster, Recruiting | #3199, #3234, #3240, #3252 | #3240 says it is superseded by #3234. #3199 and #3252 need database steps |
| Rounds | #3151, #3225, #3232 | #3151 is a database step |
| Stats | #3147, #3229 | |
| CoachHelm | #3152, #3176, #3204, #3205, #3212, #3217, #3253, #3258 | #3253 merges cleanly. #3253 and #3258 are database steps |
| Settings and sign in | #3180, #3218, #3235, #3251, #3263, #3268, #3283, #3284, #3286 | |
| Every page | #3177, #3190 | |
| iPhone app | #3030, #3143, #3294 | #3030 is held for the owner's 2.0 call |

<!-- markdownlint-enable MD013 -->

## Held, and the owner's

<!-- markdownlint-disable MD013 -->

| Row | What | Waits on |
| --- | --- | --- |
| chs-62, doc-34 | Which rounds count in the stats cache (OD-01): `20260924120000`, `20260924140000`, `20260925120000`, `20260928120000`, `20260928150000`, in that order, in one session | `supabase/migrations/HELD.md`, Step 7 |
| Database steps | Every migration still held, with its reason | `supabase/migrations/HELD.md` |
| look-08 | Whether Roster and Home flag a quiet player when the whole team is not posting | The owner |
| aplus-a10 | Desktop crossfade on drill-ins (OQ-14) | The owner |
| doc-35 | Review of the Settings desktop screen | The owner |
| doc-37 | A pass on a real iPhone, coach and player | The owner's phone |
| doc-49 | Tick the motion gates in PROGRESS.md with device evidence | doc-37 |
| doc-09, doc-44, doc-55 | The native launch color, the saved Sentry search and alert, and the password reset email template. State outside the repository; not rechecked on 2026-12-30 | The owner's accounts and an iPhone build |
| doc-03, doc-36 | Frame cost of the sidebar fold, and a speed re-measure of Stats, Home and CoachHelm | A production build after premium-ui lands |
| chs-59, chs-60, doc-58, doc-59 | Dumbbell chart, tournament ticks on the trend, Lineups and Scouting in the navigation, Home weather and week number | Deferred on purpose: no design or no data source |

<!-- markdownlint-enable MD013 -->

## Bridge IDs and CH codes

Two branches that both "take the next number" pick the same one. So the
coordinator gives each running package that needs numbers one **slot**, used
for the Bridge item and the CH suffix, on every page:

| Slot | Bridge items | CH suffixes |
| --- | --- | --- |
| A | 60-69 | 60-69 |
| B | 70-79 | 70-79 |
| C | 80-89 | 80-89 |
| D | 90-99 | 90-99 |

Some numbers in every slot are already used, so check for a free one in the
catalog and in `config/clubhouse/bridge-contracts.json`. A slot is free again
when its package lands. Open pull requests may hold numbers too.

**P013 (CoachHelm) kind 9 is nearly full.** 23 codes are missing from the
catalog on `main`: CH-13908, 13909, 13917 to 13919, 13942, 13943, 13946, 13955
to 13959, 13969, 13973 to 13979, 13994 and 13995. Some may be retired, and
retired codes are not reused, so the coordinator hands these out one by one.

To use a slot:

1. Write the catalog rows with CH codes from the slot.
2. Run `node scripts/clubhouse/registry.mjs sync`. It mints the next free item.
3. In `config/clubhouse/bridge-contracts.json`, move each new record's `id` and
   `item` into the slot and keep the category.
4. Run `registry.mjs sync` again, then `npm run clubhouse:check`.
