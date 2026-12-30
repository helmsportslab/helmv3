# Helm Clubhouse UI: how to build with it

Clubhouse is the coach and player app for golf teams (rosters, rounds, qualifiers, calendar). Ivory paper cards on a linen page, deep forest green, Instrument Sans. Nothing is white. Every component below is the real app code, on `window.Clubhouse`.

## Setup (without it nothing is styled)
- Wrap the whole design once in `ClubhouseRoot`. Every `--ch-*` token exists only under the `[data-ui="clubhouse"]` element it renders. It also paints the linen page, hosts toasts (`useToast()`), loads the Motion features that Menu, Modal and toasts need to appear (without them they stay invisible), and gives links a router. It pads by 16px; pass `page={false}` to drop the paint and padding.
- Dark mode: `<ClubhouseRoot theme="dark">`. Phone layouts apply at 820px wide or less: build phone screens 390 wide.
- Icons are lucide components exported with an `Icon` suffix (`SearchIcon`, `CalendarDaysIcon`, `EllipsisIcon`). Pass the component, not an element: `<Button leftIcon={SearchIcon}>`, `<IconButton icon={EllipsisIcon} label="More actions" />`.
- No Tailwind. Style your own layout glue with inline styles and the tokens below.

```jsx
const { ClubhouseRoot, Surface, Segmented, Button, LedgerList, LedgerRow } = window.Clubhouse;
function Roster() {
  const [span, setSpan] = React.useState('10');
  return (
    <ClubhouseRoot>
      <div style={{ display: 'grid', gap: 'var(--ch-space-4)', maxWidth: 720 }}>
        <Surface title="Roster" subtitle="Eleven players" actions={<Button variant="primary">Add player</Button>}>
          <Segmented label="Span" size="md" value={span} onChange={setSpan}
            options={[{ value: '5', label: 'Last 5' }, { value: '10', label: 'Last 10' }]} />
        </Surface>
      </div>
    </ClubhouseRoot>
  );
}
```

## Tokens (`var(--ch-*)`, all in `components/bundle.css`)
- Text: `--ch-text-primary`, `--ch-text-secondary`, `--ch-text-tertiary`. Surfaces: `--ch-bg-page`, `--ch-card-bg`, `--ch-bg-subtle`, `--ch-bg-inset`. Green: `--ch-green-800`.
- Spacing `--ch-space-1` … `--ch-space-4`. Radii `--ch-radius-sm` 8, `-md` 12, `-lg` 16 (cards), `-xl` 20 (sheets), `-full`.
- Type is a `font` shorthand from nine roles: `font: var(--ch-type-body)`, also `--ch-type-large-title`, `--ch-type-title`, `--ch-type-headline`, `--ch-type-callout`, `--ch-type-footnote`, `--ch-type-caption`, `--ch-type-figure-hero`, `--ch-type-figure`. Sentence case, tabular figures.
- Elevation: flat, `--ch-elevation-card`, `--ch-elevation-raised` (menus, sheets, toasts). No card inside a card.

## Design rules
- `Surface` is the card (`variant="feature"` is the one green card a screen may have). `Segmented` is the only toggle look. One primary `Button` per view.
- Red is for errors and destructive actions only. Gains are green, losses amber.
- Golf scoring: lower is better. `Line`, `FormLine` and `TrendLine` draw lower scores higher; a missing round is `y: null`, never 0. `DeltaChip` for a score needs `better="lower"`.
- Controlled inputs: `Segmented`, `Select`, `Switch`, `Checkbox`, `Slider`, `SearchField` always take `value`/`checked` and `onChange`.
- `DataTable` ships structure only (rows, sorting, keys), no grid. Give it your own: a `<style>` with a `display: grid` row rule and pass the class names through `classNames={{ table, head, row, sort, sortArrow }}`, as its README example does.
- `PageHero` `figures` render only inside `<HeroToneProvider tone="board">`. Give `Avatar` a stable `id` (its tone comes from it).
- A failed read is `<EmptyState size="page" tone="danger">`, not an empty state. Phone-only: `PhoneBar`, `LargeTitle`, `FormSheet`, `ListSheet`, `ActionSheet`; use `Modal` on desktop.

## Where the truth lives
- `components/index.d.ts` (every props contract) and `components/<Name>/README.md` (usage) before using a component.
- `components/bundle.css` for every token, class and font face (Instrument Sans, JetBrains Mono and Norican load from Google Fonts; the separator face is embedded); `tokens.css` and `tokens.json` for the headline values.
- `guidelines/docs/design/DESIGN_GUIDE.md`: the design guide (must-meets, principles, the owner's decisions). Read it before composing a whole screen.
- `guidelines/design/refresh/DESIGN_LANGUAGE.md`: the values the app uses today. A description, not a limit on a new design.
