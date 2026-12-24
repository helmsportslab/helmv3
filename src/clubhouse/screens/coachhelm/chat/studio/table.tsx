'use client';

import type { AskTable } from '../../../../data/coachhelm-chat-thread';
import { Badge, type BadgeTone } from '../../../../ui/Badge';
import { useChClockText } from '../../../../lib/use-clock';
import { ScrollRegion } from '../../../../ui/ScrollRegion';

/** A figure cell: "58%", "−0.4", "+3.1", "E", "—", "6 of 9", "126 attempts", "27 ft". */
const FIGURE = /^(?:[−+-]?[\d.,]+(?:%| ?(?:ft|yds|of \d+|[a-z]+))?(?: \([^)]*\))?|E|—)$/;
const NONE = '—';

/** The columns a record's line reads as a sentence: a state is its chip, a start and end are one range, a kind or a title is its value alone. */
const STATE = /^(status|state)$/i;
const START = /^(starts?|start (date|time)|from|begins?)$/i;
const END = /^(ends?|end (date|time)|to|until)$/i;
const BARE = /^(type|kind|category|title|name|format)$/i;
/** A word that reads after its value: "High priority", not "Priority High". */
const AFTER = /^(priority|level)$/i;

/** A state's chip tone: done reads positive, under way accent, waiting or late a warning; anything else is neutral. */
export function stateTone(state: string): BadgeTone {
  if (/^(done|complete(d)?|confirmed|met|achieved|final|posted|going)$/i.test(state)) return 'positive';
  if (/^(in progress|active|live|open|upcoming|scheduled|on track)$/i.test(state)) return 'accent';
  if (/^(pending|overdue|late|missed|behind|at risk|waiting|not going|declined)$/i.test(state)) return 'warning';
  return 'neutral';
}

/** A clock time as the last piece of a date: "3 PM", "3:30 PM", "15:00". A year ("2026") is not one. */
const CLOCK = /^\d{1,2}(?::\d{2}(?:\s?[AaPp]\.?[Mm]\.?)?|\s?[AaPp]\.?[Mm]\.?)$/;

/** "Oct 30, 2026, 3 PM" is the day "Oct 30, 2026" and the time "3 PM"; "Oct 12, 2026" is a day with no time. */
function dayAndTime(when: string): [string, string | null] {
  const cut = when.lastIndexOf(', ');
  return cut > 0 && CLOCK.test(when.slice(cut + 2)) ? [when.slice(0, cut), when.slice(cut + 2)] : [when, null];
}

/** "Oct 30, 3 PM" to "Oct 30, 5 PM" is "Oct 30, 3 PM – 5 PM": the end drops the day it shares with the start. */
export function rangeOf(start: string, end: string): string {
  if (start === NONE || !start) return end === NONE ? '' : `Until ${end}`;
  if (end === NONE || !end || end === start) return start;
  const [sDay, sTime] = dayAndTime(start);
  const [eDay, eTime] = dayAndTime(end);
  return sTime && eTime && sDay === eDay ? `${start} – ${eTime}` : `${start} – ${end}`;
}

export interface TableItem {
  title: string;
  state: string | null;
  /** The figure the record is about (`AskTable.lead`): "300 ft away". */
  figure?: string;
  line: string;
}

/**
 * A table of records (tasks, events, tournaments, goals) as items: the first column is the title, a status column its chip,
 * and the rest one quiet line that reads as a sentence ("Practice · Oct 30, 3 PM – 5 PM · Due Nov 5"). Owner, 2026-11-12,
 * on the ruled grids of words in Ask's answers: "I don't like those tables".
 */
export function itemsOf(table: AskTable): TableItem[] {
  const heads = table.columns;
  const state = heads.findIndex((h, i) => i > 0 && STATE.test(h.trim()));
  const start = heads.findIndex((h, i) => i > 0 && START.test(h.trim()));
  const end = heads.findIndex((h, i) => i > 0 && END.test(h.trim()));
  return table.rows.map((row) => {
    const parts: string[] = [];
    heads.forEach((head, c) => {
      if (c === 0 || c === state || c === end || c === table.lead) return;
      const value = (row[c] ?? '').trim();
      if (c === start) {
        const when = rangeOf(value, end >= 0 ? (row[end] ?? '').trim() : NONE);
        if (when) parts.push(when);
        return;
      }
      if (!value || value === NONE || value === '\u2013') return;
      // A label and a sentence: the sentence needs no heading in front of it.
      if (heads.length === 2) return void parts.push(value);
      const h = head.trim();
      parts.push(BARE.test(h) ? value : AFTER.test(h) ? `${value} ${h.toLowerCase()}` : `${h} ${value}`);
    });
    if (start < 0 && end >= 0) {
      const until = (row[end] ?? '').trim();
      if (until && until !== NONE) parts.push(`Until ${until}`);
    }
    const chip = state >= 0 ? (row[state] ?? '').trim() : '';
    const figure = table.lead === undefined ? '' : (row[table.lead] ?? '').trim();
    return { title: (row[0] ?? '').trim() || NONE, state: chip && chip !== NONE ? chip : null, ...(figure && figure !== NONE && figure !== '\u2013' ? { figure } : {}), line: parts.join(' · ') };
  });
}

/** The longest second cell, in characters, that a phone shows beside its label. */
const SHORT = 28;

/**
 * Stays a table: a grid of figures to compare (most of its columns after the first are figures), or two columns, a label and
 * its value, which already read as a list. Anything else is a table of records, drawn as items. So is a label with a sentence
 * beside it: on a phone the label was squeezed to one word a line and the sentence cut off (owner, 2026-12-22: "hard to read and smooshed").
 */
export function staysTable(table: AskTable, numeric: boolean[]): boolean {
  // No rows: there is no record to draw as an item, and an empty list reads "list, 0 items". It stays the header-only table it was.
  if (table.rows.length === 0) return true;
  const after = table.columns.length - 1;
  if (after === 1) return table.rows.every((r) => (r[1] ?? '').trim().length <= SHORT);
  return after < 1 || numeric.slice(1).filter(Boolean).length * 2 >= after;
}

/**
 * A table of the figures. `labelledBy`: the id of a visible title that already says what the caption would; the table takes
 * its name from that title instead of repeating it in a hidden caption (a screen reader and a copied transcript read it twice).
 * A table of records is drawn as items instead (`itemsOf`); a grid of figures stays a table, where comparing is the point.
 */
export function DataTable({ table: given, labelledBy }: { table: AskTable; labelledBy?: string }) {
  // The server writes a cell's time in 12 hours.
  const clockText = useChClockText();
  const table: AskTable = { ...given, rows: given.rows.map((r) => r.map(clockText)) };
  // A column of figures is set right on tabular numbers; a column of words (a title, a status, a day) reads left, at body weight.
  const numeric = table.columns.map((_, c) => c > 0 && table.rows.length > 0 && table.rows.every((r) => FIGURE.test((r[c] ?? '').trim())));
  if (!staysTable(table, numeric)) {
    return (
      <ul className="ch-th-tablewrap ch-th-items" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : table.caption}>
        {itemsOf(table).map((item, i) => (
          <li key={i}>
            <span className="ch-th-item__top">
              <b>{item.title}</b>
              {item.figure && <span className="ch-th-item__figure">{item.figure}</span>}
              {item.state && <Badge tone={stateTone(item.state)}>{item.state}</Badge>}
            </span>
            {item.line && <span className="ch-th-item__line">{item.line}</span>}
          </li>
        ))}
      </ul>
    );
  }
  return (
    // A keyboard reaches the sideways scroll (F-0042); the caption names it, so two tables never share a name.
    <ScrollRegion label={`${table.caption}, scrolls sideways`} className="ch-th-tablewrap" fade={false}>
      <table className="ch-th-table" aria-labelledby={labelledBy}>
        {!labelledBy && <caption className="ch-th-sr">{table.caption}</caption>}
        <thead>
          <tr>
            {table.columns.map((c, i) => (
              <th key={i} scope="col" className={numeric[i] ? 'is-num' : undefined}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j} className={numeric[j] ? 'is-num' : 'is-text'}>{cell}</td>))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
