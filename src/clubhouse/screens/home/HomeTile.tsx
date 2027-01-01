'use client';

import Link from 'next/link';
import { CalendarClock, CalendarDays, ChartLine, ChevronRight, CircleAlert, ClipboardList, Crosshair, Flag, Inbox, RotateCw, Users, type LucideIcon } from 'lucide-react';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { useOfflineRetry, OFFLINE_LINE } from '../../ui/Retry';
import { useRefresh } from '../../lib/use-refresh';
import { useArrive } from './use-arrive';

/**
 * RD-002: the one card shell every Home widget draws through (the Tile board). A title row 44 pt tall (title, an optional meta
 * like "Last 10", an optional chip, a chevron when the card opens a page), then one of four bodies:
 *
 *   ready    the widget's own content
 *   loading  grey blocks where values go; the title stays, so the page keeps its shape (I-5)
 *   failed   one card failed: an icon, "<what> didn't load", a reassurance line and Try again (I-4)
 *            `quiet`: two or more cards failed, so the page's banner carries Try again and this card keeps its title and
 *            says "Didn't load" in tertiary text, with no icon and no button (call C-7); on the desk its faint outline stands under it
 *   empty    this card has nothing yet: its own faint outline, a title line and one sentence, and for a coach one action (Empty states)
 *
 * When the card's answer changes in place (Try again worked, the last ask was answered) the new body fades in (use-arrive.ts).
 *
 * Only a ready card with an `href` is pressable (it lifts its edge on hover and scales to .98 on press). Loading, failed and empty
 * cards are not links and carry no chevron.
 */
export type HomeTileBody =
  | { mode?: 'ready'; children: ReactNode }
  | { mode: 'loading'; children: ReactNode }
  | { mode: 'failed'; /** "Today’s plan": the card's name in the failure line, "Today’s plan didn’t load". */ what: string; /** "Your plans are safe." */ reassure: string; quiet?: boolean; /** The card's own faint outline, drawn behind a quiet failure on the desk so the board keeps its shapes. */ visual?: ReactNode }
  | { mode: 'empty'; /** The faint outline of the card's own visual. */ visual: ReactNode; /** The title line, "No practice today". */ line: string; /** One sentence, 36ch at most. */ sentence: string; /** A coach's one action (Button), under the sentence. */ action?: ReactNode };

export type HomeTileProps = HomeTileBody & {
  title: string;
  /** Right of the title: the scoring window, "11 more". Tertiary, 17 pt like the title. */
  meta?: ReactNode;
  /** A plain chip beside the title ("Draft", "Edits not published", "Done"). */
  chip?: string;
  /** The page this card opens. Only a ready card links. */
  href?: string | null;
  /** Instead of a page: the card opens a sheet (Waiting on you). The chevron is a button; the card is pressable the same way. */
  onOpen?: () => void;
  /** The link's name when the title alone isn't enough ("Open today’s plan"). */
  linkLabel?: string;
  /** The Bridge control id of the link or the sheet's button: the ledger's id for this card, written on the element. */
  'data-ctl'?: string;
  /** A hook for tests and the capture tool, `data-tile`. */
  tile: string;
  /** `rim`: the card next in rank to Up next, while something on it waits (the shared brass hairline). */
  rank?: 'rim';
  /** A modifier the board adds (desktop column span, half tile). */
  className?: string;
  /** Extra attributes on the section (a layout slot). */
  style?: CSSProperties;
};

/** Each card's icon, in the shared brass seat before its title: the same in all four modes, so a card is known before it has loaded. */
const TILE_ICON: Record<string, LucideIcon> = { upnext: CalendarClock, plan: ClipboardList, week: CalendarDays, queue: Inbox, scoring: ChartLine, game: Crosshair, players: Users, rounds: Flag };

/** Try again for a card that failed on its own: re-runs the page's server render, as PageRefreshNotice does; offline it says so instead. */
function TileRetry() {
  const { refresh, refreshing } = useRefresh();
  const { retry, offline } = useOfflineRetry(refresh, refreshing);
  return (
    <>
      {offline && (
        <p className="ch-h-tile__note" data-ch-code="CH-1905">
          {OFFLINE_LINE}
        </p>
      )}
      <Button data-ctl="CTL-P002-089" variant="secondary" size="md" leftIcon={RotateCw} onClick={retry} busy={refreshing} className="ch-h-tile__retry">
        {refreshing ? 'Trying again…' : 'Try again'}
      </Button>
    </>
  );
}

export function HomeTile(props: HomeTileProps) {
  const { title, meta, chip, href, onOpen, linkLabel, 'data-ctl': ctl, tile, rank, className, style } = props;
  const icon = TILE_ICON[tile];
  const mode = props.mode ?? 'ready';
  const pressable = mode === 'ready' && (!!href || !!onOpen);
  const cls = ['ch-h-tile', `is-${mode}`, pressable && 'is-pressable', rank && 'is-ranked ch-br-rim', className].filter(Boolean).join(' ');
  const titleId = `ch-h-tile-${tile}`;
  const card = useRef<HTMLElement | null>(null);
  useArrive(card, mode, (el) => el.querySelector(':scope > .ch-h-tile__body, :scope > .ch-h-tile__quiet'));
  return (
    <section
      ref={card}
      className={cls}
      style={style}
      data-tile={tile}
      data-ch-mode={mode}
      aria-labelledby={titleId}
      aria-busy={mode === 'loading' ? true : undefined}
      {...(pressable ? { 'data-ch-pressable': '', 'data-ch-press-scale': '.98' } : {})}
    >
      <header className="ch-h-tile__head">
        {icon && (
          <span className="ch-h-tile__seat">
            <BrassSeat icon={icon} />
          </span>
        )}
        <h2 id={titleId} className="ch-h-tile__title">
          {title}
        </h2>
        {chip && <span className="ch-h-tile__chip">{chip}</span>}
        {meta != null && mode === 'ready' && <span className="ch-h-tile__meta ch-num">{meta}</span>}
        {pressable && onOpen && !href && (
          <button type="button" className="ch-h-tile__go" data-ctl={ctl ?? 'CTL-P002-107'} aria-label={linkLabel ?? `Open ${title.toLowerCase()}`} aria-haspopup="dialog" onClick={onOpen}>
            <Icon icon={ChevronRight} size={20} />
          </button>
        )}
        {pressable && href && (
          <Link href={href} className="ch-h-tile__go" data-ctl={ctl} aria-label={linkLabel ?? `Open ${title.toLowerCase()}`}>
            <Icon icon={ChevronRight} size={20} />
          </Link>
        )}
      </header>
      {mode === 'ready' && <div className="ch-h-tile__body">{(props as { children: ReactNode }).children}</div>}
      {mode === 'loading' && (
        <div className="ch-h-tile__body is-skeleton" aria-hidden="true">
          {(props as { children: ReactNode }).children}
        </div>
      )}
      {mode === 'failed' &&
        (() => {
          const f = props as Extract<HomeTileBody, { mode: 'failed' }>;
          return f.quiet ? (
            <>
              <p className="ch-h-tile__quiet">Didn’t load</p>
              {f.visual && (
                <div className="ch-h-tile__outline is-behind" aria-hidden="true">
                  {f.visual}
                </div>
              )}
            </>
          ) : (
            <div className="ch-h-tile__body ch-h-tile__failed" role="status">
              <Icon icon={CircleAlert} size={24} className="ch-h-tile__failed-icon" />
              <p className="ch-h-tile__failed-title">{f.what} didn’t load</p>
              <p className="ch-h-tile__failed-line">{f.reassure}</p>
              <TileRetry />
            </div>
          );
        })()}
      {mode === 'empty' &&
        (() => {
          const e = props as Extract<HomeTileBody, { mode: 'empty' }>;
          return (
            <div className="ch-h-tile__body ch-h-tile__empty">
              <div className="ch-h-tile__outline" aria-hidden="true">
                {e.visual}
              </div>
              <p className="ch-h-tile__empty-line">{e.line}</p>
              <p className="ch-h-tile__empty-sentence">{e.sentence}</p>
              {e.action}
            </div>
          );
        })()}
    </section>
  );
}

/** A grey block where a value goes while the card loads (--ch-bg-subtle). `w` is its width, a CSS length or share. */
export function TileBlock({ w = '100%', h = 22, round = false }: { w?: string; h?: number; round?: boolean }) {
  return <span className={'ch-h-tile__block' + (round ? ' is-round' : '')} style={{ width: w, height: h }} />;
}
