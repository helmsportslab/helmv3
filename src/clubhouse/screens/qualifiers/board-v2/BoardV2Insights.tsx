'use client';

import { ChevronDown, Info, ListOrdered, Medal, Radio, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { Fragment, useState } from 'react';
import { haptic } from '../../../lib/haptics';
import { chTrail } from '../../../lib/track';
import type { LiveLane } from '../../../live/model';
import { BrassSeat } from '../../../ui/Brass';
import { Icon } from '../../../ui/Icon';
import type { ChQBoard, ChQStatus } from '../model';
import { insightsOf, widgetsOf, type ChInsightKind } from './derive';
import '../../../styles/qualifier-board-v2.css';

/** SPEC §3: On course (or Won by), Low round, Biggest climb (or Improved). Hidden until two players have a completed round. */
export function BoardV2Widgets({ board, status, numRounds, lanes, qualifierId, now }: { board: Pick<ChQBoard, 'rows'>; status: ChQStatus; numRounds: number; lanes: readonly LiveLane[]; qualifierId: string; now: number | null }) {
  // The clock is null until the page has mounted, so the first paint never guesses who is on the course.
  const w = widgetsOf(board, status, lanes, qualifierId, now ?? 0, numRounds);
  if (!w) return null;
  return (
    <ul className="ch-qv2-widgets" data-kind={w.kind} aria-label="Highlights">
      {[w.first, w.second, w.third].map((t, i) => (
        <li key={t.label} className="ch-qv2-widget">
          <BrassSeat size="sm" icon={[w.kind === 'live' ? Radio : ListOrdered, Medal, TrendingUp][i]!} />
          <span className="ch-qv2-widget__k">{t.label}</span>
          <b className="ch-qv2-widget__v ch-num">{t.value}</b>
          <span className="ch-qv2-widget__s">{t.sub}</span>
        </li>
      ))}
    </ul>
  );
}

const ICON: Record<ChInsightKind, LucideIcon> = { climb: TrendingUp, drop: TrendingDown, live: Radio, done: Medal, info: Info };

/** SPEC §5: the card's open state is kept for the session only, a qualifier at a time. */
const openFor = new Map<string, boolean>();

/** SPEC §5: the sentences worth a coach's glance. The first always shows; the rest fold under "N more". */
export function BoardV2Insights({ board, status, numRounds, lanes, qualifierId, now }: { board: Pick<ChQBoard, 'rows' | 'unscored' | 'topScore'>; status: ChQStatus; numRounds: number; lanes: readonly LiveLane[]; qualifierId: string; now: number | null }) {
  const [open, setOpen] = useState(openFor.get(qualifierId) ?? false);
  const list = insightsOf(board, status, numRounds, lanes, qualifierId, now ?? 0);
  if (list.length === 0) return null;
  const [first, ...rest] = list;
  const row = (i: (typeof list)[number], k: number) => (
    <li key={k} className="ch-qv2-ins" data-kind={i.kind}>
      <span className="ch-qv2-ins__i" aria-hidden="true">
        <Icon icon={ICON[i.kind]} size={16} />
      </span>
      <span className="ch-qv2-ins__t">
        {i.segments.map((p, n) => (p.bold ? <b key={n}>{p.text}</b> : <Fragment key={n}>{p.text}</Fragment>))}
      </span>
    </li>
  );
  const toggle = () => {
    haptic('select');
    chTrail('qualifiers insights toggle');
    openFor.set(qualifierId, !open);
    setOpen(!open);
  };
  const head = (
    <>
      <b>Insights</b>
      <span className="ch-qv2-ins-card__n ch-num">{list.length}</span>
      {rest.length > 0 && (
        <span className="ch-qv2-ins-card__m">
          {open ? 'Show less' : `${rest.length} more`}
          <span className="ch-qv2-chev" aria-hidden="true" data-open={open || undefined}>
            <Icon icon={ChevronDown} size={16} />
          </span>
        </span>
      )}
    </>
  );
  return (
    <section className="ch-qv2-ins-card" aria-label="Insights">
      {rest.length > 0 ? (
        <button type="button" className="ch-qv2-ins-card__h" data-ctl="CTL-P009-080" aria-expanded={open} aria-controls={`ch-qv2-ins-${qualifierId}`} onClick={toggle}>
          {head}
        </button>
      ) : (
        <div className="ch-qv2-ins-card__h">{head}</div>
      )}
      <ul className="ch-qv2-ins-list">{row(first!, 0)}</ul>
      {rest.length > 0 && (
        <div className="ch-qv2-fold" id={`ch-qv2-ins-${qualifierId}`} data-open={open || undefined} inert={!open}>
          <ul className="ch-qv2-fold__in ch-qv2-ins-list">{rest.map((i, k) => row(i, k + 1))}</ul>
        </div>
      )}
    </section>
  );
}
