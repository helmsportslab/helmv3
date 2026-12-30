# Clubhouse design guide

Read this before you design or restyle any Clubhouse screen. It is the one
design guide for Clubhouse, GolfHelm's coach and player app. It says what every
screen has to get right, what usually makes a screen good and why, and what Nick
has decided. Everything else is yours to design.

It is written from the research in [UI_CONSTITUTION.md](UI_CONSTITUTION.md).
Roman numerals below are its articles; open one when you want the evidence, the
numbers or the source.

Nick asked for this on 30 Dec 2026: the old instructions "handcuff creativeness
and change. And they're confusing and restrictive." The research "should be the
guidance as far as rules, not restricting the design agents."

## What you are free to change

Color, type, shape, spacing, layout, depth, motion and components. Today's look
is where the app is, not a fence around where it can go. If a different answer
is better for the person using the screen, propose it and show it working on
real data.

For the current Clubhouse redesigns, the header green, page gradient and card
colors stay the same on every screen. Components, layout and motion are what
change (Nick, 30 Dec 2026).

You do not need permission to leave a principle behind. Do it on purpose and say
why in a line. There is no banned list here, because bans go stale and only move
everyone to the next default (XIII, XVI).

## Who decides

When two things disagree, the higher one wins:

1. **The must-meets** below. No look is worth a screen someone can't read or
   use.
2. **Nick's newest decision**, including a design he has approved. It replaces
   older decisions, and it replaces anything lower on this list.
3. **This guide**, with the Constitution as its evidence.
4. **Today's tokens, components and tests.** They describe the app as it is, so
   screens match each other between redesigns. An approved design changes them.

Older design documents (the design language, the design rules, the handoff
boards, past redesign packs) are history. They explain why something looks the
way it does. They do not limit a new design.

## Must-meets

These block a change. They hold in light and dark, in every state, on phone and
desktop.

| What | The bar | Article |
| --- | --- | --- |
| Text contrast | 4.5:1, or 3:1 for large text (24px, or 18.66px bold). Measure the painted pixels at the worst point behind the text, glass and pictures included. | I |
| Contrast of everything else that matters | 3:1 for controls, icons, chart marks and focus rings. | I |
| Meaning | Never by color alone. Pair it with a sign, a word, a shape or a position. | I |
| Touch | 44 by 44 points for anything you tap, and a tap alternative to every drag. | II |
| Text size | Works at 200% and at the largest iPhone text size. Nothing under 11 points. Inputs are 16px or more, so iPhone doesn't zoom. | II |
| Small widths | Usable at 320px with no sideways scrolling of the page, and clear of the notch and home bar. | II |
| Keyboard and VoiceOver | Everything is reachable, focus is visible and not covered, and every control has a name, a role and a state. Status changes are announced. | II |
| Reduce Motion | Movement becomes a fade or stops. Anything that moves for more than five seconds can be paused. | II, IX |
| Animations off | Everything shows at once in its final state. Nothing is lost, hidden or waiting on a movement. | II, IX |
| Reduce Transparency | Text and controls read clearly, with nothing behind them showing through. | I, II |
| Increase Contrast | Text, controls, edges and focus are easier to tell apart than usual, and nothing is missing. | I, II |
| Speed | Main content in 2.5s, response to a tap in 200ms, layout shift under 0.1, each at the 75th percentile. A touch shows something within 0.1s. | II, X |
| Honest data | Real values only. Pending, empty, unavailable and failed look different from each other. A figure says what it covers and what it is compared with. | X, XXV |

## What usually makes a screen good

Principles, with the reason. Numbers are starting points.

**Hierarchy (III).** Someone should know what the screen is about in five
seconds. Pick one thing to land on first, then use size, weight or color to step
down from it. One or two of those is enough; using all three at once is what
makes a screen shout. Five to seven text styles usually cover a screen.

**Spacing (V).** Space is the first tool for grouping. Things that belong
together sit about half as far apart as things that don't. Use one spacing
scale, so gaps look chosen and edges line up. If a group needs a box to read as
a group, try more space first.

**Separation and depth (IV).** Try space, then a change of fill, then a
hairline, then a shadow, and stop at the first that works. Light comes from one
direction. Glass suits things that float over moving content.

**Color (IV).** Let one accent carry action. Tint the neutrals, so grays belong
to the palette. Keep the colors that mean good and bad apart from the colors
that only name a category. Design dark mode; don't invert light mode.

**Shape (V, VI).** A few corner sizes, each with a job. Nested corners share a
center, so the inner one is the outer one minus the gap. Icons come from one
family.

**Type (III, XVIII).** Line height falls as size rises. Figures that are
compared or that change are tabular, so they don't jump. Lines of reading text
run 50 to 75 characters. Sentence case reads fastest.

**Motion (IX).** Motion should answer a question: where did this come from, did
my tap work, what changed? Touch feedback is quickest, large surfaces take
longest, exits are shorter than entrances. Springs you can interrupt feel
native. Moving only position, scale and opacity keeps it smooth. A little bounce
is a choice you can make.

**Figures and charts (VI, XXV).** One to three lead figures a screen. Say what
each is compared with. Label marks directly where they fit, and start bars from
a meaningful zero. Save celebration for something that was earned.

**Words (XVIII).** Buttons say what they do. Errors say what happened and how to
fix it, and keep what was typed.

**Phone and desktop (VII, VIII).** Phone behaves like an iPhone app. Desktop
uses its width for things a phone can't show at once, and works from the
keyboard. Neither is the other one resized.

**One memorable thing.** Keep the rest of the screen calm enough that one idea
stands out: a figure, a chart, a transition, a picture of the course.

## Nick's decisions

His words, newest first. The newest one wins, and a design he approves can
replace any of them. Verdicts on past designs are in
[taste-memory.md](taste-memory.md).

| When | What he said |
| --- | --- |
| 30 Dec 2026 | "we just need to stick with one style you're only redesigning the components and architecture and motion" |
| 30 Dec 2026 | "You can have text without a card but there needs to be contrast if there is" |
| 30 Dec 2026 | "don't change features unless it's a slight upgrade in functionality or architecture of it." |
| 30 Dec 2026 | "Redesigns must cover motion, empty states, loading states, error states, all screens on tab." |
| 30 Dec 2026 | "look exactly like an approved redesign. Make sure everything is in sync as far as design systems go. It must be premium Apple level. Everything flush and airy" |
| 30 Dec 2026 | "Premium components only. They must do internet research." |
| 23 Dec 2026 | On Liquid Glass: "I just wanted it for floating stuff" |
| 22 Dec 2026 | "For pop up screens I want just the screen and then blur behind it" |
| 21 Dec 2026 | "too much ivory", then more color contrast, warm neutral colors and green highlights |
| 17 Dec 2026 | "make it so it's not grainy" |
| 16 Dec 2026 | "The tactile press feedback I like a lot, like the button being indented with touch and bouncing back up" |
| Dec 2026 | "My standard is Apple" |
| 9 Dec 2026 | Readable first. Readability comes before decoration. |
| 15 Nov 2026 | "There's too much white." |
| 15 Nov 2026 | "The Practice-style toggle everywhere" |
| 31 Oct 2026 | "Not fewer. Just better organized." |

Decisions recorded as decisions, not quotes:

- No feature flag on a redesign. It replaces the old page (17 Dec 2026).
- Build only from what is really in the app. A redesign offers four options, and
  desktop starts from the real desktop page (Dec 2026).
- On the phone, sections open from the section menu. No bottom tab bar (13 Dec
  2026).
- Compare with Tour, never with a college division (16 Nov 2026).
- Red is for errors only. A score under par is a gain (15 Nov 2026).
- The phone keeps its green top bar (31 Oct 2026).
- No card with a thick colored left border (24 Oct 2026).
- Seasons turn over on 1 August (24 Oct 2026).

## What a color means today

This is about reading the data the same way on every screen, so change it
everywhere or nowhere: gains are green, losses are amber, a change too small to
call is plain ink, red is an error or a destructive action, and a category color
names a part of the game and never says good or bad. The shades are open. The
meanings are shared.

## What the app uses today

- Values: `src/clubhouse/styles/tokens.css`, listed as tables in
  [DESIGN_LANGUAGE.md](../../design/refresh/DESIGN_LANGUAGE.md) (generated, with
  measured contrast).
- Components: `src/clubhouse/AGENTS.md` names the shared ones and who owns them.
- Behavior, motion and haptics as built:
  [BUILD_NOTES.md](../clubhouse/BUILD_NOTES.md).

Read these so that work which is not a redesign matches the screens around it.
For a redesign, read them to know what you are changing.

## How an approved design changes the app

1. Change the value in `tokens.css`, not in the page, so every screen moves
   together. Add a token when the design needs one that doesn't exist.
2. Change the shared component when the design changes a control that appears on
   more than one screen.
3. Run `node scripts/clubhouse/design-language.mjs` to refresh the tables.
4. Some tests record today's look: a color, a size, a duration. Update the
   recorded value in the same change and name the approved design in the pull
   request. That is not weakening a test. Tests for contrast, access, data,
   security and behavior stay as they are, and the design meets them.
5. If a page needs to move first, say which screens don't match yet, so someone
   finishes the job.

## What a redesign covers

Every screen and tab in the area, on phone and desktop, in light and dark, each
with:

- the normal state on real data, and the worst real case (longest name, most
  rows, a single round, a negative figure);
- loading, empty, error and offline;
- pressed, focused, selected and disabled;
- motion: what moves, when, how long and what happens under Reduce Motion;
- the reason for the main choices, in a few lines.

A loading state matches the shape of what arrives. An empty state says what will
be here and offers one next step.

## How to judge it

Render it and look at it, on a phone-sized screen first (XVI). Then, in this
order (XIV):

1. Look for five seconds. What do you remember?
2. Blur it. Does the most important thing still win?
3. Remove the color. Does the hierarchy survive?
4. Put it beside the screens it lives with. Same app?
5. Take one thing away. Is it better?
6. Tap everything.
7. Ask of each choice: was this decided, or did it just happen?

Three rounds of polish is usually enough. If it still isn't good, change the
idea.

Checks block on the must-meets. Taste is written up as a critique for Nick to
weigh, never as a failed check.
