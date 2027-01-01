'use client';

/**
 * Who still owes the coach something, most first. A player's row opens to the things themselves, and each of those opens
 * where it lives: the task, the post or the week. In Travel it covers the trip's travelers alone.
 */
import { CalendarCheck, ChevronDown, ChevronRight, CircleCheck, Megaphone, ListTodo, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { haptic } from '../../../lib/haptics';
import { plural } from '../../../lib/plural';
import { Icon } from '../../../ui/Icon';
import { HubCard, HubCoin, HubQuiet } from '../next/cards';
import type { OwedBy, OwedItem, OwedKind, Waiting } from './model';

const KIND: Record<OwedKind, { icon: LucideIcon; word: string }> = {
  task: { icon: ListTodo, word: 'Task' },
  post: { icon: Megaphone, word: 'Post to sign' },
  event: { icon: CalendarCheck, word: 'Event to accept' },
};

/** Rows drawn before "Show all": the list leads with whoever owes the most. */
const SHOWN = 5;

export type OpenItem = (kind: OwedKind, id: string) => void;

function OwedRow({ row, open, onToggle, onOpenItem }: { row: OwedBy; open: boolean; onToggle: () => void; onOpenItem: OpenItem }) {
  return (
    <li className={'ch-hn-trow' + (open ? ' is-open' : '')}>
      <button data-ctl="CTL-P010-131" type="button" className="ch-hn-row" aria-expanded={open} onClick={onToggle}>
        <HubCoin name={row.name} />
        <span className="ch-hn-row__b">
          <b>{row.name}</b>
          <span className={row.late ? 'is-brass' : undefined}>{row.line}</span>
        </span>
        <span className="ch-hd-count ch-num" aria-hidden="true">
          {row.items.length}
        </span>
        <Icon icon={ChevronDown} size={16} className="ch-hn-cv" />
      </button>
      <div className="ch-hn-more" data-open={open || undefined}>
        <div>
          {open ? (
            <ul className="ch-hd-items">
              {row.items.map((i) => (
                <ItemRow key={`${i.kind}:${i.id}`} item={i} onOpenItem={onOpenItem} />
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function ItemRow({ item, onOpenItem }: { item: OwedItem; onOpenItem: OpenItem }) {
  const kind = KIND[item.kind];
  return (
    <li>
      <button data-ctl="CTL-P010-132" type="button" onClick={() => onOpenItem(item.kind, item.id)}>
        <Icon icon={kind.icon} size={16} />
        <span>
          <b>{item.title}</b>
          <em className={item.late ? 'is-late' : undefined}>{item.late ? `${kind.word}, late` : kind.word}</em>
        </span>
        <Icon icon={ChevronRight} size={16} />
      </button>
    </li>
  );
}

export function WaitingOn({ waiting, id, title = 'Waiting on', who = 'player', onOpenItem }: { waiting: Waiting; id: string; title?: string; who?: string; onOpenItem: OpenItem }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { rows, clear, players, missing } = waiting;
  // One more than the cut is drawn rather than hidden behind a press.
  const long = rows.length > SHOWN + 1;
  const shown = all || !long ? rows : rows.slice(0, SHOWN);
  const toggle = (row: string) => {
    haptic('select');
    setOpen(open === row ? null : row);
  };
  return (
    <HubCard
      title={title}
      id={id}
      className="ch-hd-waiting ch-br-rim"
      aside={
        missing.length ? null : (
          <span className="ch-hn-aside ch-num">
            {clear} of {players} clear
          </span>
        )
      }
    >
      {missing.length ? <p className="ch-hn-meta">{`The ${missing.join(' and ')} didn’t load, so this may be short.`}</p> : null}
      {rows.length ? (
        <ul className="ch-hn-rows">
          {shown.map((r) => (
            <OwedRow key={r.id} row={r} open={open === r.id} onToggle={() => toggle(r.id)} onOpenItem={onOpenItem} />
          ))}
        </ul>
      ) : missing.length ? null : (
        <HubQuiet icon={CircleCheck}>{`${players === 1 ? '' : 'All '}${plural(players, who)} clear on the events, posts and tasks shown here.`}</HubQuiet>
      )}
      {long ? (
        <button data-ctl="CTL-P010-133" type="button" className="ch-hn-link" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? 'Show fewer' : `Show all ${plural(rows.length, 'player')}`}
        </button>
      ) : null}
    </HubCard>
  );
}
