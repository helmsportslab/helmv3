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
  const before = `the ${t.earlier} before`;
  if (t.direction === 'same') return { text: `About the same as ${before}`, tone: 'same' };
  const by = formatFixed(Math.abs(t.change), 1);
  return { text: `${by} a round ${t.direction === 'better' ? 'better' : 'worse'} than ${before}`, tone: t.direction };
}

/** The plates as drawn: `slots` of them, oldest left, the newest on the right; missing ones are null and sit at the left. */
export function formSlots(form: Pick<ChPlayerForm, 'plates'>, slots: number): Array<ChPlayerForm['plates'][number] | null> {
  const drawn = [...form.plates].slice(0, slots).reverse();
  return [...Array.from({ length: Math.max(0, slots - drawn.length) }, () => null), ...drawn];
}

/** "Class of 2027 · last 6 counted"; with no class year it starts at "Last 6 counted". */
export function formSubline(graduationYear: number | null | undefined, slots: number): string {
  return graduationYear ? `Class of ${graduationYear} · last ${slots} counted` : `Last ${slots} counted`;
}

export function PlayerForm({
  id,
  name,
  graduationYear,
  form,
  desk,
  onClear,
}: {
  id: string;
  name: string;
  graduationYear?: number | null;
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
          <small>{formSubline(graduationYear, slots)}</small>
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
