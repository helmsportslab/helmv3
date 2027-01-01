/**
 * A page stylesheet owns the classes it anchors: the first page class of a selector, after any shared
 * scope such as `.ch-root`. Two page stylesheets anchoring the same class style each other's pages, and
 * only one of them loads with its page, so the bug shows only after a visit: `.ch-rs` was Roster's and
 * Setup's and hid Setup on the phone; `.ch-ft` was Stats' and Calendar's and made the Stats table
 * unselectable. Styling another page's class inside your own (`.ch-rsu-tee > .ch-rd-tee`) is fine, and
 * the shared stylesheets' classes are everyone's.
 */
// section-menu.css (the phone section menu) and top-bar.css (the top bar, which seats other pages' switches and keycaps) are
// shell chrome, loaded with the frame on every page as shell.css is. brass.css holds the parts every tab shares (ui/Brass.tsx).
export const SHARED_STYLESHEETS = new Set(['base.css', 'bell-focus.css', 'brass.css', 'controls.css', 'section-menu.css', 'shell.css', 'tokens.css', 'top-bar.css', 'ui.css']);

function selectors(css) {
  const out = [];
  // An at-rule's prelude (`@media (…)`, `@container chrsu (…)`) names no class, so it passes through harmlessly.
  for (const [, prelude] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)) {
    for (const s of prelude.split(',')) if (s.trim()) out.push(s.trim());
  }
  return out;
}

const classesIn = (compound) => [...compound.matchAll(/\.(ch-[A-Za-z0-9_-]+)/g)].map((m) => m[1]);

/** Every `ch-` class a stylesheet names. */
export function classesOf(css) {
  return new Set(selectors(css).flatMap(classesIn));
}

/** The classes a stylesheet anchors: per selector, the first class that isn't shared. */
export function anchorsOf(css, shared = new Set()) {
  const out = new Set();
  for (const sel of selectors(css)) {
    // A class inside :not(), :has() and the like qualifies its compound; it doesn't anchor it.
    const own = classesIn(sel.replace(/:[a-z-]+\([^()]*\)/g, '')).find((k) => !shared.has(k));
    if (own) out.add(own);
  }
  return out;
}

/**
 * Stylesheets that are one page's, split by work package: Messages keeps `messages.css` (legacy and shared) and one file
 * per package (`messages-thread.css`, ...), all loaded together, so they own their classes as one family
 * (docs/clubhouse/messages-v2/SEAMS.md).
 */
// answer-look.css is the low-sun look over the Ask sheets (RD-011). It joins their family until the Ask restyle
// (RD-010) merges and it is folded into them.
const ownerFamily = (name) => {
  if (/^messages(?:-[a-z]+)?\.css$/.test(name)) return 'messages.css';
  if (/^(?:answer-look|coachhelm-ask(?:-[a-z]+)?)\.css$/.test(name)) return 'coachhelm-ask.css';
  // Stats' redesigned player ledger and the player page's own cards load beside stats.css on the Stats route: one page, three files.
  if (/^stats(?:-redesign|-player)?\.css$/.test(name)) return 'stats.css';
  // The Rounds pages share one masthead frame, and rounds.css seats it on each page: both files load with every Rounds route.
  if (/^rounds(?:-frame)?\.css$/.test(name)) return 'rounds.css';
  // Practice's three files load together with every Practice route (routes/practice.tsx): its pages, Insights, and the widgets on both.
  if (/^practice(?:-insights|-widgets)?\.css$/.test(name)) return 'practice.css';
  // The widgets on Calendar and on Qualifiers load beside their page's own sheets on the same routes.
  if (/^calendar(?:-widgets)?\.css$/.test(name)) return 'calendar.css';
  if (/^qualifiers\.css$|^qualifier-(?:board-v2|widgets)\.css$/.test(name)) return 'qualifiers.css';
  return name;
};

/** `sheets` maps a stylesheet's file name to its text. */
export function checkClassOwners(sheets, dir = 'src/clubhouse/styles') {
  const shared = new Set();
  for (const [name, css] of Object.entries(sheets)) if (SHARED_STYLESHEETS.has(name)) for (const k of classesOf(css)) shared.add(k);
  const owners = new Map();
  for (const [name, css] of Object.entries(sheets)) {
    if (SHARED_STYLESHEETS.has(name)) continue;
    for (const k of anchorsOf(css, shared)) {
      const family = ownerFamily(name);
      const seen = owners.get(k) ?? [];
      if (!seen.some((n) => ownerFamily(n) === family)) owners.set(k, [...seen, name]);
    }
  }
  return [...owners]
    .filter(([, names]) => names.length > 1)
    .map(([k, names]) => `${names.map((n) => `${dir}/${n}`).join(' and ')} both anchor .${k}: a page stylesheet's classes are its own, so rename one page's prefix`);
}
