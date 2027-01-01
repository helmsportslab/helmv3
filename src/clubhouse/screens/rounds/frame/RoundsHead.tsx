'use client';

import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, type MouseEvent, type ReactNode, type Ref, type RefObject } from 'react';
import { useChPhone } from '../../../lib/use-phone';
import { CountFace } from '../../../ui/HeroCount';
import { Icon } from '../../../ui/Icon';
import { useLeadCount } from './lead-count';
import '../../../styles/rounds-frame.css';

/** One number beside the lead. With `href` or `onPick` the whole figure opens something. */
export interface HeadFigure {
  label: string;
  value: ReactNode;
  note?: string;
  href?: string;
  onPick?: () => void;
}

export interface RoundsHeadProps {
  title: ReactNode;
  titleId: string;
  sub?: ReactNode;
  /** For `RoundsBarTitle` and `DeskBar`. */
  headRef?: Ref<HTMLElement>;
  /** Desktop only: the iPhone's Back is in `PhoneTop`. */
  back?: { label: string; href?: string; onBack?: () => void };
  /** The title row's right end. */
  actions?: ReactNode;
  /** iPhone: the last row. Desktop: in the title row. */
  tools?: ReactNode;
  /** A `Segmented` with `on="green"`. Under the chart on a round; in the title row on desktop everywhere else. */
  view?: ReactNode;
  /** The player's open round. */
  panel?: ReactNode;
  /** `countTo` only for a plain number: it counts from 90% to it. Without it, or with `travel`, `value` just shows. */
  lead?: { value: string; countTo?: number; line: ReactNode; note?: ReactNode };
  figures?: readonly HeadFigure[];
  chart?: ReactNode;
  /** Desktop: the chart at the right, the chart full width with the figures under it, or no chart. */
  layout?: 'side' | 'wide' | 'row';
  /** Desktop: the next card joins with no gap. */
  joined?: boolean;
  /** Names the title and the lead number for the move from a row (lib/share-morph.ts). */
  travel?: boolean;
  /** The same boxes, with bars where numbers go. */
  loading?: boolean;
  code?: string;
  className?: string;
}

/** A name longer than this takes the iPhone's title row to itself when a wide key stands beside it. */
const LONG_NAME = 24;

const Bar = ({ is }: { is: string }) => <span className={`ch-rf__bar is-${is}`} aria-hidden="true" />;

function BackKey({ back }: { back: NonNullable<RoundsHeadProps['back']> }) {
  const face = (
    <>
      <Icon icon={ChevronLeft} size={18} />
      {back.label}
    </>
  );
  const name = `Back to ${back.label}`;
  if (back.href === undefined)
    return (
      <button data-ctl="CTL-P011-260" type="button" className="ch-rf__back" aria-label={name} onClick={back.onBack}>
        {face}
      </button>
    );
  const onClick = (e: MouseEvent) => {
    // A plain click only: a new-tab click is the address's.
    if (!back.onBack || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    back.onBack();
  };
  return (
    <Link data-ctl="CTL-P011-040" href={back.href} className="ch-rf__back" aria-label={name} onClick={onClick}>
      {face}
    </Link>
  );
}

function Lead({ lead, loading, travel }: Pick<RoundsHeadProps, 'lead' | 'loading' | 'travel'>) {
  // A round opened from its row knows its score before the rest has loaded.
  const value = lead?.value;
  // A score that travels here from its row is already the final one, so it never counts as well.
  const frame = useLeadCount(value || undefined, travel ? undefined : lead?.countTo);
  if (!lead && !loading) return null;
  const words = lead?.line != null && lead.line !== '';
  return (
    <div className="ch-rf__lead" data-rf-fade="">
      {value ? (
        <b className="ch-rf__n ch-num" data-ch-share={travel ? 'round-score' : undefined}>
          {frame === null ? value : <CountFace text={value} frame={frame} />}
        </b>
      ) : (
        loading && <Bar is={travel ? 'score' : 'lead'} />
      )}
      {(words || loading) && (
        <div className="ch-rf__words">
          {words ? <p className="ch-rf__line">{lead?.line}</p> : <Bar is="line" />}
          {lead?.note != null ? <div className="ch-rf__note">{lead.note}</div> : loading && <Bar is="note" />}
        </div>
      )}
    </div>
  );
}

function Figure({ figure, loading, labelFirst }: { figure: HeadFigure; loading?: boolean; labelFirst: boolean }) {
  const label = <span className="ch-rf__fl">{figure.label}</span>;
  const face = (
    <>
      {labelFirst && label}
      <span className="ch-rf__fv ch-num">{loading ? <Bar is="figure" /> : figure.value}</span>
      {!labelFirst && label}
      {figure.note !== undefined && <span className="ch-rf__fl">{loading ? <Bar is="fnote" /> : figure.note}</span>}
    </>
  );
  if (figure.href !== undefined && !loading)
    return (
      <Link data-ctl="CTL-P011-019" href={figure.href} className="ch-rf__fig is-key" onClick={figure.onPick}>
        {face}
      </Link>
    );
  if (figure.onPick && !loading)
    return (
      <button data-ctl="CTL-P011-261" type="button" className="ch-rf__fig is-key" onClick={figure.onPick}>
        {face}
      </button>
    );
  return <span className="ch-rf__fig">{face}</span>;
}

/**
 * The one green masthead of the four Rounds screens (approved design A, 31 Dec 2026). On iPhone it is one surface with the
 * top bar, with the bar's lip at its foot; on desktop it is a green card of its own. Draw it as a direct child of the
 * page's `main`: the stylesheet clears the page's top padding on iPhone and places the card after it from there. A page
 * that sets a gap between its blocks passes it as `--ch-rf-gap`, so the space after the masthead stays the design's.
 */
export function RoundsHead({ title, titleId, sub, headRef, back, actions, tools, view, panel, lead, figures, chart, layout = 'side', joined, travel, loading, code, className }: RoundsHeadProps) {
  const phone = useChPhone();
  const wide = layout === 'wide';
  // On desktop a switch sits in the title row, but a round's belongs to its chart ("Draw under this round").
  const viewWithChart = phone || (layout === 'side' && tools == null);
  const figs = !!figures?.length;
  // One column on the phone reads lead, chart, figures: written in that order, so VoiceOver and Tab follow the eye.
  const stacked = wide || (phone && layout === 'side');
  const hasLead = !!lead || !!loading;
  const hasSub = sub != null && sub !== '';
  const body = panel != null || hasLead || figs || chart != null || (view != null && viewWithChart);
  // The thin line stands under a title row that has tools or a Back; the player's list has neither (approved pictures).
  const rule = body && !wide && (back !== undefined || tools != null);
  const viewRow = view != null && <div className="ch-rf__view ch-br-seg">{view}</div>;
  const toolRow = tools != null && <div className="ch-rf__tools">{tools}</div>;
  const figureRow = figs && (
    <ul className="ch-rf__figs" data-rf-fade="">
      {figures.map((f) => (
        <li key={f.label}>
          <Figure figure={f} loading={loading} labelFirst={wide} />
        </li>
      ))}
    </ul>
  );
  const chartBox = chart != null && <div className="ch-rf__chart">{chart}</div>;
  const cls = ['ch-rf', `is-${layout}`, panel != null && 'has-panel', rule && 'has-rule', back === undefined && tools == null && 'is-plain', joined && 'is-joined', typeof title === 'string' && title.length > LONG_NAME && 'is-long', className].filter(Boolean).join(' ');
  return (
    <header ref={headRef} className={cls} data-on-green="" data-ch-code={code} aria-busy={loading || undefined}>
      {back && !phone && <BackKey back={back} />}
      <div className="ch-rf__top">
        <div className="ch-rf__titles">
          <h1 id={titleId} className="ch-rf__t" data-ch-share={travel ? 'round-course' : undefined} data-ch-share-fit={travel ? 'type' : undefined}>
            {title}
          </h1>
          {hasSub ? <div className="ch-rf__sub">{sub}</div> : loading && <Bar is="sub" />}
        </div>
        {!phone && toolRow}
        {!viewWithChart && viewRow}
        {actions != null && <div className="ch-rf__acts">{actions}</div>}
      </div>
      {body && (
        <div className="ch-rf__body">
          {panel != null && <div className="ch-rf__panel">{panel}</div>}
          {stacked ? (
            <>
              <Lead lead={lead} loading={loading} travel={travel} />
              {chartBox}
              {figureRow}
              {viewWithChart && viewRow}
            </>
          ) : (
            <>
              {(hasLead || figs) && (
                <div className="ch-rf__say">
                  <Lead lead={lead} loading={loading} travel={travel} />
                  {figureRow}
                </div>
              )}
              {(chartBox || (viewWithChart && viewRow)) && (
                <div className="ch-rf__draw">
                  {chartBox}
                  {viewWithChart && viewRow}
                </div>
              )}
            </>
          )}
        </div>
      )}
      {phone && toolRow}
    </header>
  );
}

/** The scroll over which the masthead's title goes, and the one over which the bar's comes (Rounds plan, section 3). */
const TITLE_OUT = { from: 2, to: 22 } as const;
const BAR_IN = { from: 14, to: 38 } as const;
/** Two different words share that stretch, one after the other, so they are never printed over each other. */
const SWAP_AT = (BAR_IN.from + BAR_IN.to) / 2;
const share = (y: number, { from, to }: { from: number; to: number }) => Math.min(1, Math.max(0, (y - from) / (to - from)));
const put = (el: HTMLElement | null | undefined, opacity: number) => {
  if (el) el.style.opacity = opacity === 1 ? '' : String(opacity);
};

/**
 * The iPhone bar's title over a `RoundsHead`: pass it to `PhoneTop` as `title`, with `heading={false}`. `rest` shows at the
 * top and `title` once the masthead's own has gone under the bar; when they are the same word, the bar is empty at the top
 * and the word comes with the scroll, as the approved pictures draw the player's list. Everything follows the finger, so there is no timer and
 * it is the same under Reduce Motion. The masthead's h1 is the page's title for VoiceOver, so these words are for the eye.
 */
export function RoundsBarTitle({ rest, title, head }: { rest: string; title: string; head: RefObject<HTMLElement | null> }) {
  const first = useRef<HTMLSpanElement>(null);
  const second = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const swaps = rest !== title;
  useEffect(() => {
    let frame = 0;
    let touched: HTMLElement[] = [];
    const draw = () => {
      frame = 0;
      const y = Math.max(0, window.scrollY);
      if (swaps) {
        // The bar gives its room to one name at a time: Back keeps its word beside the short one.
        box.current?.toggleAttribute('data-under', y >= SWAP_AT);
        put(first.current, 1 - share(y, { from: BAR_IN.from, to: SWAP_AT }));
        if (second.current) second.current.style.opacity = String(share(y, { from: SWAP_AT, to: BAR_IN.to }));
      } else if (first.current) first.current.style.opacity = String(share(y, BAR_IN));
      const root = head.current;
      if (!root) return;
      const name = root.querySelector<HTMLElement>('.ch-rf__t');
      const sub = root.querySelector<HTMLElement>('.ch-rf__sub, .ch-rf__bar.is-sub');
      put(name, 1 - share(y, TITLE_OUT));
      put(sub, 1 - share(y, TITLE_OUT));
      const bar = first.current?.closest('.ch-topbar, .ch-pbar')?.getBoundingClientRect().bottom ?? 0;
      const parts = Array.from(root.querySelectorAll<HTMLElement>('[data-rf-fade]'));
      const at = parts.map((el) => el.getBoundingClientRect());
      parts.forEach((el, i) => put(el, y === 0 ? 1 : Math.min(1, Math.max(0, (at[i]!.top - bar + at[i]!.height * 0.9) / (at[i]!.height * 0.75 || 1)))));
      touched = [name, sub, ...parts].filter((el): el is HTMLElement => !!el);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    draw();
    window.addEventListener('scroll', onScroll, { passive: true });
    // What lands while the page is already scrolled takes the fade it would have had.
    const landed = typeof MutationObserver === 'undefined' ? null : new MutationObserver(onScroll);
    if (head.current) landed?.observe(head.current, { childList: true, subtree: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      landed?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      for (const el of touched) el.style.opacity = '';
    };
  }, [head, swaps]);
  return (
    <span ref={box} className={'ch-rf-bt' + (swaps ? '' : ' is-late')} aria-hidden="true">
      <span ref={first}>{rest}</span>
      {swaps && (
        <span ref={second} className="is-next">
          {title}
        </span>
      )}
    </span>
  );
}
