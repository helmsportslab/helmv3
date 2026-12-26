<!-- markdownlint-disable MD013 -->
# CoachHelm Ask, option A (iPhone and desktop)

> The pictures this page names left the repo on December 22, 2026.
> On Nick's Mac: `~/helm-archive/design-screenshots/`, at the same path.
> In the repo's history: `git show fd5605c0a:<path>`.

Redesign of the coach's CoachHelm Ask page: home, asking, the answers it builds, the tasks it does, and what happens when things go wrong. Nick picked **A (light, airy)** on Dec 16, 2026, then asked for a desktop version, full motion, every state, the practice plan to calendar flow, and editing the practice time.

All data in the prototypes is sample data (Finley University, Coach Maya Reyes, 12 players).

## What changes

1. **Home** is a greeting, one composer in the middle and three starter questions. A "3 things moved since Monday" pill opens a sheet; each line asks CoachHelm about it. First time, with no data, shows two setup steps instead of an empty page.
2. **Asking** shows real thinking: each step lights up as it runs, with a chip for what it read, and Stop is live. Words fade in at a readable pace and blocks hold their place while they stream.
3. **Answers** lead with one headline sentence in plain words, then one block built for the question: stat, chart, trend, ranking, comparison, KPIs, week, qualifier board, practice plan, choices, a measured vs. hypothesis note, a table fallback, and "not enough yet". Each answer ends with a source line, rating and two follow-ups.
4. **Tasks** are one card shape: what it will be, who hears and how, one button named for what it does, Edit on the details. Confirm holds for 8 seconds with a ring and Undo, then the card says what happened. Undone, failed and out-of-date each have their own card and say plainly that nothing was saved.
5. **Practice plan to calendar** draws the week on the card, the practice as a dashed block, and lands it on Thursday. The **time sheet** follows Apple Calendar: a strip of the afternoon, a wheel, Ends follows Starts to keep the length, a named clash with a one-tap fix.
6. **Desktop** is designed from today's desktop app: chats on the left, the conversation in a centered column, sources in a panel that slides in from the right, two task cards side by side with one Approve both. Search anywhere answers first over a blurred app (Nick's Dec 13 exception to "no glass").
7. **Tournament from a qualifier**: one ask adds the tournament, reads the latest qualifier, ticks who made the cut, invites them, then plans the trip with Team Hub's own Plan a trip fields, asked as five button questions, and ends on Ask's trip card with Announce it. Ties, a class clash, no qualifier yet and failed invites each have their own state.

## Files

| File | What it holds |
| --- | --- |
| `SPEC.md` | Layout, type, color and every part, iPhone and desktop, mapped to today's files |
| `MOTION.md` | Every animation: trigger, timing, easing, the ch token, reduced motion |
| `STATES.md` | Every state with its exact copy |
| `TASKS.md` | Each task flow: confirm, holding, done, Undo, failed, out of date, editing the time |
| `DATA-CONTRACT.md` | What today's Ask backend already does, and the new work |
| `OPEN-DECISIONS.md` | Calls for Nick before build |
| `BUILD.md` | Stacked draft PRs behind one flag, off |
| `prototype/ask.html` | The full design: 28 phone states, 8 desktop screens, motion demos, the block gallery |
| `prototype/calendar-flow.html` | Practice plan to calendar, and changing the time |
| `prototype/tournament.html` | Tournament from a qualifier, invites and the travel plan |
| `renders/` | WebKit renders: phone states at 390 pt, desktop at 1440, all three flows, light and dark |

Live pages (private to Nick): the design is at <https://claude.ai/artifact/QfxHMVjz2RbGvvP6DGcrRR> the calendar flow with time edits at <https://claude.ai/artifact/KiVefsBZxapA5eDgVx2ocD>, and the tournament flow at <https://claude.ai/artifact/ED2HtDro7YpKQPf3pdX9Uo>.

Prototype hooks: `ask.html#solo=<state>` shows one phone state (add `&dark`); `calendar-flow.html#playE` plays the time edit.

Not checked on a real iPhone, in Safari or on a Mac. Rendered in Ubuntu WebKit only. Desktop glass blur needs a real Safari check most.
