# Shared pieces — 2026-12-22 — a box you type in is green

Nick, on the New qualifier form: "For sheets like that one above where you have
to type stuff, it can't be the same color as the gradient, and it needs more
green all around. Like the text box."

A field was the sheet's own cream inside a thin grey line. Now every box a
person types or picks in has a pale green fill and a green edge all the way
round, by day and by night.

| Token | What it is |
| --- | --- |
| `--ch-input-bg` | the fill |
| `--ch-input-edge`, `--ch-input-ring` | the edge, 1.5 px, 3:1 on every surface |
| `--ch-input-ring-hover` | the edge under a pointer |
| `--ch-input-ring-focus` | 2 px and a halo while typing |
| `--ch-input-ring-warning` | an event with no title yet |

- `styles/controls.css`: text field, text area, select, search, date and time.
- `styles/quick-chat.css`: the CoachHelm composer on every page.
- `styles/ui.css`: the grouped form's field.
- A wrong answer keeps its red ring, and the course picker now shares it.
- `--ch-field-ring` and `--ch-shadow-qc-focus` are gone; the tokens above replace
  them.
- Checkboxes, switches, chips and chart tracks keep `--ch-border-control`.
- Left as they were: the command palette, which is one big field already, and a
  read-only link, since nobody types in it.

`styles/__tests__/input-box.test.ts` holds the contrast in both themes and lists
each page rule that draws its own box, so a new look has to go through the
tokens.
