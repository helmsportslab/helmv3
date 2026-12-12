import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// Deliberately bounded: doctrine, naming and motion tokens remain in check.mjs.
// Do not add a broad recommended preset and then suppress existing findings.
export default {
  rules: {
    'declaration-block-no-duplicate-properties': [true, { ignore: ['consecutive-duplicates-with-different-syntaxes'] }],
    'declaration-block-no-duplicate-custom-properties': true,
    'property-no-unknown': [true, { checkPrefixed: false }],
    'block-no-empty': true,
    'color-no-invalid-hex': true,
    'function-calc-no-unspaced-operator': true,
    'keyframe-declaration-no-important': true,
  },
};

/**
 * The system's own values (MOTION-AND-VISUAL 4.5, 4.6 and build step 7, Nick 15 Nov 2026). Main holds many of each, so
 * these are not Stylelint rules that would fail every file: scripts/clubhouse/css-quality.mjs counts them per file into
 * config/clubhouse/css-ratchet.json (`npm run clubhouse:css`), and a file may not hold more than its record.
 *
 * - raw-radius: a border-radius that is not a --ch-radius-* step (0, 50% and the global keywords are shapes, not radii).
 * - raw-shadow: a box-shadow with a layer that is not a design token, one defined in tokens.css or auth-tokens.css (none
 *   and the no-op 0 0 0 0 transparent are fine; a variable the page defines counts by what it holds, #2920).
 * - raw-motion: a raw duration (ms or s) or a cubic-bezier() outside tokens.css and motion.css.
 * - keyframes: an @keyframes outside motion.css.
 * - raw-type (dsx-07): a `font` or `font-size` that reads no --ch-type-* token (a literal weight or size). New text
 *   reads one of the nine roles (legacy-type-roles.test.ts counts the numeric steps separately).
 * - raw-space (dsx-07): a padding, margin, gap or inset whose value holds a length that is not a --ch-* token
 *   (0 and auto are not lengths). New spacing reads --ch-space-* or a named gap.
 *
 * Radius and shadow only fall: a lower count is recorded with `npm run clubhouse:css -- --ratchet`, so a fix can't make
 * room for a new one. Motion and keyframes are ceilings only while the motion thread moves them into motion.css (it lowers
 * them when it lands); then they join the strict list.
 */
const RADIUS_PROP = /^border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius$/i;
const SHAPE_WORDS = /^(?:0|0px|50%|100%|inherit|initial|unset|revert|revert-layer)$/i;
const TYPE_PROP = /^(?:font|font-size)$/i;
const SPACE_PROP = /^(?:padding|margin|gap|row-gap|column-gap|inset|scroll-padding|scroll-margin)(?:-(?:inline|block|top|right|bottom|left))?(?:-(?:start|end))?$/i;
const KEYWORDS = /^(?:inherit|initial|unset|revert|revert-layer)$/i;
const TOKEN_FILES = /(?:^|\/)(?:tokens|motion)\.css$/;

/** True when a border-radius value is built from the steps alone. */
export function radiusIsToken(value) {
  return value
    .replace(/var\(--ch-radius-[a-z]+\)/g, ' ')
    .split(/[\s/]+/)
    .filter(Boolean)
    .every((part) => SHAPE_WORDS.test(part));
}

/**
 * The design tokens: the custom properties defined in tokens.css and auth-tokens.css, the only names a shadow may read as a
 * token (#2920). A `--ch-*` variable a page stylesheet defines for itself is not one: its value is whatever the page wrote.
 */
export function designTokens(dir = join(dirname(fileURLToPath(import.meta.url)), '../src/clubhouse/styles')) {
  const names = new Set();
  for (const f of ['tokens.css', 'auth-tokens.css']) {
    const path = join(dir, f);
    if (!existsSync(path)) continue;
    for (const m of readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--ch-[\w-]+)\s*:/g)) names.add(m[1]);
  }
  return names;
}
let TOKENS;
const tokenNames = () => (TOKENS ??= designTokens());

/**
 * True when every layer of a box-shadow is a design token, or the value is none or the no-op. A layer may also read a
 * variable the same stylesheet defines (`local`, name to value) when that variable's own layers pass, so an alias of an
 * elevation is still a token; a page-local variable holding a raw shadow is not (#2920: the route that hid 57 of them).
 */
export function shadowIsToken(value, comma, { tokens = tokenNames(), local = new Map(), seen = new Set() } = {}) {
  const v = value.trim();
  if (/^(?:none|inherit|initial|unset|revert|revert-layer|0 0 0 0 transparent)$/i.test(v)) return true;
  return comma(v).every((layer) => {
    const l = layer.trim();
    if (/^0 0 0 0 transparent$/i.test(l)) return true;
    const m = /^var\((--ch-[\w-]+)\)$/.exec(l);
    if (!m) return false;
    if (tokens.has(m[1])) return true;
    if (!local.has(m[1]) || seen.has(m[1])) return false;
    return shadowIsToken(local.get(m[1]), comma, { tokens, local, seen: new Set([...seen, m[1]]) });
  });
}

/**
 * A raw duration or curve in a declaration's value (var() names and their fallbacks aside). A zero (0s, 0ms, 0.0s) is no
 * motion, as the motion gate reads it (src/clubhouse/__tests__/motion-gate.test.ts): a hover's wash "at once", a skeleton's
 * wait or a visibility flip after a fade is written that way (Nick, 16 Nov 2026).
 */
export const RAW_MOTION = /(?<![\w-])(?:\d*[1-9]\d*(?:\.\d+)?|\d*\.\d*[1-9]\d*)m?s(?![\w-])|cubic-bezier\(/i;

export const systemRatchet = {
  strict: ['raw-radius', 'raw-shadow', 'raw-type', 'raw-space'],
  ceiling: ['raw-motion', 'keyframes'],
  isRadius: (prop) => RADIUS_PROP.test(prop),
  tokenFile: (file) => TOKEN_FILES.test(file),
  motionFile: (file) => /(?:^|\/)motion\.css$/.test(file),
};

/** True when a font or font-size reads a type token (or a global keyword). */
export function typeIsToken(value) {
  const v = value.trim();
  return KEYWORDS.test(v) || /var\(--ch-type-[\w-]+/.test(v);
}

/** True when a spacing value holds no raw length outside a var() (and its fallback). */
export function spaceIsToken(value) {
  const bare = value.replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, ' ');
  return !/(?<![\w.-])-?(?:\d*\.)?\d*[1-9]\d*(?:\.\d+)?(?:px|rem|em|pt)\b/i.test(bare);
}
systemRatchet.isType = (prop) => TYPE_PROP.test(prop);
systemRatchet.isSpace = (prop) => SPACE_PROP.test(prop);
