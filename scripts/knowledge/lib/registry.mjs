import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export async function loadRegistry(repoRoot = process.cwd()) {
  const registryPath = join(repoRoot, 'memory/registry.yml');
  const text = await readFile(registryPath, 'utf8');
  return parseRegistry(text);
}

export function parseRegistry(text) {
  const registry = { version: 1, features: {}, systems: {}, integrations: {} };
  let top = null;
  let entityName = null;
  let group = null;
  let groupKey = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, '');
    if (!line.trim() || line.trimStart().startsWith('#')) continue;

    const topMatch = line.match(/^([a-z_]+):(?:\s+(.+))?$/);
    if (topMatch) {
      top = topMatch[1];
      entityName = null;
      group = null;
      groupKey = null;
      if (topMatch[2] && top === 'version') {
        registry.version = Number(topMatch[2]);
      }
      continue;
    }

    const entityMatch = line.match(/^ {2}([a-z0-9_]+):$/);
    if (entityMatch && top && registry[top]) {
      entityName = entityMatch[1];
      registry[top][entityName] = {};
      group = null;
      groupKey = null;
      continue;
    }

    if (!top || !entityName || !registry[top]) continue;
    const entity = registry[top][entityName];

    const propMatch = line.match(/^ {4}([a-z_]+):(?:\s+(.+))?$/);
    if (propMatch) {
      const key = propMatch[1];
      const value = propMatch[2];
      group = null;
      groupKey = null;
      if (value === undefined) {
        entity[key] = {};
        group = key;
      } else {
        entity[key] = coerceScalar(value);
      }
      continue;
    }

    if (!group) continue;

    const groupPropMatch = line.match(/^ {6}([a-z_]+):(?:\s+(.+))?$/);
    if (groupPropMatch) {
      const key = groupPropMatch[1];
      const value = groupPropMatch[2];
      groupKey = key;
      if (value === undefined) {
        entity[group][key] = [];
      } else {
        entity[group][key] = coerceScalar(value);
      }
      continue;
    }

    const listAtGroupMatch = line.match(/^ {6}-\s+(.+)$/);
    if (listAtGroupMatch) {
      if (!Array.isArray(entity[group])) entity[group] = [];
      entity[group].push(coerceScalar(listAtGroupMatch[1]));
      continue;
    }

    const listAtKeyMatch = line.match(/^ {8}-\s+(.+)$/);
    if (listAtKeyMatch && groupKey) {
      if (!Array.isArray(entity[group][groupKey])) entity[group][groupKey] = [];
      entity[group][groupKey].push(coerceScalar(listAtKeyMatch[1]));
    }
  }

  return registry;
}

/**
 * Bug fixed 2026-09-02, found by `scripts/knowledge/world-model.mjs`'s first
 * real read of `observability.feature_keys` through this parser: only `[]`
 * was special-cased, so a non-empty inline array — `feature_keys:
 * [round_tracking, course_library]`, the form 16 pre-existing registry.yml
 * entries already use — fell through to the plain-scalar branch and became
 * the literal STRING `"[round_tracking, course_library]"`. Nothing broke
 * visibly before this: no `.mjs` consumer (`map-changed-files.mjs`,
 * `check-doc-coverage.mjs`, `stale-doc-check.mjs`) reads `observability` at
 * all, only `code`/`docs`/`review`, which every existing registry entry
 * already writes as multi-line block lists. `world-model.mjs` is the first
 * one that does, and `for (const key of keys)` over a STRING iterates it
 * CHARACTER BY CHARACTER — every inline `feature_keys` array in the registry
 * was silently emitting one bogus single-character "signal" node per
 * character. `check-feature-registry.ts` never saw this: it parses with real
 * `js-yaml`, which has always read the same line correctly.
 */
function coerceScalar(value) {
  const trimmed = value.trim();
  if (trimmed === '[]') return [];
  const inlineArray = trimmed.match(/^\[(.*)\]$/);
  if (inlineArray) {
    const inner = inlineArray[1].trim();
    return inner === ''
      ? []
      : inner.split(',').map((item) => item.trim().replace(/^['"]|['"]$/g, ''));
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed.replace(/^['"]|['"]$/g, '');
}

export function flattenCodePatterns(feature) {
  const code = feature.code ?? {};
  const patterns = [];
  for (const value of Object.values(code)) {
    if (Array.isArray(value)) patterns.push(...value);
    else if (typeof value === 'string') patterns.push(value);
  }
  return patterns;
}

export function flattenDocs(feature) {
  const docs = feature.docs ?? {};
  const paths = [];
  for (const value of Object.values(docs)) {
    if (Array.isArray(value)) paths.push(...value);
    else if (typeof value === 'string') paths.push(value);
  }
  const required = feature.review?.required_docs ?? [];
  if (Array.isArray(required)) paths.push(...required);
  return [...new Set(paths)];
}

export function mapFilesToFeatures(registry, files) {
  const features = [];
  for (const [id, feature] of Object.entries(registry.features ?? {})) {
    const patterns = flattenCodePatterns(feature);
    const matchedFiles = files.filter((file) =>
      patterns.some((pattern) => matchGlob(pattern, file)),
    );
    if (matchedFiles.length > 0) {
      features.push({
        id,
        name: feature.name ?? id,
        criticality: feature.criticality ?? 'medium',
        matchedFiles,
        docs: flattenDocs(feature),
        docGroups: feature.docs ?? {},
        requiredChecks: feature.review?.required_checks ?? [],
      });
    }
  }
  return features;
}

/**
 * One compiled regex per pattern. The registry holds a fixed set of patterns, and the world model tests each against
 * thousands of files: compiling on every call was most of its four-minute run (measured 2026-12-30).
 */
const compiledGlobs = new Map();

export function matchGlob(pattern, file) {
  let regex = compiledGlobs.get(pattern);
  if (!regex) {
    regex = new RegExp(`^${globToRegex(normalizePath(pattern))}$`);
    compiledGlobs.set(pattern, regex);
  }
  return regex.test(normalizePath(file));
}

function normalizePath(path) {
  return path.replace(/\\/g, '/').replace(/^\.\//, '');
}

function globToRegex(pattern) {
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === '*') {
      if (pattern[i + 1] === '*') {
        out += '.*';
        i += 1;
      } else {
        out += '[^/]*';
      }
    } else if (char === '?') {
      out += '.';
    } else {
      out += escapeRegex(char);
    }
  }
  return out;
}

function escapeRegex(char) {
  return /[\\^$+?.()|[\]{}]/.test(char) ? `\\${char}` : char;
}

export function fileExists(repoRoot, path) {
  return existsSync(join(repoRoot, path));
}

// ---------------------------------------------------------------------------
// Context-doc selection (used by the UserPromptSubmit router and /context)
// ---------------------------------------------------------------------------

/** Banner words that mean "do not load this doc as guidance". */
const RETIRED_STATUS_RE =
  /(?:^|\n)[>\s]*\**\s*status\s*:?\**\s*:?\s*\**\s*(STALE|HISTORICAL|SUPERSEDED|RETIRED)\b/i;

/**
 * The retired-ness of a doc, read from its STATUS banner (first 1500 chars).
 * Returns the banner word (upper-case) or null. Accepts `STATUS: X`,
 * `> **STATUS: X — ...**` and `**Status:** X`.
 */
export function docRetiredStatus(repoRoot, path) {
  let head;
  try {
    head = readFileSync(join(repoRoot, path), 'utf8').slice(0, 1500);
  } catch {
    return null;
  }
  const m = head.match(RETIRED_STATUS_RE);
  return m ? m[1].toUpperCase() : null;
}

const SECONDARY_ORDER = ['flows', 'business_logic', 'ui', 'api', 'data'];

/**
 * Pick the few docs worth loading for a set of mapped features.
 *
 * Order: each matched feature's primary doc (`docs.feature`), strongest match
 * first (most matched files), then its other non-incident docs, then incident
 * and ledger docs. Docs whose STATUS banner says STALE / HISTORICAL /
 * SUPERSEDED / RETIRED, and docs that do not exist, are skipped. At most `max`
 * (default 3) are returned.
 */
export function selectContextDocs(features, repoRoot = process.cwd(), { max = 3 } = {}) {
  const ranked = [...features].sort(
    (a, b) => (b.matchedFiles?.length ?? 0) - (a.matchedFiles?.length ?? 0),
  );
  const tiers = [[], [], []];
  for (const f of ranked) {
    const docs = f.docGroups ?? {};
    if (typeof docs.feature === 'string') tiers[0].push(docs.feature);
    for (const key of SECONDARY_ORDER) {
      const v = docs[key];
      if (typeof v === 'string') tiers[1].push(v);
      else if (Array.isArray(v)) tiers[1].push(...v);
    }
    for (const [key, v] of Object.entries(docs)) {
      if (key === 'feature' || SECONDARY_ORDER.includes(key)) continue;
      if (typeof v === 'string') tiers[2].push(v);
      else if (Array.isArray(v)) tiers[2].push(...v);
    }
    // Registry-flattened docs we have no group for (review.required_docs).
    tiers[2].push(...(f.docs ?? []));
  }
  const seen = new Set();
  const selected = [];
  const skipped = [];
  for (const path of tiers.flat()) {
    if (seen.has(path)) continue;
    seen.add(path);
    if (!fileExists(repoRoot, path)) continue;
    const status = docRetiredStatus(repoRoot, path);
    if (status) {
      skipped.push({ path, status });
      continue;
    }
    if (selected.length < max) selected.push(path);
  }
  return { docs: selected, skipped };
}
