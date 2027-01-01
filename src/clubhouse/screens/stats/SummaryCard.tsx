'use client';

import '../../styles/brass.css';
import { Settle } from './settle';
import type { MouseEvent, ReactNode } from 'react';
import type { ShsChange } from './shs-figures';
import { ArrowDown, ArrowUp, ChevronRight, Minus } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { BrassSeat, type SeatIcon } from '../../ui/Brass';
import { GolfGlyph, type GolfGlyphName } from '../../ui/golf-glyphs';

/** The summary card's chevron: lucide's, through `Icon`, at the weight every other row chevron has (#2906). */
export function ShsChevron() {
  return <Icon icon={ChevronRight} size={16} className="ch-shs-chev" />;
}

export type ShsIconName = GolfGlyphName;

/** One shared map of the four part glyphs and the flag: Stats part cards and Home's legs draw the same ones (02 Override 6). */
export function ShsIcon({ name, seat }: { name: ShsIconName; /** The shared brass seat (ui/Brass): its classes, since BrassSeat itself takes only Lucide icons. */ seat?: 'wash' | 'foil' | 'green' }) {
  if (seat)
    return (
      <span className={`ch-br-seat ch-br-seat--${seat} ch-br-seat--md ch-shp-mark is-${seat}`} aria-hidden="true">
        <GolfGlyph name={name} />
      </span>
    );
  return (
    <span className="ch-shs-pi">
      <GolfGlyph name={name} />
    </span>
  );
}

/**
 * A summary card: the whole card pushes its detail (Enter and Space too). A press deepens the surface (the pressed wash, `data-ch-pressed`)
 * and scales the card to 0.98 (`data-ch-press-scale`; CH-1606 as changed by the owner, 2026-12-16: "Alright let's get all the
 * premium shit in there"). A chart inside
 * marks itself `data-ch-no-open`, so a drag reads the chart and never opens the page.
 */
export function SummaryCard({
  go,
  onOpen,
  title,
  icon,
  meta,
  ariaLabel,
  feature = false,
  seat,
  rank,
  children,
}: {
  go: string;
  onOpen: () => void;
  title: string;
  icon?: ShsIconName;
  meta?: ReactNode;
  /** Title and figure, read as one (06's table). */
  ariaLabel: string;
  feature?: boolean;
  /** Its icon's brass seat; none draws the bare icon. */
  seat?: 'wash' | 'foil' | 'green';
  /** The card that leads the page, or the one next to it (styles/brass.css). */
  rank?: 'lead' | 'rim';
  children: ReactNode;
}) {
  const open = () => {
    onOpen();
  };
  const onClick = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as Element).closest?.('[data-ch-no-open]')) return;
    open();
  };
  return (
    // A press anywhere opens the card; VoiceOver and the keyboard get the one real button inside it (STATS-8).
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the button below is the keyboard path
    <section data-ctl="CTL-P004-030"
      className={'ch-shs-card ch-shs-sum' + (feature ? ' ch-shs-feature' : '') + (rank === 'lead' ? ' ch-br-frame' : rank === 'rim' ? ' ch-br-rim' : '')} suppressHydrationWarning
      data-go={go}
      data-ch="stats-card"
      data-ch-pressable=""
      data-ch-press-scale=".98"
      onClick={onClick}
    >
      <button data-ctl="CTL-P004-031" type="button" className="ch-shs-sum__key" data-ch-no-open aria-label={ariaLabel} onClick={open} />
      <div className="ch-shs-ah">
        <h3>
          {icon && <ShsIcon name={icon} seat={seat} />}
          {title}
        </h3>
        {meta != null && <span className="ch-shs-ah__meta ch-num">{meta}</span>}
        {feature ? (
          // The chevron is the keyboard's way in when the chart holds focus: 24 drawn, 44 to the finger.
          <button data-ctl="CTL-P004-032"
            type="button"
            className="ch-shs-dlink"
            aria-label={`Open ${title.toLowerCase()} details`}
            onClick={(e) => {
              e.stopPropagation();
              open();
            }}
          >
            <ShsChevron />
          </button>
        ) : (
          <ShsChevron />
        )}
      </div>
      {children}
      {/* The press well (owner, 16 Dec 2026): the card reads pushed in while pressed; it still never scales (CH-1606). */}
      <span className={'ch-press-well' + (feature ? ' is-deep' : '')} aria-hidden="true" />
    </section>
  );
}

/**
 * A plain card: the same box, with no chevron and no tap (`acard`, the style today's re-homed blocks take too). Its title sits in the
 * green title bar (look-09 option F); `feature` makes it the screen's one deep green card, which holds the headline figures.
 */
export function ShsCard({
  title,
  meta,
  flush = false,
  feature = false,
  anchor,
  seat,
  rim = false,
  children,
}: {
  title: string;
  meta?: ReactNode;
  flush?: boolean;
  feature?: boolean;
  /** A place a push can land on. */
  anchor?: string;
  /** The icon that names the card, in its brass seat. */
  seat?: SeatIcon;
  /** The card that ranks next after the one that leads (styles/brass.css). */
  rim?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={'ch-shs-card' + (flush ? ' is-flushb' : '') + (feature ? ' ch-shs-feature' : '') + (rim ? ' ch-br-rim' : '')} suppressHydrationWarning aria-label={title} data-ch-anchor={anchor}>
      <div className="ch-shs-ah">
        <h3>
          {seat && <BrassSeat icon={seat} size="28" />}
          {title}
        </h3>
        {meta != null && <span className="ch-shs-ah__meta ch-num">{meta}</span>}
      </div>
      {children}
    </section>
  );
}

export function ShsPill({ tone, children }: { tone: 'gain' | 'loss' | 'flat'; children: ReactNode }) {
  return <span className={`ch-shs-pill is-${tone}`}>{children}</span>;
}

/**
 * A scoring change as a chip and its words. A clear change chips its figure with an arrow ("↓ 0.9 lower", then "than the 10 before").
 * No clear change chips the verdict and leaves the signed figure plain after it ("No clear change", then "−0.9 vs previous 10"): a
 * boxed "−0.9" beside "No clear change" read as a change and its denial at once (owner's screenshot, 27 Nov 2026). The words are
 * Home's, so the two screens still say the same thing (W27).
 */
export function ShsChangeChip({ change }: { change: Pick<ShsChange, 'chip' | 'tone' | 'direction' | 'words' | 'vs'> }) {
  // W3: the chip settles into place when what it says changes after mount (settle.tsx); first paint is still.
  const said = `${change.chip ?? ''}|${change.direction}|${change.words}`;
  if (change.direction === 'flat' && change.chip && change.vs != null) {
    return (
      <>
        <Settle className="ch-shs-pill is-flat" said={said} direction="flat">
          No clear change
        </Settle>
        <span>
          <span className="ch-num">{change.chip}</span> {change.vs}
        </span>
      </>
    );
  }
  return (
    <>
      {change.chip && (
        <Settle className={`ch-shs-pill is-${change.tone}`} said={said} direction={change.direction}>
          {change.direction !== 'flat' && <ShsArrow direction={change.direction} />}
          {change.chip}
        </Settle>
      )}
      <span>{change.words}</span>
    </>
  );
}

export function ShsArrow({ direction }: { direction: 'down' | 'up' | 'flat' }) {
  return <Icon icon={direction === 'down' ? ArrowDown : direction === 'up' ? ArrowUp : Minus} size={11} />;
}
