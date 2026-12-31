'use client';

import { AlertTriangle, ArrowDown, ArrowUp, GripVertical, Sparkles } from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import type { BlockKind, DrillRef, PlanBlock, PlanLayout, StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { haptic } from '../../../lib/haptics';
import { CH_BUSY, CH_EASE_OUT, CH_FADE_MS, CH_MARKS_MS } from '../../../lib/motion';
import { plural } from '../../../lib/plural';
import { useChMotionMode } from '../../../lib/reduced-motion';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';
import { Spinner } from '../../../ui/Spinner';
import { dayStripLabel, type DaySeg } from '../DayStrip';
import { AddBlock } from './AddBlock';
import type { DayKind, Ghost } from './builder-model';
import {
  barState,
  blockTone,
  clockWithMeridiem,
  crowdedTicks,
  hourTicks,
  lateLines,
  minutesWords,
  rowSub,
  rowTimes,
  type BarState,
  type LateLine,
  type RowProblem,
} from './call-sheet-model';
import { useRowReorder, type RowReorder } from './useRowReorder';
import '../../../styles/practice-builder-sheet.css';

/**
 * The call sheet (RD-001, option A): the whole practice as one document. A card with the session bar on top (what is planned against the
 * practice window), one row per block with its clock time down the left, and Add a block at the end. Presentation only: the page owns the
 * plan, the autosave and what a tap opens; this takes data in and says what the coach did.
 *
 * What it reads (see CallSheetProps): the layout being edited, the practice's start, end and zone, a lookup from a drill to its kind of work
 * (the bar's tone) and to its name, the problems by block (problemsByBlock), CoachHelm's suggestions and its run's state, and the empty
 * state's callbacks. What it says: open a block, add a kind, move a block to an index (drag, Move up and Move down, Alt+Arrow), extend
 * the practice, open Day and time, and keep, swap or skip a suggestion.
 *
 * Everything the coach can do to a row has a keyboard path: Alt+ArrowUp and Alt+ArrowDown move the focused row, and each row holds two
 * buttons, "Move {title} up" and "Move {title} down", that stay out of sight until they take focus. On the phone a row lifts on a
 * 400 ms press; on desktop its grip does at once (useRowReorder).
 */

const FLASH_MS = 1200;
/** Text Size at which a row stacks its time over its name and the hour ticks drop to the start and the end (Large Text Size, I-37). */
const AX_SCALE = 1.6;
const MAX_BLOCKS = 40;
const LETTERS = 'ABCDEF';

const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

/** Whether the phone's Text Size is at the stacking step (the row layout changes there; CSS cannot compare a custom property). */
function useAxType(): boolean {
  const [ax, setAx] = useState(false);
  useLayoutEffect(() => {
    const read = () =>
      setAx((Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ch-type-scale')) || 1) >= AX_SCALE);
    read();
    window.addEventListener('resize', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      window.removeEventListener('resize', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, []);
  return ax;
}

/** True once `on` has held for `ms`; false the moment it stops (a spinner row that does not flash for a fast answer). */
function useAfter(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) {
      setLate(false);
      return;
    }
    const t = window.setTimeout(() => setLate(true), ms);
    return () => window.clearTimeout(t);
  }, [on, ms]);
  return on && late;
}

/** The clocks under the bar that have no room (crowdedTicks), read from the labels as drawn: before paint, and again when the card or Text Size changes. */
function useCrowdedTicks(ticks: ReturnType<typeof hourTicks>) {
  const row = useRef<HTMLDivElement | null>(null);
  const [crowded, setCrowded] = useState<readonly number[]>([]);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const labels = Array.from(el.children) as HTMLElement[];
    const read = () => {
      const next = crowdedTicks(ticks, labels.map((l) => l.offsetWidth), el.offsetWidth);
      setCrowded((old) => (old.join() === next.join() ? old : next));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    for (const box of [el, ...labels]) ro.observe(box);
    return () => ro.disconnect();
  }, [ticks]);
  return { row, crowded };
}

/* ------------------------------------------------------------- session bar */

interface Placed {
  id: string;
  left: number;
  width: number;
}

export interface SessionBarProps {
  bar: BarState;
  /** Where the clock is written under the bar (hourTicks). */
  ticks: ReturnType<typeof hourTicks>;
  /** Names for the stretches that are blocks (id to title): desktop writes the name of every one wide enough. */
  names: ReadonlyMap<string, string>;
  desktop: boolean;
  /** Text Size at the stacking step: the hours between the start and the end drop out. */
  ax: boolean;
}

/**
 * The card's top: the status word ("On time", "15 min open", "20 min over"), when practice ends, the plan drawn to scale, and the clock under it.
 * The track wears the day strip's own tone colours (practice.css .ch-prc-day__bar). Its stretches change by transform only: each is measured
 * before and after a change and slides and stretches from its old place to its new one (scaleX, over the marks beat); a width is never animated.
 * Past the end the plan draws on, a marker stands where practice ends, and what lies beyond it is underlined in warning.
 */
export function SessionBar({ bar, ticks, names, desktop, ax }: SessionBarProps) {
  const mode = useChMotionMode();
  const track = useRef<HTMLDivElement | null>(null);
  const before = useRef(new Map<string, Placed>());
  const [placed, setPlaced] = useState<Placed[]>([]);
  const shown = bar.segs.filter((s) => s.min > 0);
  const key = shown.map((s) => `${s.id}:${s.min}:${s.tone ?? ''}`).join('|');

  const measure = useCallback((): Placed[] => {
    const el = track.current;
    if (!el) return [];
    return Array.from(el.querySelectorAll<HTMLElement>('i[data-seg]')).map((i) => ({
      id: i.dataset.seg!,
      left: i.offsetLeft,
      width: i.offsetWidth,
    }));
  }, []);

  useLayoutEffect(() => {
    const next = measure();
    const el = track.current;
    if (el && mode !== 'off') {
      for (const n of next) {
        const was = before.current.get(n.id);
        if (!was || n.width <= 0 || (Math.abs(was.left - n.left) < 0.5 && Math.abs(was.width - n.width) < 0.5)) continue;
        const seg = Array.from(el.querySelectorAll<HTMLElement>('i[data-seg]')).find((i) => i.dataset.seg === n.id);
        if (!seg?.animate) continue;
        if (mode === 'fade')
          seg.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: CH_FADE_MS,
            easing: `cubic-bezier(${CH_EASE_OUT.join(', ')})`,
          });
        else
          seg.animate(
            [
              {
                transformOrigin: '0 50%',
                transform: `translateX(${was.left - n.left}px) scaleX(${was.width / n.width})`,
              },
              { transformOrigin: '0 50%', transform: 'none' },
            ],
            {
              duration: CH_MARKS_MS,
              easing: `cubic-bezier(${CH_EASE_OUT.join(', ')})`,
            },
          );
      }
    }
    before.current = new Map(next.map((n) => [n.id, n]));
    setPlaced((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    // The stretches are redrawn when `key` changes; `measure` and `mode` only read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // A wider or narrower card moves every stretch without a change in the plan: only the names under the bar need the new numbers.
  useEffect(() => {
    const el = track.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const next = measure();
      before.current = new Map(next.map((n) => [n.id, n]));
      setPlaced((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  const span = bar.windowMin != null && bar.plannedMin > bar.windowMin ? bar.plannedMin : null;
  const markAt = span != null && bar.windowMin != null ? (bar.windowMin / span) * 100 : null;
  const label = dayStripLabel(shown);
  const wide = desktop ? placed.filter((p) => p.width > 80 && names.has(p.id)) : [];
  const edges = useMemo(() => (ax ? ticks.filter((t) => t.edge !== 'mid') : ticks), [ax, ticks]);
  const { row: ticksRow, crowded } = useCrowdedTicks(edges);

  return (
    <div className="ch-prb-card-bar" data-over={bar.tone === 'over' ? '' : undefined}>
      <div className="ch-prb-card-bar__head">
        <span className="ch-prb-card-bar__status ch-num">{bar.status}</span>
        {bar.endsLabel && <span className="ch-prb-card-bar__ends ch-num">{bar.endsLabel}</span>}
      </div>
      <div className="ch-prb-card-bar__wrap">
        <div
          ref={track}
          className="ch-prb-card-track ch-prc-day__bar"
          role="img"
          aria-label={label || 'Nothing planned yet'}
          data-empty={shown.length === 0 ? '' : undefined}
        >
          {shown.map((s: DaySeg) => (
            <i key={s.id} data-seg={s.id} data-tone={s.tone ?? 'plain'} style={{ flexGrow: s.min }} />
          ))}
        </div>
        {markAt != null && (
          <>
            <span className="ch-prb-card-bar__over" style={{ left: `${markAt}%` }} aria-hidden="true" />
            <span className="ch-prb-card-bar__end" style={{ left: `${markAt}%` }} aria-hidden="true" />
          </>
        )}
      </div>
      {edges.length > 0 && (
        <div ref={ticksRow} className="ch-prb-card-ticks ch-num" aria-hidden="true">
          {edges.map((t, i) => (
            <span key={`${t.edge}:${t.at}`} data-edge={t.edge} data-crowded={crowded.includes(i) ? '' : undefined} style={{ left: `${t.at * 100}%` }}>
              {t.label}
            </span>
          ))}
        </div>
      )}
      {wide.length > 0 && (
        <div className="ch-prb-card-names" aria-hidden="true">
          {wide.map((p) => (
            <span key={p.id} style={{ left: p.left, width: p.width }}>
              {names.get(p.id)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- one row */

/** A stations block's lines: an 18px tile with the station's letter in the group's tone, the place in bold, then the drill. */
function StationLines({ block, drillName }: { block: StationsBlock; drillName: (d: DrillRef | null | undefined) => string | null }) {
  if (block.stations.length === 0) return null;
  return (
    <span className="ch-prb-card-stations">
      {block.stations.map((s, i) => {
        const letter = LETTERS[Math.min(i, LETTERS.length - 1)]!;
        const drill = drillName(s.drill);
        return (
          <Fragment key={s.id}>
            <span className="ch-prb-card-station">
              <span className={`ch-prb-card-tile ch-prc-disc g-${letter}`} aria-hidden="true">
                {String.fromCharCode(65 + i)}
              </span>
              <span className="ch-prb-card-station__t">
                <b>{s.place || 'Add a place'}</b>
                {drill ? `, ${drill}` : ''}
              </span>
            </span>{' '}
          </Fragment>
        );
      })}
    </span>
  );
}

export interface CallRowProps {
  block: PlanBlock;
  index: number;
  count: number;
  /** The clock it starts at, with no AM or PM (rowTimes). */
  start: string;
  tone: DayKind;
  drillName: (d: DrillRef | null | undefined) => string | null;
  /** This block's problems, errors first (problemsByBlock). The late-row warning is left out: `late` says it. */
  problems: readonly RowProblem[];
  late?: LateLine | null;
  selected?: boolean;
  /** Shows the 1.2 s highlight from the render that first names this row. */
  flash?: boolean;
  desktop: boolean;
  /** A reorder just landed on this row: under Reduce Motion it fades once. */
  moved?: boolean;
  onOpen: (id: string) => void;
  onMoveBy: (id: string, by: -1 | 1) => void;
  onExtend: (to: Date) => void;
  onOpenTime: () => void;
  reorder: Pick<RowReorder, 'bind' | 'draggingId' | 'shiftOf' | 'justDragged'>;
}

/**
 * One block: its start clock with its length under it, a dot in the bar's tone, the name (two lines, then an ellipsis; the whole name is
 * the button's accessible name), the subline, a stations block's lines, then the problems under it (an icon and words, never colour
 * alone) and the late-row line. The button's accessible name runs name to problems and ends "1 problem" or "N problems".
 */
export function CallRow({
  block,
  index,
  count,
  start,
  tone,
  drillName,
  problems,
  late,
  selected,
  flash,
  desktop,
  moved,
  onOpen,
  onMoveBy,
  onExtend,
  onOpenTime,
  reorder,
}: CallRowProps) {
  const [lit, setLit] = useState(false);
  useEffect(() => {
    if (!flash) return;
    setLit(true);
    const t = window.setTimeout(() => setLit(false), FLASH_MS);
    return () => {
      window.clearTimeout(t);
      setLit(false);
    };
  }, [flash]);

  const title = block.title.trim() || 'Block';
  const sub = rowSub(block, drillName);
  const total = problems.length + (late ? 1 : 0);
  const length = minutesWords(block.len);
  const lifted = reorder.draggingId === block.id;
  const shift = reorder.shiftOf(block.id);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    if (e.target instanceof HTMLElement && /^(input|textarea|select)$/i.test(e.target.tagName)) return;
    e.preventDefault();
    onMoveBy(block.id, e.key === 'ArrowUp' ? -1 : 1);
  };

  return (
    <PresenceRow
      as="li"
      className="ch-prb-card-row"
      data-row-id={block.id}
      data-kind={block.kind}
      data-selected={selected ? '' : undefined}
      data-flash={lit ? '' : undefined}
      data-lifted={lifted ? '' : undefined}
      data-moved={moved ? '' : undefined}
      aria-roledescription="reorderable block"
      onKeyDown={onKeyDown}
      style={{ '--ch-prb-shift': `${shift}px` } as CSSProperties}
    >
      {desktop && (
        <span className="ch-prb-card-grip" aria-hidden="true" {...reorder.bind(block.id, index, 'grip')}>
          <Icon icon={GripVertical} size={16} />
        </span>
      )}
      <button data-ctl="CTL-P017-194"
        type="button"
        className="ch-prb-card-row__main"
        aria-current={selected ? 'true' : undefined}
        onClick={() => {
          if (!reorder.justDragged()) onOpen(block.id);
        }}
        {...(desktop ? {} : reorder.bind(block.id, index, 'press'))}
      >
        <span className="ch-sr-only">{`${start}, ${plain(length)}.`}</span>{' '}
        <span className="ch-prb-card-when" aria-hidden="true">
          <span className="ch-prb-card-when__t ch-num">{start}</span>
          <span className="ch-prb-card-when__l ch-num">{length}</span>
        </span>
        <span className="ch-prb-card-dot" data-tone={tone} aria-hidden="true" />
        <span className="ch-prb-card-body">
          <span className="ch-prb-card-name">{title}</span>{' '}
          {sub && (
            <>
              <span className="ch-prb-card-sub">{sub}</span>{' '}
            </>
          )}
          {block.kind === 'stations' && (
            <>
              <StationLines block={block} drillName={drillName} />{' '}
            </>
          )}
          {problems.map((p) => (
            <Fragment key={`${p.code}:${p.message}`}>
              <span className="ch-prb-card-prob" data-level={p.level} data-ch-code={p.code}>
                <Icon icon={AlertTriangle} size={14} />
                <span>{p.message}</span>
              </span>{' '}
            </Fragment>
          ))}
        </span>
        {total > 0 && (
          <>
            {' '}
            <span className="ch-sr-only">{plural(total, 'problem')}</span>
          </>
        )}
      </button>
      {late && (
        <div className="ch-prb-card-prob ch-prb-card-late" data-level="warning" data-ch-code="CH-17106" data-no-drag="">
          <Icon icon={AlertTriangle} size={14} />
          {/* The line opens Day and time: a key over the whole line, named by the sentence, so the words run on into Extend as text (A_p_many). */}
          <button data-ctl="CTL-P017-195" type="button" className="ch-prb-card-late__t" aria-label={late.text} onClick={onOpenTime} />
          <span>
            <span aria-hidden="true">{late.text}</span>
            {/* The phone's line is the design's words alone (A_p_many); the desk adds the one-tap Extend. */}
            {late.extend && desktop && (
              <>
                {' '}
                <button data-ctl="CTL-P017-196" type="button" className="ch-prb-card-late__x" onClick={() => onExtend(late.extend!.to)}>
                  Extend to {late.extend.label}
                </button>
              </>
            )}
          </span>
        </div>
      )}
      <span className="ch-prb-card-moves" data-no-drag="">
        <button data-ctl="CTL-P017-197"
          type="button"
          className="ch-prb-card-move"
          data-move="up"
          aria-label={`Move ${title} up`}
          aria-disabled={index === 0 || undefined}
          onClick={() => onMoveBy(block.id, -1)}
        >
          <Icon icon={ArrowUp} size={18} />
        </button>
        <button data-ctl="CTL-P017-198"
          type="button"
          className="ch-prb-card-move"
          data-move="down"
          aria-label={`Move ${title} down`}
          aria-disabled={index === count - 1 || undefined}
          onClick={() => onMoveBy(block.id, 1)}
        >
          <Icon icon={ArrowDown} size={18} />
        </button>
      </span>
    </PresenceRow>
  );
}

/* ---------------------------------------------------------------- ghosts */

function GhostRow({
  ghost,
  start,
  drillName,
  canSwap,
  onKeep,
  onSwap,
  onSkip,
}: {
  ghost: Ghost;
  start: string;
  drillName: (d: DrillRef | null | undefined) => string | null;
  canSwap: boolean;
  onKeep: () => void;
  onSwap: () => void;
  onSkip: () => void;
}) {
  const b = ghost.block;
  const title = b.title.trim() || 'Suggestion';
  const sub = rowSub(b, drillName);
  return (
    <PresenceRow as="li" className="ch-prb-card-row ch-prb-card-ghost" data-ghost-id={ghost.id} data-kind={b.kind}>
      <div className="ch-prb-card-row__main" role="group" aria-label={`${title}, suggested`}>
        <span className="ch-prb-card-when" aria-hidden="true">
          <span className="ch-prb-card-when__t ch-num">{start}</span>
          <span className="ch-prb-card-when__l ch-num">{minutesWords(b.len)}</span>
        </span>
        <span className="ch-prb-card-dot" data-tone="ghost" aria-hidden="true" />
        <span className="ch-prb-card-body">
          <span className="ch-prb-card-name">{title}</span>
          {sub && <span className="ch-prb-card-sub">{sub}</span>}
          {b.kind === 'stations' && <StationLines block={b} drillName={drillName} />}
          {ghost.why?.because && (
            <span className="ch-prb-card-sub">
              <b>Because</b> {ghost.why.because}
            </span>
          )}
          <span className="ch-prb-card-ghost__acts">
            <button data-ctl="CTL-P017-199" type="button" className="ch-prb-card-textbtn is-keep" aria-label={`Keep ${title}`} onClick={onKeep}>
              Keep
            </button>
            {canSwap && (
              <button data-ctl="CTL-P017-200" type="button" className="ch-prb-card-textbtn" aria-label={`Swap ${title}`} onClick={onSwap}>
                Swap
              </button>
            )}
            <button data-ctl="CTL-P017-201" type="button" className="ch-prb-card-textbtn" aria-label={`Skip ${title}`} onClick={onSkip}>
              Skip
            </button>
          </span>
        </span>
      </div>
    </PresenceRow>
  );
}

/* ------------------------------------------------------------ the card */

export interface CallSheetProps {
  /** The layout on screen: the dry plan or the rain plan. */
  layout: PlanLayout;
  /** The practice's start, its end (null when the calendar gives none) and the team's time zone. */
  eventStart: Date;
  eventEnd: Date | null;
  zone: string;
  /** A drill's kind of work, which is the tone of its stretch on the bar and of its row's dot. */
  kindOf: (d: DrillRef | null | undefined) => DayKind;
  /** A drill's name, for station lines and a team block's subline; null when it is not in the bank. */
  drillName: (d: DrillRef | null | undefined) => string | null;
  /** problemsByBlock of this layout's check. Problems under `session` are not drawn here. */
  problems: ReadonlyMap<string, readonly RowProblem[]>;
  desktop: boolean;
  /** Desktop: the block open in the inspector. */
  selectedId?: string | null;
  /** Highlights that row for 1.2 s and scrolls it into view (Show on the Fix notice). */
  flashId?: string | null;
  onOpen: (id: string) => void;
  onAdd: (kind: BlockKind) => void;
  /** Move a block to this index in the layout (after the move). The page writes it with moveBlockTo. */
  onMove: (id: string, toIndex: number) => void;
  /** The last late row's button: the practice's end should become this time (opens Day and time with it set; nothing is written). */
  onExtend: (to: Date) => void;
  /** A late row's line: opens Day and time with Ends focused. */
  onOpenTime: () => void;
  /** Off at 40 blocks (the default reads the layout). */
  addDisabled?: boolean;

  /** CoachHelm's suggestions: outlined rows after the plan, not on the bar's total until kept. */
  ghosts?: readonly Ghost[];
  /** The helper's run: drafting (after 150 ms the row shows), or failed (the row says so and offers Try again). */
  helper?: 'idle' | 'running' | 'failed';
  /** Whether a suggestion has other drills to swap to (its Swap button shows only then). Default: yes. */
  canSwap?: (ghostId: string) => boolean;
  onKeepGhost?: (id: string) => void;
  onSwapGhost?: (id: string) => void;
  onSkipGhost?: (id: string) => void;
  onKeepAll?: () => void;
  onRemoveAll?: () => void;
  onRetryHelper?: () => void;

  /** The empty state: "Add a warm-up", "Start from last {weekday}" (only with `repeatFrom`) and the quiet "Or let CoachHelm draft it." link (only with `onDraft`). */
  onAddWarmup?: () => void;
  repeatFrom?: { id: string; title: string; weekday: string } | null;
  onRepeat?: () => void;
  /** The copy is running: the button is busy and does nothing twice. */
  repeating?: boolean;
  onDraft?: () => void;
  /** The Add a block choices are open on arrival (a preview). */
  addOpen?: boolean;
  /** Goes first in the root, above the suggestions strip and the card: the Dry plan and Rain plan control and its note. */
  above?: ReactNode;
}

const NO_GHOSTS: readonly Ghost[] = [];

/**
 * The call sheet's root: any `above` content, the suggestions strip, then the card. The card is not a scroll box (the page scrolls) and the
 * bar scrolls away with it. Rows appear together on first paint; a row inserted later rises in and one removed fades out (ListPresence).
 */
export function CallSheet(props: CallSheetProps) {
  const {
    layout,
    eventStart,
    eventEnd,
    zone,
    kindOf,
    drillName,
    problems,
    desktop,
    selectedId,
    flashId,
    onOpen,
    onAdd,
    onMove,
    onExtend,
    onOpenTime,
  } = props;
  const ghosts = props.ghosts ?? NO_GHOSTS;
  const helper = props.helper ?? 'idle';
  const blocks = layout.blocks;
  const mode = useChMotionMode();
  const ax = useAxType();
  const listRef = useRef<HTMLOListElement | null>(null);
  const [announce, setAnnounce] = useState('');
  const [movedId, setMovedId] = useState<string | null>(null);
  const refocus = useRef<{ id: string; target: 'row' | 'up' | 'down' } | null>(null);

  const ghostBlocks = useMemo(() => ghosts.map((g) => g.block), [ghosts]);
  const bar = useMemo(
    () => barState(layout, eventStart, eventEnd, zone, kindOf, ghostBlocks),
    [layout, eventStart, eventEnd, zone, kindOf, ghostBlocks],
  );
  const times = useMemo(() => rowTimes({ blocks: [...blocks, ...ghostBlocks] }, eventStart, zone), [blocks, ghostBlocks, eventStart, zone]);
  const late = useMemo(() => lateLines(layout, eventStart, eventEnd, zone), [layout, eventStart, eventEnd, zone]);
  const span = bar.windowMin != null ? Math.max(bar.windowMin, bar.plannedMin) : bar.plannedMin;
  const ticks = useMemo(() => hourTicks(eventStart, span, zone), [eventStart, span, zone]);
  const names = useMemo(() => new Map(blocks.map((b) => [b.id, b.title.trim()])), [blocks]);
  const addAt = clockWithMeridiem(+eventStart + bar.plannedMin * 60_000, zone);

  const move = useCallback(
    (id: string, toIndex: number) => {
      const from = blocks.findIndex((b) => b.id === id);
      if (from < 0 || toIndex === from) return;
      const title = blocks[from]!.title.trim() || 'Block';
      setMovedId(id);
      setAnnounce(`${title} moved to ${toIndex + 1} of ${blocks.length}`);
      onMove(id, toIndex);
    },
    [blocks, onMove],
  );
  const reorder = useRowReorder({ listRef, onMove: move });

  const moveBy = useCallback(
    (id: string, by: -1 | 1) => {
      const from = blocks.findIndex((b) => b.id === id);
      const to = from + by;
      if (from < 0 || to < 0 || to >= blocks.length) return;
      haptic('select');
      const active = document.activeElement;
      const which = active instanceof HTMLElement ? active.dataset.move : undefined;
      refocus.current = {
        id,
        target: which === 'up' || which === 'down' ? which : 'row',
      };
      move(id, to);
    },
    [blocks, move],
  );

  // A row the browser moved in the DOM can lose focus; the coach who pressed Alt+Arrow or Move up is still on that control.
  const order = blocks.map((b) => b.id).join('|');
  useLayoutEffect(() => {
    const want = refocus.current;
    refocus.current = null;
    if (!want) return;
    const row = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-row-id]') ?? []).find((r) => r.dataset.rowId === want.id);
    const control =
      want.target === 'row'
        ? row?.querySelector<HTMLElement>('.ch-prb-card-row__main')
        : row?.querySelector<HTMLElement>(`[data-move="${want.target}"]`);
    if (control && document.activeElement !== control) control.focus({ preventScroll: true });
  }, [order]);

  useEffect(() => {
    if (!movedId) return;
    const t = window.setTimeout(() => setMovedId(null), CH_FADE_MS * 2);
    return () => window.clearTimeout(t);
  }, [movedId]);

  // Show: bring the row the Fix notice names into view.
  useEffect(() => {
    if (!flashId) return;
    const row = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-row-id]') ?? []).find((r) => r.dataset.rowId === flashId);
    row?.scrollIntoView?.({
      block: 'center',
      behavior: mode === 'full' ? 'smooth' : 'auto',
    });
  }, [flashId, mode]);

  const empty = blocks.length === 0 && ghosts.length === 0 && helper !== 'running';
  const running = useAfter(helper === 'running', CH_BUSY.delay);
  const addDisabled = props.addDisabled ?? blocks.length >= MAX_BLOCKS;
  const canSwap = props.canSwap ?? (() => true);

  return (
    <div className="ch-prb-card-root" data-desktop={desktop ? '' : undefined}>
      {props.above}
      {ghosts.length > 0 && (
        <div className="ch-prb-card-strip" role="status">
          <Icon icon={Sparkles} size={16} />
          <b>{plural(ghosts.length, 'suggestion')}</b>
          <span className="ch-prb-card-strip__acts">
            <button data-ctl="CTL-P017-202" type="button" className="ch-prb-card-textbtn is-keep" onClick={props.onKeepAll}>
              Keep all
            </button>
            <button data-ctl="CTL-P017-203" type="button" className="ch-prb-card-textbtn" onClick={props.onRemoveAll}>
              Remove all
            </button>
          </span>
        </div>
      )}
      <div
        className="ch-prb-card"
        data-desktop={desktop ? '' : undefined}
        data-stacked={ax ? '' : undefined}
        data-mode={mode}
        data-ch="call-sheet"
      >
        <SessionBar bar={bar} ticks={ticks} names={names} desktop={desktop} ax={ax} />
        {empty ? (
          <EmptyCard
            desktop={desktop}
            onAddWarmup={props.onAddWarmup}
            repeatFrom={props.repeatFrom ?? null}
            onRepeat={props.onRepeat}
            repeating={props.repeating}
            onDraft={props.onDraft}
          />
        ) : (
          <>
            {blocks.length > 0 && (
              <ol
                ref={listRef}
                className="ch-prb-card-rows"
                aria-label="Blocks"
                data-mode={mode}
                data-dragging={reorder.draggingId ? '' : undefined}
                data-dropped={reorder.dropped ? '' : undefined}
              >
                <ListPresence>
                  {blocks.map((b, i) => (
                    <CallRow
                      key={b.id}
                      block={b}
                      index={i}
                      count={blocks.length}
                      start={times[i]?.start ?? ''}
                      tone={blockTone(b, kindOf)}
                      drillName={drillName}
                      problems={(problems.get(b.id) ?? []).filter((p) => p.code !== 'CH-17106')}
                      late={late.get(b.id) ?? null}
                      selected={selectedId === b.id}
                      flash={flashId === b.id}
                      desktop={desktop}
                      moved={movedId === b.id && mode === 'fade'}
                      onOpen={onOpen}
                      onMoveBy={moveBy}
                      onExtend={onExtend}
                      onOpenTime={onOpenTime}
                      reorder={reorder}
                    />
                  ))}
                </ListPresence>
              </ol>
            )}
            {ghosts.length > 0 && (
              <ol className="ch-prb-card-rows ch-prb-card-rows--ghosts" aria-label="Suggestions" data-mode={mode}>
                <ListPresence>
                  {ghosts.map((g, i) => (
                    <GhostRow
                      key={g.id}
                      ghost={g}
                      start={times[blocks.length + i]?.start ?? ''}
                      drillName={drillName}
                      canSwap={canSwap(g.id)}
                      onKeep={() => props.onKeepGhost?.(g.id)}
                      onSwap={() => props.onSwapGhost?.(g.id)}
                      onSkip={() => props.onSkipGhost?.(g.id)}
                    />
                  ))}
                </ListPresence>
              </ol>
            )}
            {running && (
              <div className="ch-prb-card-helper" role="status">
                <Spinner size="sm" />
                <span>CoachHelm is drafting…</span>
              </div>
            )}
            {helper === 'failed' && (
              <div className="ch-prb-card-helper" role="alert">
                <span>CoachHelm couldn’t draft this. Try again.</span>
                <button data-ctl="CTL-P017-204" type="button" className="ch-prb-card-textbtn is-keep" onClick={props.onRetryHelper}>
                  Try again
                </button>
              </div>
            )}
            <AddBlock desktop={desktop} at={addAt} disabled={addDisabled} startOpen={props.addOpen} onAdd={onAdd} />
          </>
        )}
      </div>
      <div className="ch-sr-only" role="status" aria-live="polite">
        {announce}
      </div>
    </div>
  );
}

function EmptyCard({
  desktop,
  onAddWarmup,
  repeatFrom,
  onRepeat,
  repeating,
  onDraft,
}: {
  desktop: boolean;
  onAddWarmup?: () => void;
  repeatFrom: { id: string; title: string; weekday: string } | null;
  onRepeat?: () => void;
  repeating?: boolean;
  onDraft?: () => void;
}) {
  return (
    <div className="ch-prb-card-empty" data-ch="builder-empty">
      <h2 className="ch-prb-card-empty__t">Nothing planned yet</h2>
      <p className="ch-prb-card-empty__p">Start with a warm-up. Times fill in as you add blocks, and the bar shows what’s left.</p>
      <p className="ch-prb-card-empty__hint">Add at least one block before publishing. You can preview the plan first.</p>
      <Button data-ctl="CTL-P017-205" variant="primary" size={desktop ? 'md' : 'lg'} feel="press" className="ch-prb-card-empty__btn" onClick={onAddWarmup}>
        Add a warm-up
      </Button>
      {repeatFrom && (
        <Button data-ctl="CTL-P017-206" variant="secondary" size={desktop ? 'md' : 'lg'} className="ch-prb-card-empty__btn" busy={repeating} onClick={onRepeat}>
          Start from last {repeatFrom.weekday}
        </Button>
      )}
      {/* The phone's empty card is the design's (A_p_empty): its two buttons and nothing more; CoachHelm drafts from More there. */}
      {onDraft && desktop && (
        <button data-ctl="CTL-P017-207" type="button" className="ch-prb-card-link" onClick={onDraft}>
          Or let CoachHelm draft it.
        </button>
      )}
    </div>
  );
}
