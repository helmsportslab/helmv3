import { useId, type ReactNode } from 'react';
import '../styles/tile.css';
import { SkelRows } from './States';
import { BrassSeat, type SeatIcon } from './Brass';

/**
 * Coach Home's card for every other page (30 Dec 2026, "one style"): a white head with the title, one quiet meta or action
 * at its end, corner 16, 20 inside on a desk and 16 on the phone. The page keeps its own layout; `ch-tiles` only sets the
 * gap between cards (16, or 12 on the phone).
 *
 * The card holds its state, so the page never changes shape:
 *   loading  `<TileLoading>`: the real title over bars
 *   failed   `<RefreshNotice>` inside (it sits flush in a card), with the title and what did load still here
 *   empty    `<EmptyState kind="first-run">` inside
 */
export function Tile({
  title,
  meta,
  action,
  level = 2,
  flush = false,
  list = false,
  busy = false,
  code,
  className,
  icon,
  rank,
  tone,
  children,
}: {
  title: ReactNode;
  /** The widget's icon, in a brass seat before the title. */
  icon?: SeatIcon;
  /** `lead` frames the one card that leads the screen; `rim` is the rank under it. Leave both off for the rest. */
  rank?: 'lead' | 'rim';
  /** The feature green, for the one card of a screen that stands on it. Its `StatFigure`s turn brass; it takes a `rank` too. */
  tone?: 'green';
  /** One quiet fact at the head's end: a count, a window. */
  meta?: ReactNode;
  /** One control at the head's end: a link, an icon key, a small switch. */
  action?: ReactNode;
  level?: 2 | 3;
  /** Rows that draw to the card's sides (a table, a pressable list) take the inset themselves. */
  flush?: boolean;
  /** The body is a list whose rows bring their own room: the first one starts right under the head, with no gap. */
  list?: boolean;
  busy?: boolean;
  code?: string;
  className?: string;
  children?: ReactNode;
}) {
  const id = useId();
  const H = level === 3 ? 'h3' : 'h2';
  return (
    <section className={'ch-tile' + (flush ? ' ch-tile--flush' : '') + (list ? ' ch-tile--list' : '') + (rank ? (rank === 'lead' ? ' ch-br-frame' : ' ch-br-rim') : '') + (tone === 'green' ? ' ch-br-green ch-br-tile' : '') + (className ? ` ${className}` : '')} aria-labelledby={id} aria-busy={busy || undefined} data-ch-code={code}>
      <header className="ch-tile__head" role="none">
        {icon && <BrassSeat icon={icon} tone={tone === 'green' ? 'green' : 'wash'} />}
        <H id={id} className="ch-tile__title">
          {title}
        </H>
        {meta != null && <span className="ch-tile__meta ch-num">{meta}</span>}
        {action != null && <div className="ch-tile__act">{action}</div>}
      </header>
      <div className="ch-tile__body">{children}</div>
    </section>
  );
}

/**
 * A card in waiting: its own title, with bars where the words land. `rows` draws list rows; for any other shape pass the
 * bars as children, each the height of the line it stands for (`SkelLine`, or `Skeleton shape="solid"` for a chart: a plain
 * `Skeleton` 56 or taller draws as a card).
 */
export function TileLoading({
  title,
  rows = 3,
  lead,
  trail,
  meta,
  action,
  level,
  flush,
  list,
  code,
  className,
  icon,
  rank,
  tone,
  children,
}: {
  title: ReactNode;
  icon?: SeatIcon;
  rank?: 'lead' | 'rim';
  tone?: 'green';
  /** The loaded card's own: pass the same ones, so its head and its insets never move. */
  meta?: ReactNode;
  action?: ReactNode;
  flush?: boolean;
  list?: boolean;
  code?: string;
  rows?: number;
  /** The rows start with a time or a portrait. */
  lead?: boolean;
  /** The rows end in a figure or a chip. */
  trail?: boolean;
  level?: 2 | 3;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Tile title={title} meta={meta} action={action} level={level} flush={flush} list={list} code={code} className={className} icon={icon} rank={rank} tone={tone} busy>
      {children ?? <SkelRows rows={rows} lead={lead} trail={trail} />}
    </Tile>
  );
}
