'use client';

/**
 * One tile of the board (RD-003): a section whose title is the one button that opens its workspace. The button's ::after
 * stretches over the whole tile, so a tap anywhere opens it; a control inside a tile (Got it, a task tick, the trip pager,
 * a link) sits above that layer and acts in place. The press (the tile sinks to .97 over 110 ms, back over 280 ms) is drawn
 * from `is-pressed`, set only by a press on the open layer and cancelled by a move of more than 10px (a scroll under the
 * finger), so a press on an inner control never sinks the tile.
 */
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import type { ChHubTab } from '../../../../lib/hub-tabs';
import { BrassSeat } from '../../../../ui/Brass';
import { Icon } from '../../../../ui/Icon';
import { RefreshNotice } from '../../../../ui/RefreshNotice';
import { hubLoadFailed } from '../../next/cards';

export const PRESS_SLOP_PX = 10;

export type OpenTile = (tab: ChHubTab, tile: HTMLElement) => void;

export function Tile({
  index,
  tab,
  title,
  icon,
  aside,
  open,
  className,
  children,
  label,
  chevron = true,
  asideEnd = false,
}: {
  /** Its place in the board's arrival (0 = Recent rounds). */
  index: number;
  tab: ChHubTab;
  title: string;
  /** What the tile holds, in the shared brass seat before its title. */
  icon?: LucideIcon;
  /** The one small grey word or count beside the title. */
  aside?: ReactNode;
  open: OpenTile;
  className?: string;
  children: ReactNode;
  /** What the open button says to a screen reader, when the title alone is not enough. */
  label?: string;
  /** The small chevron at the title row's end: this tile opens a workspace. Off on the pass, whose end holds its pager. */
  chevron?: boolean;
  /** The aside sits at the row's end instead of beside the title (the pass's pager). */
  asideEnd?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const [pressed, setPressed] = useState(false);
  const end = () => {
    down.current = null;
    setPressed(false);
  };
  return (
    <section data-ctl="CTL-P010-114"
      ref={ref}
      className={'ch-sl-tile' + (pressed ? ' is-pressed' : '') + (className ? ` ${className}` : '')}
      data-slips-tile={index}
      data-slips-tab={tab}
      aria-labelledby={`ch-sl-${tab}-t`}
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest('.ch-sl-open')) return;
        down.current = { x: e.clientX, y: e.clientY };
        setPressed(true);
      }}
      onPointerMove={(e) => {
        const d = down.current;
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > PRESS_SLOP_PX) end();
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={end}
    >
      <div className="ch-sl-h">
        {icon ? <BrassSeat icon={icon} size="sm" /> : null}
        <h2 id={`ch-sl-${tab}-t`} className="ch-sl-title">
          <button data-ctl="CTL-P010-115" type="button" className="ch-sl-open" aria-label={label} onClick={() => ref.current && open(tab, ref.current)}>
            {title}
          </button>
        </h2>
        {aside ? <span className={'ch-sl-aside ch-num' + (asideEnd ? ' is-end' : '')}>{aside}</span> : null}
        {chevron ? <Icon icon={ChevronRight} size={18} className="ch-sl-chev" /> : null}
      </div>
      {children}
    </section>
  );
}

/** A tile whose read failed keeps its title and says so; the page's notice carries Try again when two or more failed. */
export function TileFailed({ what, code, covered, warn = false }: { what: string; code: string; covered: boolean; warn?: boolean }) {
  return (
    <div className={'ch-sl-failed' + (warn ? ' is-warn' : '')}>
      <RefreshNotice code={code} title={hubLoadFailed(what)} body="Everything else on this page is up to date." covered={covered} />
    </div>
  );
}
