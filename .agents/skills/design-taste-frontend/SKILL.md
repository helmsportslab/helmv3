---
name: design-taste-frontend
description: Taste checks for Helm's working screens, trimmed from Taste Skill 2.6. Use before designing or redesigning a Clubhouse screen, or when UI looks generic, for hierarchy, cards, charts, type, icons, interaction, motion and wording. Not for landing pages.
---

# Taste, for a working app

**Read this first.** Clubhouse is a working app that coaches and players use every day. Use the dashboard and
interaction advice here and skip landing-page thinking: no hero, no page story, no big scroll moment, no section count.

When this skill disagrees with Helm, Helm wins, in this order:

1. The redesign direction: forest green and brass, a premium collegiate clubhouse, on `agent/golfhelm-premium-ui`
   until it lands. It beats any style advice here, including on colour, cream grounds, serifs and labels.
2. `src/clubhouse/styles/tokens.css`, the shared parts in `src/clubhouse/ui` and `design/refresh/DESIGN_LANGUAGE.md`.
   Every number in the references is a check on proportion, never a value to type into code: use the `--ch-*` token.
3. `docs/clubhouse/DESIGN_RULES.md` for owner decisions, motion and haptics.

Build only what the app really has. This skill gives judgement; `ux-check` is still the workflow and the proof.

## Direction

- Respect the brief, identity, stack, accessibility and behavior. Scope the edit. Critique the biggest issue first.
- Start inside the task. The screen answers one question; make that answer the largest and clearest thing on it.
- Study three peers on phone and desktop. Borrow a relationship, never a look, then close them.
- Desktop is composed for desktop and phone is recomposed for phone. Neither is the other one stretched.

## Build

- **Dashboard.** Pair answers with evidence, and edits with their effects. Group labels, values and units at reading
  size. Explain a block that needs it. Reconcile totals after filtering.
- **Interaction.** Keep controls beside the results they change. Restore choices, focus and position on return.
  Animate the affected object. Check halfway and in reverse. Keep native scroll, keys and touch. Reduced motion goes
  straight to the result.
- **Restraint.** Use space before lines and boxes. Skip decorative rules, routine arrows, rows of identical cards,
  spare badges and glow.
- **Truth.** Label samples. Never invent figures, claims, features or a success message.

## Open only the reference you need

| Working on | Read |
| --- | --- |
| Spacing, type scale, colour share, forms, access | [system](references/system.md) |
| Whether something should be a card, and what goes in it | [cards](references/cards.md) |
| Choosing and wiring a control | [interactions](references/interactions.md) |
| Hover, press, state changes, sheets | [motion](references/motion.md) |
| Finishing a data view or chart; looking at your own work | [craft](references/craft.md) |
| Numerals, headings, measure | [type-elements](references/type-elements.md) |
| Icons and logos | [icons](references/icons.md) |
| Labels, errors, empty states | [writing](references/writing.md) |
| Images, fonts, layout shift, smoothness | [perf](references/perf.md) |

## Finish

Look at real screenshots at phone and desktop width, light and dark. Shrink the shot to a quarter: if the main answer
does not stand out, regroup. Then check type, crops and wording at full size. Compare the weakest view with a peer and
fix it. Test the main action by keyboard and check that focus comes back. Report results and gaps.

## Source

Adapted from [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) 2.6, commit
`033b4aa63209158a6a8dd90c8a20bc2e782efbca`, MIT (`LICENSE`). Helm's changes: website and landing-page rules, the hooks
block, and every step that runs its scripts, kit or assets are removed, and the references are cut to what fits a
working app. Do not reinstall it with `npx skills add`: that brings all of it back.
