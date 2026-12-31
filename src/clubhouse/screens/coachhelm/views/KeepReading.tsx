'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Icon } from '../../../ui/Icon';
import { Tile } from '../../../ui/Tile';

/** The card that closes a view: its title and the ways on, each a link row to another view; no sentence restating the page (#2902). `title`: a coach's reads "Also for Jonah". */
export function KeepReading({ items, title = 'Keep reading' }: { items: ReadonlyArray<{ href: string; title: string; note: string }>; title?: string }) {
  return (
    <Tile title={title} flush className="ch-hv-next">
      {items.map((i) => (
        <Link data-ctl="CTL-P013-285" key={i.href} className="ch-hv-link" href={i.href}>
          <span>
            <b className="ch-num">{i.title}</b>
            <em>{i.note}</em>
          </span>
          <Icon icon={ArrowRight} size={16} />
        </Link>
      ))}
    </Tile>
  );
}
