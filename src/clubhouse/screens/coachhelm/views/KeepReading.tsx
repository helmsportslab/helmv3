'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Icon } from '../../../ui/Icon';

/** The card that closes a view: its title and the ways on, each a link row to another view; no sentence restating the page (#2902). `title`: a coach's reads "Also for Jonah". */
export function KeepReading({ id, items, title = 'Keep reading' }: { id: string; items: ReadonlyArray<{ href: string; title: string; note: string }>; title?: string }) {
  return (
    <aside className="ch-hv-next" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {items.map((i) => (
        <Link data-ctl="CTL-P013-285" key={i.href} className="ch-hv-link" href={i.href}>
          <span>
            <b className="ch-num">{i.title}</b>
            <em>{i.note}</em>
          </span>
          <Icon icon={ArrowRight} size={16} />
        </Link>
      ))}
    </aside>
  );
}
