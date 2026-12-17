'use client';

import { Calendar, MapPin, Target, TriangleAlert, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../../ui/Icon';
import { Input } from '../../../ui/Input';
import { LargeTitle } from '../../../ui/LargeTitle';
import { plural, pluralWord } from '../../../lib/plural';
import { formatWith } from '../../../lib/dates';
import { clockWithMeridiem } from './call-sheet-model';
import type { SaveStatus } from './useAutosave';
import '../../../styles/practice-builder-head.css';

/**
 * The call sheet's header (RD-001, as A_p_loaded and A_d_loaded draw it): the plan's large editable title and four rows under it (Day and
 * time, Place, Focus, Who's coming), each a button. No status line: Saved or Draft lives in the bar's caption (`saveCaption`).
 *
 * Props:
 *  - `variant`: `phone` (a stack of rows) or `desk` (two columns: Day and time with Place, then Focus with Who's coming).
 *  - `title`, `onTitle(next)`: the plan's name. Tap it (phone and desk alike) to edit in place; Return or leaving the field commits it, Escape
 *    drops the edit. A name of 1 to 80 characters is kept (trimmed); an empty one reverts and says "Name the plan in 1 to 80 characters."
 *  - `titleId`: the heading's id, for the page's `aria-labelledby`. `titleAs`: `p` when the phone bar already holds the page's h1.
 *  - `dayWord`, `start`, `end`, `zone`: Day and time. `end` null shows the start alone. The words are worked out in `zone`.
 *  - `place`, `focus`: the plan's own text; empty reads "Add a place" and "Add a focus for the day".
 *  - `players`, `coaches`, `groupNames`: for "9 players, 2 coaches, groups A, B and C", "9 players" or "Add players". `groups` is the
 *    count, said as "3 groups" when the names are not given.
 *  - `noGroup`: from `noGroupNote()`, the "a player is in no group" warning that sits under the Who's coming row.
 *  - `onOpen(row)`: a row was pressed. The phone opens that row's sheet; the desk focuses the row's field in the inspector.
 *
 * The row words are pure (`headerWords`), so what the page says is tested apart from how it draws. Words that must not break carry no-break
 * spaces: between a number and its unit, and before AM or PM.
 */
export type HeaderRowId = 'when' | 'place' | 'focus' | 'who';

export interface HeaderInput {
  dayWord: string;
  start: Date | string | number;
  end: Date | string | number | null;
  zone: string;
  place: string;
  focus: string;
  players: number;
  groups: number;
  /** The groups' letters, in order ("A", "B", "C"). */
  groupNames?: readonly string[];
  coaches?: number;
}
export interface RowWords {
  text: string;
  /** Nothing is set yet: the row invites the coach to add it, in the accent ink. */
  empty: boolean;
}
export interface HeaderWords {
  when: RowWords;
  place: RowWords;
  focus: RowWords;
  who: RowWords;
}
/** The line under the Who's coming row when players are in no group: the first player's own message, and how many more. */
export interface NoGroupNote {
  message: string;
  more: number;
}

const NB = '\u00a0';
/** A number and its unit stay together ("11 players", "10 min"). */
const joined = (s: string): string => s.replace(' ', NB);
/** "2:00 PM" with the space before AM or PM held. */
const holdMeridiem = (s: string): string => s.replace(/ ([AP]M)$/, `${NB}$1`);

/**
 * "Thursday, Nov 5, 2:00 to 5:00 PM", or "Thursday, Nov 5, 2:00 PM" with no end (A_p_loaded). The start drops its AM or PM when the end
 * carries the same one. The day is the start's, in the practice's zone; an empty `dayWord` (no day to name) leaves the range alone.
 */
export function whenWords(dayWord: string, start: HeaderInput['start'], end: HeaderInput['end'], zone: string): string {
  const from = clockWithMeridiem(new Date(start), zone);
  let range = holdMeridiem(from);
  if (end != null) {
    const to = clockWithMeridiem(new Date(end), zone);
    const sameHalf = from.slice(-2) === to.slice(-2);
    range = `${sameHalf ? from.replace(/ [AP]M$/, '') : holdMeridiem(from)} to ${holdMeridiem(to)}`;
  }
  if (!dayWord) return range;
  const day = formatWith(new Date(start), { weekday: 'long', month: 'short', day: 'numeric', timeZone: zone }).replace(/ (\d+)$/, `${NB}$1`);
  return `${day}, ${range}`;
}

/** "A, B and C". */
const andList = (items: readonly string[]): string => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** "9 players, 2 coaches, groups A, B and C": the people, then how they are split. */
function whoWords(input: HeaderInput): string {
  const names = (input.groupNames ?? []).filter(Boolean);
  const parts = [joined(plural(input.players, 'player'))];
  if (input.coaches) parts.push(joined(plural(input.coaches, 'coach', 'coaches')));
  if (names.length > 0) parts.push(`${pluralWord(names.length, 'group')} ${andList(names)}`);
  else if (input.groups > 0) parts.push(joined(plural(input.groups, 'group')));
  return parts.join(', ');
}

/** The four rows' words (SessionHeader row text). */
export function headerWords(input: HeaderInput): HeaderWords {
  const place = input.place.trim();
  const focus = input.focus.trim();
  const who: RowWords =
    input.players <= 0
      ? { text: 'Add players', empty: true }
      : { text: whoWords(input), empty: false };
  return {
    when: { text: whenWords(input.dayWord, input.start, input.end, input.zone), empty: false },
    place: place ? { text: place, empty: false } : { text: 'Add a place', empty: true },
    focus: focus ? { text: focus, empty: false } : { text: 'Add a focus for the day', empty: true },
    who,
  };
}

/**
 * The bar's caption, the page's only save state (A_p_loaded "Saved", A_p_empty "Draft", A_p_error "Not saved", A_p_offline "Offline"). A plan
 * with nothing in it yet has nothing saved to speak of, so it says Draft. `publishesAt` ("Fri 9 AM") joins it where the bar has room (the
 * desk); the phone shows the send time on the More menu's Publish later instead.
 */
export function saveCaption(status: SaveStatus, opts: { empty?: boolean; publishesAt?: string | null } = {}): string {
  const word = status === 'saving' ? 'Saving' : status === 'offline' ? 'Offline' : status === 'failed' || status === 'stale' ? 'Not saved' : opts.empty ? 'Draft' : 'Saved';
  return opts.publishesAt ? `${word}${NB}· Publishes ${opts.publishesAt}` : word;
}

/** The warning under Who's coming, from the plan's problems that belong to no block: validatePlan's own "Eli isn't in a group." (CH-17105). */
export function noGroupNote(problems: ReadonlyArray<{ code: string; message: string }> | undefined): NoGroupNote | null {
  const hits = (problems ?? []).filter((p) => p.code === 'CH-17105');
  return hits.length ? { message: hits[0]!.message, more: hits.length - 1 } : null;
}

const ROWS: ReadonlyArray<{ id: HeaderRowId; icon: LucideIcon; label: string }> = [
  { id: 'when', icon: Calendar, label: 'Day and time' },
  { id: 'place', icon: MapPin, label: 'Place' },
  { id: 'focus', icon: Target, label: 'Focus' },
  { id: 'who', icon: Users, label: 'Who’s coming' },
];

export const TITLE_MAX = 80;
export const TITLE_RULE = 'Name the plan in 1 to 80 characters.';

export interface SessionHeaderProps extends HeaderInput {
  variant: 'phone' | 'desk';
  title: string;
  onTitle: (next: string) => void;
  titleId?: string;
  titleAs?: 'h1' | 'p';
  noGroup?: NoGroupNote | null;
  onOpen: (row: HeaderRowId) => void;
}

export function SessionHeader({ variant, title, onTitle, titleId, titleAs = 'h1', noGroup, onOpen, ...input }: SessionHeaderProps) {
  const words = headerWords(input);
  const warnId = useId();
  const errId = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const [rule, setRule] = useState(false);
  const live = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  const begin = () => {
    live.current = true;
    setDraft(title);
    setRule(false);
    setEditing(true);
  };
  /** Return or leaving the field keeps the name; Escape drops it. An empty name is never kept: the old one stays and the rule is said. */
  const settle = (how: 'commit' | 'cancel', back: boolean) => {
    if (!live.current) return;
    live.current = false;
    refocus.current = back;
    if (how === 'commit') {
      const next = draft.trim();
      if (!next) setRule(true);
      else if (next !== title) onTitle(next.slice(0, TITLE_MAX));
    }
    setEditing(false);
  };
  useEffect(() => {
    if (editing) {
      field.current?.focus();
      field.current?.select();
    } else if (refocus.current) {
      refocus.current = false;
      button.current?.focus();
    }
  }, [editing]);

  return (
    <div className={'ch-prb-hd-root' + (variant === 'desk' ? ' is-desk' : '')} data-ch="builder-header">
      <LargeTitle as={titleAs} id={titleId} className="ch-prb-hd-title">
        {editing ? (
          <Input
            kind="text"
            ref={field}
            className="ch-prb-title ch-prb-hd-input"
            aria-label="Plan title"
            aria-invalid={rule || undefined}
            maxLength={TITLE_MAX}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => settle('commit', false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                settle('commit', true);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                settle('cancel', true);
              }
            }}
          />
        ) : (
          <button data-ctl="CTL-P017-214" ref={button} type="button" className="ch-prb-hd-edit" aria-describedby={rule ? errId : undefined} onClick={begin}>
            {title}
          </button>
        )}
      </LargeTitle>
      {rule && (
        <p id={errId} className="ch-prb-hd-error" role="alert">
          {TITLE_RULE}
        </p>
      )}
      <div className="ch-prb-hd-rows">
        {ROWS.map((r) => {
          const w = words[r.id];
          const warn = r.id === 'who' && noGroup ? noGroup : null;
          return (
            <button data-ctl="CTL-P017-215"
              key={r.id}
              type="button"
              className="ch-prb-hd-row"
              data-row={r.id}
              data-empty={w.empty || undefined}
              aria-label={`${r.label}: ${w.text.replaceAll(NB, ' ')}`}
              aria-describedby={warn ? warnId : undefined}
              onClick={() => onOpen(r.id)}
            >
              <Icon icon={r.icon} size={16} className="ch-prb-hd-ico" />
              <span className="ch-prb-hd-words">
                <span className="ch-prb-hd-text">{w.text}</span>
                {warn && (
                  <span id={warnId} className="ch-prb-hd-warn">
                    <Icon icon={TriangleAlert} size={14} />
                    <span>
                      {warn.message}
                      {warn.more > 0 ? ` And ${warn.more} more.` : ''}
                    </span>
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
