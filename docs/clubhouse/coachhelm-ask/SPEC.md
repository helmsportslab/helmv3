<!-- markdownlint-disable MD013 -->
# Spec

Option A: light and airy, warm paper, one green, plain words. No gloss or glass on phone. Desktop gets glass only on search-anywhere (Nick's Dec 13 exception).

Today's code: `src/clubhouse/screens/coachhelm/chat/` (Ask.tsx, Home.tsx, Thread.tsx, Composer.tsx, parts/, cards/, visual/, studio/). Each part below names the file it changes.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| bg | #fbf9f4 | #101411 | Page |
| sf | #ffffff | #1a1f1b | Blocks, cards, composer |
| sf2 | #f4f1e8 | #20261f | Second buttons, chips |
| sf3 | #ece7da | #283028 | Pressed, tracks |
| line / line2 | #e7e2d5 / #d9d2c1 | #2c332d / #3a433b | Hairlines, grab handle |
| ink | #1c1b18 | #f1ecdf | Body |
| ink2 | #4d4a43 | #c9c3b5 | Supporting text |
| ink3 | #6a665d | #a8a296 | Captions, meta only (13 pt and up) |
| gr / grf / grt | #155a39 / #1f6b45 / #e9f2ec | #84c9a0 / #2a7a50 / #16291e | Gains, primary buttons, done |
| br / brf / brt | #7a5a1c / #c9a45c / #f6eedb | #e2c27e / #c9a45c / #2a2418 | CoachHelm mark, plan, announcements |
| loss / losst | #9a4a12 / #fbeee3 | #f0a572 / #2c1e15 | Losses, clashes, failures |
| sky / skyt | #2d5b7a / #e8f0f5 | #9cc3dc / #172530 | Calendar, travel |
| bub | #efebe0 | #262c26 | The coach's message |

Contrast (WCAG): ink on bg 16.4:1, ink2 8.4:1, ink3 5.4:1, green on white 8.2:1, white on the green button 6.5:1, loss 6.2:1. Dark: ink 15.8, ink2 9.5, ink3 6.6, green 8.6, white on button 5.3, loss 8.2. Body text clears the 7:1 phone stretch; ink3 is kept to captions. White on the dark green button is 5.3:1 at 16/650, large-text safe; see OPEN-DECISIONS.

Shadow: `0 1px 2px rgb(40 34 20/.05), 0 8px 24px -12px rgb(40 34 20/.18)` plus a 1 px line ring. Dark uses a black ring instead.

## Type

Instrument Sans in the prototype stands in for the app face. Tabular numbers everywhere a number lines up.

| Role | Size / line / weight | Tracking |
| --- | --- | --- |
| Greeting | 30 / 1.12 / 650 | −0.025em |
| Headline sentence | 21 / 1.3 / 600 | −0.015em |
| Coach's message | 17 / 1.4 / 400 | 0 |
| Body under the headline | 17 / 1.45 / 400 | 0 |
| Block title | 15 / 1.3 / 650 | 0 |
| Big figure | 44 / 1 / 650 | −0.03em |
| Facts label / value | 13.5 / 400 ink3, 15.5 / 550 ink | 0 |
| Follow-up chip | 15 / 1.3 / 550 | 0 |
| Work line | 14 / 550 ink3 | 0 |
| Button | 16 / 650 | 0 |

No text under 11 pt. Inputs are 16 px so iOS doesn't zoom.

## iPhone (390 x 844)

**Top bar** (`Ask.tsx`): chats button left, title centered (the chat's name, or CoachHelm on home), new chat right. 44 pt targets.

**Home** (`HomeA.tsx`, `home-a.ts`, `DigestCard.tsx`; it leads with what changed since 2026-12-21):

- "Reading Finley University · this season" scope pill at the top.
- With something to lead with: a 28 pt mark and "Good afternoon, Maya." on one line. With nothing: the 46 pt mark and "Good afternoon, Maya. What should we look at?" in the middle of the page, and one line that says why (nothing stands out, or a read did not load).
- The newest event's digest: three lines, then "N more".
- "3 things worth a look", open on the page with the time of the read: each line leads with its figure in its tone and asks its own question. Not "since Monday": the lines cover different spans.
- "Ask": up to four questions as whole rows, first up to two about this team's own players and events, then the newest chat under a week old.
- A player's home (since 2026-12-21): the greeting, "I read your rounds and shots. Only you and your coaches see this.", "Your focus" (each line asks about itself), the week's Ask word, and the loader's one question. No finding, digest, roster or chat. Out of the week's Ask, its card follows the greeting, the focus lines do not ask, and there are no questions.
- First time: setup card with a progress meter and three rows (roster done, first round, schedule), then three starters that work with no data.

**Composer** (`Composer.tsx`): pinned 22 pt from the bottom, 12 pt sides, white with a line ring. One row is a capsule; a second line or the label row makes it a box with radius 20 and its keys at the foot (22 Dec 2026). Placeholder "Ask about your team" on home, "Ask a follow-up" in a chat ("Ask another question" in a player's). Send is a 36 pt green circle; while working it becomes Stop (square). A 124 pt fade sits behind it so content scrolls under cleanly. Typing shows suggestion chips that finish the question, with the typed part in ink and the rest in ink3.

**Conversation** (`Thread.tsx`):

- Coach's message: right aligned, max 82%, bub fill, radius 22 22 6 22.
- Work line (`Work.tsx`): green check, "Read 40 rounds", time, chevron. Tap opens the steps.
- Headline sentence. A bold number or phrase is green when its words say gain, the loss color when they say loss, and ink when they say neither.
- One or two sentences of body.
- The block (below).
- Actions row (`Rating.tsx`, `Sources.tsx`): one source line, copy, thumbs.
- Two follow-ups (`FollowUps.tsx`): stacked chips with a green arrow.

**Thinking** (`Steps.tsx`, `ReadChip.tsx`): a title for what it's doing, then up to four steps. Done steps get a green check and a meta ("Oct 2 to Dec 12"); the current step has a soft pulse and a light sweep; future steps are ink3. Read chips under it name what it read ("Team stats 40 rounds", "Putt distances 612").

**Blocks** (`visual/`, `studio/`, `parts/AnswerCard.tsx`): white card, radius 22, 18 pt padding, line ring and shadow. Title row with a small tag ("Verified", "lower is better"). Kinds and what each shows are in the gallery of `prototype/ask.html`:

- figure + putt profile, strokes gained (diverging bars from zero), trend (line with par line), ranking (5 rows, leader in green), comparison (two columns), KPIs (three tiles with change), week (7 days, colored event chips), qualifier board (with cut line), practice plan (timeline + rows), choices (one question at a time), measured vs. hypothesis note, table fallback, not enough yet.

**Task cards** (`parts/TaskCard.tsx`, `ConfirmCard.tsx`, `cards/kit.tsx`): same shell as a block. Head: icon tile (date tile for events), title 17/650, a line saying what kind of change. Facts list: label column 84 pt, value, Edit on editable rows. Buttons: primary full green 48 pt with a verb ("Add to calendar", "Publish to 11", "Add to Thursday"), then "Not now". Holding: an 8 second ring, a line, Undo. Done: check, one line of what happened, Open, and where to change it later.

**Banners**: offline drops from the top under the bar, sf with a line ring and wifi icon. Errors are a card in the conversation, never a toast.

**Chats** (`History.tsx`): search field, groups by day, each row title, time and the last answer's first line. Swipe for Rename and Delete. Search highlights matches.

## Desktop (1440 x 900, from today's desktop app)

Not the phone layout. Built on today's desktop shell (sidebar, team switcher atop it, centered search).

- **Chats column** 280 pt on the left inside the Ask pane, with search and day groups. It hides on first time.
- **Conversation** in a 740 pt centered column. Home centers the composer in the page, with what changed as three cards in a row and the questions as chips under it. The chats rail holds the chats, a quiet New chat and one Chat settings key.
- **What I read** (`EvidencePanel.tsx`): a 340 pt panel slides in from the right; the column moves left to make room (margin 32 → 372).
- **Two tasks at once** (`cards/ApproveAll.tsx`): cards side by side, one "Approve both" with one shared Undo.
- **Search anywhere**: the centered search answers first in a glass panel over the blurred app; Enter opens it in Ask. Glass is desktop only.
- **Wider blocks**: ranking and trend sit side by side (`.split`); the plan block runs full column width.

## Practice plan to calendar, and the time sheet

See TASKS.md for the flow and STATES.md for copy. Parts:

- **Week strip on the card**: Mon to Sun, Thursday marked; other events as chips (7 AM meeting, Film 5:30 PM); the practice as a dashed block until saved, solid green after.
- **Time sheet**: iOS sheet over a dimmed chat. Grab handle; Cancel / "Practice time" / Done. A strip of Thursday 12 to 8 PM with hour labels, Film, and the practice block; overlap is hatched loss color. Rows: Date, Starts (pill, wheel open), Ends, Length with a caption ("Kept when you move the start" / "You changed the end"). Wheel items 36 pt with a selection band.
- **Clash panel** under the rows: loss tint, title, one sentence, two buttons ("End at 5:30", "Keep 3 to 6"). Fixed panel: green, one line.
- **Plan warning** on the plan row of the card in loss color: "Plan runs 3 hours, 30 min past the end".
- **Was** line under the new time: "Was 2 to 5 PM".
