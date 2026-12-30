# Post round and round summary

Nick's pick (Dec 16, 2026): **Posting A, "The button does the work"** and
**Summary A, "What it changed"**.

Today, Post round shows a dark "Posting round" box, then a "Round posted" box
that waits 2.5 s, then Round review slides in. That is about five seconds and
two boxes before the player sees anything about their round. The new flow takes
about a second on a normal connection:

1. The player taps **Post round** on the Round complete sheet. The button itself
   shows the save. The card stays in view.
2. When the round and the qualifier entry are saved, three true lines tick in
   under the scorecard.
3. The sheet grows to full screen and becomes Round review. The score counts
   from 72 to 68.
4. The top of the review answers "did it count, and where do I stand?":
   qualifier place before and after, season average change, and the coach line.
   Stats and the round read fill in when they land, each with its own loading
   and failure state.

Posting finishes on the save alone (round + shots + qualifier entry). Stats and
the recap run after the post and never make the round look unposted.

## Files

| File | What it holds |
| --- | --- |
| [SPEC.md](SPEC.md) | Layout, parts and behavior of both screens |
| [MOTION.md](MOTION.md) | Every timing, curve and stagger, plus reduced motion |
| [STATES.md](STATES.md) | Exact copy for every state, including slow, failed, offline, late stats and the round read |
| [DATA-CONTRACT.md](DATA-CONTRACT.md) | Wiring to today's shot tracking post code and backend; what exists and what is new |
| [OPEN-DECISIONS.md](OPEN-DECISIONS.md) | Calls for Nick, each with my recommendation |
| [BUILD.md](BUILD.md) | Stacked draft PRs; no flag, the new flow replaces the old |
| [prototype/index.html](prototype/index.html) | Self-contained prototype of the two picked options, every state, light and dark |
| Renders | WebKit renders of every state at 390 pt are in the PR description (PNGs are not committed in this repo) |

Design page with all six options:
<https://claude.ai/artifact/EKSj8HwVLKkbPfFzJTn8R5>

Built against `njrini99-code/helmv3` at `e0684910`.
