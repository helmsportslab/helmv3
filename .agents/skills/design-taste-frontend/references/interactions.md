# Interactions

Search `src/clubhouse/ui` first, then the `clubhouse-component-discovery` skill. This table says when a pattern earns
its place, not how to build it.

| Pattern | Where it earns its place | Needs | Never use for |
|---|---|---|---|
| Tabs or segments | Two or more views of the same subject | Labels that predict what opens | Moving on by itself after a manual choice |
| Accordion | Details most people skip | Short headings, independent answers | Hiding the primary answer or action |
| Compare | Two things on the same scale | A shared axis and units | Unrelated items |
| Copy button | Beside a reusable value | The exact selectable text | Saying "copied" when it failed |
| Lightbox | A photo with detail worth inspecting | A full image and description | Enlarging a small file |
| Video | A real demonstration | A poster and controls | Autoplay with sound |
| Step rail | A task with a real order | A distinct state for each step | Pinning the page on a phone |
| Menu sheet | Phone navigation or a short set of actions | Working destinations | A second menu over an open one |
| Form states | Every real form | Validation, a save and its outcome | Showing success before saving |

- A count someone picks (players, holes, days) is a select, stepper or number field with a label, not a slider.
- Keep controls beside the results they change, and show the result at once.
- For a visual choice, preview the actual difference on each labelled option.
- Coming back restores the choices, the focus and the scroll position.
- Anything that moves by itself for more than five seconds has a pause control and stops off screen.
