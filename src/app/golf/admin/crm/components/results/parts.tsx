'use client';

import { useState, type ReactNode } from 'react';
import { SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { CrmCard } from '../shell/parts';
import type { Loaded } from './use-load';
import { CrmNotice } from '../shell/CrmNotice';

/** "45%". A share of nothing is a dash, and a few out of many is "<1%", never 0%. */
export function share(part: number, whole: number): string {
  if (whole <= 0) return '–';
  const percent = Math.min(100, (part / whole) * 100);
  if (percent > 0 && percent < 1) return '<1%';
  return `${percent > 99 && percent < 100 ? 99 : Math.round(percent)}%`;
}
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** The one date control on Results. */
export function DateMenu<V extends string>({ value, options, onChange }: { value: V; options: ReadonlyArray<{ id: V; label: string }>; onChange: (value: V) => void }) {
  return (
    <NativeSelect aria-label="Dates" value={value} onChange={(e) => onChange(e.target.value as V)} className="crm-select">
      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </NativeSelect>
  );
}

/** A card that loads. A failed read says so and never shows as an empty one. */
export function LoadCard<T>({ title, note, action, from, empty, isEmpty, rows = 4, className, children }: {
  title: string;
  note?: ReactNode;
  action?: ReactNode;
  from: Loaded<T>;
  empty: string;
  isEmpty: (data: T) => boolean;
  /** Placeholder rows while loading. */
  rows?: number;
  className?: string;
  children: (data: T) => ReactNode;
}) {
  const { data, error, reload } = from;
  return (
    <CrmCard title={title} note={note} action={action} className={className}>
      {error ? (
        <div className="px-4 pb-4">
          <CrmNotice tone="danger" title="This didn’t load" action={<Button variant="ghost" onClick={reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{error}</CrmNotice>
        </div>
      ) : data === undefined ? (
        <div className="px-4 pb-4"><SkeletonList rows={rows} label={`Loading ${title.toLowerCase()}`} /></div>
      ) : isEmpty(data) ? (
        <p className="crm-card__empty">{empty}</p>
      ) : (
        children(data)
      )}
    </CrmCard>
  );
}

export interface Bar {
  label: string;
  value: number;
  /** Beside the number: its share of the whole. */
  note?: string;
}

/** Named bars on one scale. */
export function Bars({ bars, max }: { bars: readonly Bar[]; max?: number }) {
  const top = Math.max(max ?? 0, ...bars.map((b) => b.value), 1);
  return (
    <ul className="crm-bars">
      {bars.map((bar) => (
        <li key={bar.label}>
          <span className="crm-bars__label">{bar.label}</span>
          <span aria-hidden className="crm-bars__track">
            <span style={{ width: `${Math.min(100, (bar.value / top) * 100)}%`, minWidth: bar.value > 0 ? 4 : 0 }} />
          </span>
          <span className="crm-bars__value">{bar.value.toLocaleString()}</span>
          {bar.note !== undefined && <span className="crm-bars__note">{bar.note}</span>}
        </li>
      ))}
    </ul>
  );
}

/** The first few rows, and one key for the rest. */
export function Fold<T>({ rows, first = 5, children }: { rows: readonly T[]; first?: number; children: (shown: readonly T[]) => ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      {children(all ? rows : rows.slice(0, first))}
      {rows.length > first && (
        <Button variant="ghost" aria-expanded={all} onClick={() => setAll((v) => !v)} className="crm-more">
          {all ? 'Show fewer' : `Show all ${rows.length.toLocaleString()}`}
        </Button>
      )}
    </>
  );
}

export interface FigureColumn<T> {
  id: string;
  label: string;
  /** What to sort by. */
  value: (row: T) => number;
  /** What to show. The number itself when left out. */
  text?: (row: T) => string;
  warn?: (row: T) => boolean;
  /** Left out on a phone. */
  wide?: boolean;
}

/** A name and its numbers, sortable by any of them. */
export function Figures<T>({ rows, name, nameLabel, columns, first = 6 }: { rows: readonly T[]; name: (row: T) => string; nameLabel: string; columns: ReadonlyArray<FigureColumn<T>>; first?: number }) {
  const [sort, setSort] = useState({ id: columns[0]!.id, down: true });
  const by = columns.find((c) => c.id === sort.id) ?? columns[0]!;
  const sorted = [...rows].sort((a, b) => (sort.down ? by.value(b) - by.value(a) : by.value(a) - by.value(b)));
  return (
    <Fold rows={sorted} first={first}>
      {(shown) => (
        <table className="crm-figures">
          <thead>
            <tr>
              <th scope="col">{nameLabel}</th>
              {columns.map((c) => (
                <th key={c.id} scope="col" aria-sort={c.id === by.id ? (sort.down ? 'descending' : 'ascending') : undefined} className={cn(c.wide && 'max-sm:hidden')}>
                  <Button variant="ghost" onClick={() => setSort({ id: c.id, down: c.id === by.id ? !sort.down : true })}>{c.label}</Button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={name(row)}>
                <th scope="row">{name(row)}</th>
                {columns.map((c) => <td key={c.id} className={cn(c.wide && 'max-sm:hidden', c.warn?.(row) && 'crm-late')}>{c.text ? c.text(row) : c.value(row).toLocaleString()}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Fold>
  );
}
