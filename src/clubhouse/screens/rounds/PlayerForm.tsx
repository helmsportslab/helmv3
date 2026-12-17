'use client';

import { Minus, TrendingDown, TrendingUp, X } from 'lucide-react';
import type { ChPlayerForm } from '../../data/team-events';
import { formatFixed } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { Avatar } from '../../ui/Avatar';
import { pluralWord } from '../../lib/plural';
import { Icon } from '../../ui/Icon';
import { Plate } from './EventBoard';

/**
 * The picked player's form (RD-004): a card under the tools on the phone (6 plates) and a panel at the top of the main column on
 * desktop (12). Plates run oldest on the left to newest on the right, each printing its to par; a slot with no round shows a dash and
 * no fill. One line under them says where the player's scoring is heading.
 */

/** The trend line's words and tone; `counted` is how many counted rounds the player has this season. */
export function formTrend(form: Pick<ChPlayerForm, 'counted' | 'trend'>): { text: string; tone: 'better' | 'worse' | 'same' | 'quiet' } {
  if (form.counted === 0) return { text: 'No counted rounds yet', tone: 'quiet' };
  const t = form.trend;
  if (!t) return { text: `${form.counted} counted ${pluralWord(form.counted, 'round')} so far`, tone: 'quiet' };
  // The design's form grid reads the change "since August" (its Since Aug column: the last five counted rounds against the first five).
  if (t.direction === 'same') return { text: 'About the same since August', tone: 'same' };
  const by = formatFixed(Math.abs(t.change), 1);
  return { text: `${by} a round ${t.direction === 'better' ? 'better' : 'worse'} since August`, tone: t.direction };
}

/** The plates as drawn: `slots` of them, oldest left, the newest on the right; missing ones are null and sit at the left. */
export function formSlots(form: Pick<ChPlayerForm, 'plates'>, slots: number): Array<ChPlayerForm['plates'][number] | null> {
  const drawn = [...form.plates].slice(0, slots).reverse();
  return [...Array.from({ length: Math.max(0, slots - drawn.length) }, () => null), ...drawn];
}

/**
 * The class as the design's form grid labels it: "Sr", "Jr", "So", "Fr" for the season the page shows (a season that starts in August
 * of year Y ends in the spring of Y + 1, so a player graduating in Y + 1 is a senior). Outside those four years: "Class of 2031".
 */
export function classLabel(graduationYear: number | null | undefined, seasonStart: string): string | null {
  if (!graduationYear) return null;
  const left = graduationYear - (Number(seasonStart.slice(0, 4)) + 1);
  return ['Sr', 'Jr', 'So', 'Fr'][left] ?? `Class of ${graduationYear}`;
}

/** "Jr · last 6 counted"; with no class year it starts at "Last 6 counted". */
export function formSubline(graduationYear: number | null | undefined, slots: number, seasonStart: string): string {
  const cls = classLabel(graduationYear, seasonStart);
  return cls ? `${cls} · last ${slots} counted` : `Last ${slots} counted`;
}

export function PlayerForm({
  id,
  name,
  graduationYear,
  seasonStart,
  form,
  desk,
  onClear,
}: {
  id: string;
  name: string;
  graduationYear?: number | null;
  /** The season's first day (yyyy-mm-dd): the class label is read against it. */
  seasonStart: string;
  form: ChPlayerForm;
  /** Desktop: the 12-plate panel. */
  desk: boolean;
  onClear: () => void;
}) {
  const slots = desk ? 12 : 6;
  const trend = formTrend(form);
  return (
    <section className={'ch-trb-form' + (desk ? ' is-desk' : '')} aria-label={`${name}, recent form`} data-ch-code="CH-11930">
      <div className="ch-trb-form__top">
        {desk ? <Avatar name={name} id={id} size="lg" /> : <Avatar name={name} id={id} size="md" />}
        <span className="ch-trb-form__who">
          <b>{name}</b>
          <small>{formSubline(graduationYear, slots, seasonStart)}</small>
        </span>
        <button data-ctl="CTL-P011-187" type="button" className="ch-trb-form__x" aria-label="Show all players" onClick={() => {
            // Clearing is a selection: the one tick, the page's only haptic call for it (the Select and the rail fire their own).
            haptic('select');
            onClear();
          }}>
          <Icon icon={X} size={20} />
        </button>
      </div>
      <ol className="ch-trb-form__plates" aria-label={`Last ${slots} counted rounds, oldest first`} style={{ '--ch-trb-fn': slots } as React.CSSProperties}>
        {formSlots(form, slots).map((r, i) => (
          <li key={r ? r.id : `empty-${i}`}>{r ? <Plate toPar={r.toPar} text={r.toPar == null ? String(r.score) : undefined} className="ch-trb-fp" /> : <span className="ch-trb-fp is-none" aria-hidden="true">–</span>}</li>
        ))}
      </ol>
      <p className={`ch-trb-form__trend is-${trend.tone === 'better' ? 'under' : trend.tone}`}>
        {trend.tone === 'better' && <Icon icon={TrendingDown} size={14} />}
        {trend.tone === 'worse' && <Icon icon={TrendingUp} size={14} />}
        {trend.tone === 'same' && <Icon icon={Minus} size={14} />}
        <span className="ch-num">{trend.text}</span>
      </p>
    </section>
  );
}
