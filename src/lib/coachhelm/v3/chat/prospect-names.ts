/**
 * CoachHelm chat: prospects are named to the coach, never to the model.
 *
 * A prospect is often still in high school, and did not sign up for anything. The model works with a label in the name's
 * place ("Prospect KQTRBWZ") and the name goes back on where a person reads it:
 *
 *   - `get_recruits` gives the model labels, and keeps the names beside them under `detail.ui_only` (`ui-only.ts`), which
 *     nothing that writes for the model reads;
 *   - the thread puts the names back as it draws (`withProspectNames`, `useCoachHelmChat.ts`);
 *   - what the model asks a tool to do is given the names before the tool runs (`restoreProspects`, `engine/loop.ts`), so a
 *     task, a message or a document never holds a label;
 *   - every request to the model has each full name that `get_recruits` has already read taken out of it, whoever wrote it:
 *     a receipt, a document, a suggestion the coach tapped (`hideProspects`, same place).
 *
 * What still goes: a name the coach types before the list was read, a first name on its own, and the rest of a prospect's
 * row (class, stage, hometown, next step, notes).
 *
 * The label comes from the prospect's id alone, so the same prospect has the same one in every read, and it has no digit or
 * vowel in it: it is never a figure to the grounding check and never spells a word.
 *
 * No dependencies beyond `ui-only`, so the browser's code and the server's share it.
 */
import { uiOnlyOf } from './ui-only';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
const LENGTH = 7;
const LABEL = new RegExp(`\\bprospect ([${LETTERS}]{${LENGTH}})\\b`, 'gi');
/** The end of an answer still being written, where a label has begun and not finished. */
const BEGUN = new RegExp(`\\bProspect(?: [${LETTERS}]{0,${LENGTH - 1}})?$`);
const UNKNOWN = 'a prospect';

/** Label to full name. */
export type ProspectNames = ReadonlyMap<string, string>;

export function prospectLabel(id: string): string {
  // FNV-1a over the id, carried on from letter to letter: spread evenly, and the same everywhere.
  let hash = 0x811c9dc5;
  const mix = (s: string) => {
    for (let i = 0; i < s.length; i += 1) hash = Math.imul(hash ^ s.charCodeAt(i), 0x01000193) >>> 0;
  };
  let code = '';
  for (let i = 0; i < LENGTH; i += 1) {
    mix(`${i}:${id}`);
    code += LETTERS[(hash >>> 8) % LETTERS.length];
  }
  return `Prospect ${code}`;
}

/** The names the reads of a conversation hold. A later read wins: a prospect may have been renamed. */
export function prospectNames(envelopes: Iterable<{ detail?: unknown } | null | undefined>): Map<string, string> {
  const names = new Map<string, string>();
  for (const envelope of envelopes) {
    const held = uiOnlyOf(envelope?.detail)?.prospects;
    if (!held || typeof held !== 'object') continue;
    for (const [label, name] of Object.entries(held)) if (typeof name === 'string' && name) names.set(label, name);
  }
  return names;
}

function deep<T>(value: T, words: (s: string) => string): T {
  if (typeof value === 'string') return words(value) as T;
  if (Array.isArray(value)) return value.map((v) => deep(v, words)) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deep(v, words)])) as T;
  return value;
}

const named = (text: string, names: ProspectNames): string => text.replace(LABEL, (_, code: string) => names.get(`Prospect ${code.toUpperCase()}`) ?? UNKNOWN);

/** The names back in place of the labels, in every string of a value. A label no read explains becomes "a prospect", never letters. */
export const restoreProspects = <T>(value: T, names: ProspectNames): T => deep(value, (s) => named(s, names));

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
/**
 * The words, whole, with what stands before them kept as the first group. Not a lookbehind: this file reaches the browser, and
 * iOS before 16.4 cannot parse one, which stops every script on the page.
 */
const wholeWords = (words: readonly string[]) => new RegExp(`(^|[^\\p{L}\\p{N}])(?:${words.map(escaped).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
const swap = (text: string, words: RegExp, label: string) => text.replace(words, (_, before: string) => `${before}${label}`);

/** A label in place of every full name, in every string of a value. A first name alone stays: it may be a player's. */
export function hideProspects<T>(value: T, names: ProspectNames): T {
  // The longest first, so "Al Reyes Jr" is not left as a label and "Jr". A one-word name could be anybody's.
  const full = [...names].filter(([, name]) => /\s/.test(name.trim())).sort((a, b) => b[1].length - a[1].length);
  if (!full.length) return value;
  const rules = full.map(([label, name]) => [wholeWords([name.trim()]), label] as const);
  return deep(value, (s) => rules.reduce((text, [name, label]) => swap(text, name, label), s));
}

/** One prospect's own words (their notes, their next step) with their name taken out, whole or in part. */
export function hideOwnName(text: string, label: string, parts: ReadonlyArray<string | null | undefined>): string {
  const words = parts.map((p) => (p ?? '').trim()).filter((p) => p.length > 1);
  if (!words.length) return text;
  const whole = words.length > 1 ? [words.join(' ')] : [];
  return swap(text, wholeWords([...whole, ...words]), label);
}

interface DrawnPart {
  type: string;
  text?: unknown;
  data?: unknown;
}
/** What a part and a message were last drawn as, so a thread that is still being written redraws only what changed. */
const drawnParts = new WeakMap<object, { key: string; part: unknown }>();
const drawnMessages = new WeakMap<object, { key: string; message: unknown }>();

/** A thread as the coach reads it: every label is the prospect's name. Messages with nothing to change are the same objects. */
export function withProspectNames<M extends { parts: readonly DrawnPart[] }>(messages: readonly M[]): M[] {
  const names = prospectNames(messages.flatMap((m) => m.parts.map((p) => (p.type === 'data-evidence' ? (p.data as { envelope?: { detail?: unknown } } | undefined)?.envelope : null))));
  const key = names.size ? JSON.stringify([...names]) : '';
  const draw = <P extends DrawnPart>(part: P): P => {
    if (part.type === 'text') {
      const text = String(part.text ?? '');
      const said = named(names.size ? text.replace(BEGUN, '') : text, names);
      return said === text ? part : { ...part, text: said };
    }
    if (!names.size || !part.data) return part;
    const before = drawnParts.get(part);
    if (before?.key === key) return before.part as P;
    const next = { ...part, data: restoreProspects(part.data, names) };
    drawnParts.set(part, { key, part: next });
    return next;
  };
  return messages.map((m) => {
    const before = drawnMessages.get(m);
    if (before?.key === key) return before.message as M;
    const parts = m.parts.map(draw);
    const message = parts.every((p, i) => p === m.parts[i]) ? m : { ...m, parts };
    drawnMessages.set(m, { key, message });
    return message;
  });
}
