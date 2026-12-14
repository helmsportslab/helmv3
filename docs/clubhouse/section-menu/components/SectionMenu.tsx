'use client';

/**
 * The phone's section menu (docs/clubhouse/section-menu/SPEC.md): the panel that slides in from the left over the
 * drawn-back page, with the Up next card, four big tiles, the list and More. Draws what menu-data.ts decides; owns only
 * open/close, focus, the swipe-to-close gesture and the arrival marks.
 *
 * Motion: the card cascade and the figure count-up on open are kept by owner decision (2026-12-12) although
 * lib/motion.ts bans routine staggers and count-ups; add them there as named exceptions for this menu when built.
 *
 * Kit reuse: Icon (Lucide at the Clubhouse stroke), Badge (new `menu` tone), DigitRoll (a figure that changes while
 * open), lib/motion.ts for every duration and spring, lib/reduced-motion.ts for the three motion modes, lib/press.ts
 * for the press (the shell's useChPress already covers anchors with .ch-smenu-tile / .ch-smenu-row once they are in
 * PRESSED_TARGET).
 *
 * Proposal: not compiled. Paths are as they would be under src/clubhouse/shell/.
 */
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Icon } from '../ui/Icon';
import { Badge } from '../ui/Badge';
import { DigitRoll } from '../ui/DigitRoll';
import { CH_SHEET, CH_RUBBER_BAND, CH_DUR_MS, CH_EASE_OUT, chBezier } from '../lib/motion';
import { useChMotionMode } from '../lib/reduced-motion';
import { CoachHelmGlyph } from './CoachHelmGlyph';
import type { ChNavItem } from './nav';
import { badgeText, type MenuRow, type MenuTile } from './menu-data';

export interface UpNext {
  href: string;
  eyebrow: string; // "Today · Wed 14 Oct"
  startsAt: number | null; // epoch ms; the pill shows inside 60 minutes
  kind: string; // "Up next · Practice"
  title: string;
  meta: string[]; // one or two lines
  status?: { text: string; attention: boolean } | null; // player RSVP chip
  waits: Array<{ count: number; text: string; href: string }>;
}

const DRAG_SLOP = 6; // px, = --ch-menu-drag-slop
/** Count-up on open (owner decision 2026-12-12; a named exception to lib/motion.ts's count-up ban when built). */
const COUNTUP_START_MS = 120; // = --ch-menu-countup-start
const CASCADE_STEP_MS = 35; // = --ch-menu-cascade-step
const step = (i: number) => ({ '--i': i }) as CSSProperties;

export function SectionMenu({
  open,
  onClose,
  id,
  upNext,
  tiles,
  rows,
  folded,
  icons,
}: {
  open: boolean;
  onClose: () => void;
  id: string;
  upNext: UpNext;
  tiles: MenuTile[];
  rows: MenuRow[];
  folded: MenuRow[];
  icons: Record<string, ChNavItem['icon']>;
}) {
  const mode = useChMotionMode();
  const panel = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const titleId = useId();

  // Focus in on open, back to the button on close; Escape closes.
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      back?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  // The page behind draws back: the shell's canvas carries data-smenu (open / closing / absent).
  useEffect(() => {
    const canvas = document.querySelector<HTMLElement>('.ch-canvas');
    if (!canvas) return;
    if (open) {
      canvas.dataset.smenu = 'open';
      return;
    }
    if (canvas.dataset.smenu !== 'open') return;
    canvas.dataset.smenu = 'closing';
    const t = window.setTimeout(() => delete canvas.dataset.smenu, mode === 'off' ? 0 : CH_DUR_MS.release);
    return () => window.clearTimeout(t);
  }, [open, mode]);

  // Swipe left to close (MOTION.md 2): follow the finger, commit past 25% or 0.4 px/ms, else settle back.
  useEffect(() => {
    const el = panel.current;
    const host = root.current;
    const canvas = document.querySelector<HTMLElement>('.ch-canvas');
    if (!el || !host || !open) return;
    let x0 = 0, y0 = 0, t0 = 0, dx = 0, on = false, decided = false;
    const set = (v: number) => {
      host.style.setProperty('--ch-smenu-dx', `${v}px`);
      canvas?.style.setProperty('--ch-smenu-dx', `${v}px`);
    };
    const down = (e: PointerEvent) => { x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp; dx = 0; on = true; decided = false; };
    const move = (e: PointerEvent) => {
      if (!on) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (!decided) {
        if (Math.abs(my) > DRAG_SLOP) { on = false; return; } // a scroll
        if (mx > -DRAG_SLOP) return;
        decided = true;
        if (mode === 'full') { host.dataset.drag = 'true'; if (canvas) canvas.dataset.smenuDrag = 'true'; }
      }
      dx = mx < 0 ? mx : mx * CH_RUBBER_BAND;
      if (mode === 'full') set(dx);
    };
    const up = (e: PointerEvent) => {
      if (!on || !decided) { on = false; return; }
      on = false;
      const w = el.offsetWidth || 1;
      const v = -dx / Math.max(1, e.timeStamp - t0);
      delete host.dataset.drag;
      if (canvas) delete canvas.dataset.smenuDrag;
      set(0);
      if (-dx / w >= CH_SHEET.commitFraction || v >= CH_SHEET.commitVelocity) onClose();
      // else: removing data-drag lets the CSS transition settle it back (open timing). A spring that carries the
      // finger's velocity (chSpringCurve('settle', { velocity })) is the finish when built, as Bell.tsx does.
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [open, mode, onClose]);

  const glyph = (key: string, size: number) =>
    key === 'coachhelm' ? <CoachHelmGlyph size={size} /> : icons[key] ? <Icon icon={icons[key]} size={size} /> : null;

  return (
    <div ref={root} className="ch-smenu" data-open={open} data-motion={mode} id={id} aria-hidden={!open} inert={!open || undefined}>
      <div ref={panel} className="ch-smenu__panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId} className="ch-sr-only">Sections</h2>
        <div className="ch-smenu__content">
          <UpNextCard next={upNext} onGo={onClose} />

          <div className="ch-smenu-tiles">
            {tiles.map((t, i) => (
              <Link key={t.id} href={t.href} className="ch-smenu-tile ch-smenu-step" style={step(i + 1)} aria-label={t.name} onClick={onClose}>
                <span className="ch-smenu-tile__head">
                  <span className="ch-smenu-tile__well">{glyph(t.id, 21)}</span>
                </span>
                <span className="ch-smenu-tile__label">{t.label}</span>
                <span className="ch-smenu-tile__fig ch-num">
                  {/^\d+(\.\d+)?$/.test(t.figure) ? <Figure text={t.figure} open={open} index={i} motion={mode} /> : t.figure}
                  {t.unit && <small>{t.unit}</small>}
                </span>
                <span className="ch-smenu-tile__line" data-hot={t.hot}>{t.line}</span>
              </Link>
            ))}
          </div>

          <nav className="ch-smenu-list ch-smenu-step" style={step(tiles.length + 1)} aria-label="More sections">
            {[...rows, ...(more ? folded : [])].map((r) => (
              <Link key={r.id} href={r.href} className="ch-smenu-row" aria-label={r.name} onClick={onClose}>
                <span className="ch-smenu-row__well">{glyph(r.id, 17)}</span>
                <span className="ch-smenu-row__label">{r.label}</span>
                <Trail trail={r.trail} />
                <ChevronRight className="ch-smenu-row__chev" size={16} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
              </Link>
            ))}
            {folded.length > 0 && (
              <button type="button" className="ch-smenu-row" aria-expanded={more} onClick={() => setMore((m) => !m)}>
                <span className="ch-smenu-row__label">{more ? 'Less' : 'More'}</span>
                {!more && <span className="ch-smenu-row__when ch-num">{folded.length}</span>}
              </button>
            )}
          </nav>
        </div>
      </div>
    </div>
  );
}

/** Trailing slot: one of badge, dot, when. A badge that arrives while open carries the pop (data-arrived). */
function Trail({ trail }: { trail: MenuRow['trail'] }) {
  const seen = useRef(trail?.kind === 'badge' ? trail.count : 0);
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    if (trail?.kind !== 'badge') return;
    if (trail.count > seen.current) setArrived(true);
    seen.current = trail.count;
  }, [trail]);
  if (!trail) return null;
  if (trail.kind === 'dot') return <span className="ch-smenu-row__dot" aria-hidden="true" />;
  if (trail.kind === 'when') return <span className="ch-smenu-row__when">{trail.text}</span>;
  return (
    <span data-arrived={arrived || undefined} onAnimationEnd={() => setArrived(false)}>
      <Badge tone="menu" decorative>{badgeText(trail.count)}</Badge>
    </span>
  );
}

function UpNextCard({ next, onGo }: { next: UpNext; onGo: () => void }) {
  const left = useCountdown(next.startsAt);
  return (
    <Link href={next.href} className="ch-smenu-next ch-smenu-step" style={step(0)} onClick={onGo}>
      <span className="ch-smenu-next__eyebrow">
        <span>{next.eyebrow}</span>
        {left && <span className="ch-smenu-next__pill ch-num" aria-label={`Starts ${left}`}><span key={left} data-tick="true">{left}</span></span>}
      </span>
      <span className="ch-smenu-next__kind">{next.kind}</span>
      <span className="ch-smenu-next__title">{next.title}</span>
      {next.meta.map((m) => (
        <span key={m} className="ch-smenu-next__meta">{m}</span>
      ))}
      {next.waits.length > 0 && (
        <span className="ch-smenu-next__waits">
          {next.waits.slice(0, 2).map((w) => (
            <span key={w.text} className="ch-smenu-next__chip"><b>{badgeText(w.count)}</b>{w.text}</span>
          ))}
          {next.waits.length > 2 && <span className="ch-smenu-next__chip">+{next.waits.length - 2}</span>}
        </span>
      )}
    </Link>
  );
}

/** "in 4:59" under 10 min, "in 42 min" under an hour, "Now" once started; null otherwise. Ticks each second only under 10 min. */
function useCountdown(startsAt: number | null): string | null {
  const [now, setNow] = useState(() => Date.now());
  const ms = startsAt == null ? Infinity : startsAt - now;
  useEffect(() => {
    if (startsAt == null || ms > 3600e3) return;
    const t = window.setInterval(() => setNow(Date.now()), ms < 600e3 ? 1000 : 30e3);
    return () => window.clearInterval(t);
  }, [startsAt, ms < 600e3]); // eslint-disable-line react-hooks/exhaustive-deps
  if (startsAt == null || ms > 3600e3) return null;
  if (ms <= 0) return 'Now';
  if (ms < 600e3) {
    const s = Math.floor(ms / 1000);
    return `in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  return `in ${Math.ceil(ms / 60e3)} min`;
}

/**
 * A tile's numeric figure. As the menu opens (full motion only) it counts up over the reveal beat on the ease-out
 * curve: whole numbers from 0, decimals from 90% of the value, keeping their decimal places. After that, a change
 * while the menu is open rolls the changed digits with DigitRoll, as the kit does everywhere else.
 */
function Figure({ text, open, index, motion }: { text: string; open: boolean; index: number; motion: 'full' | 'fade' | 'off' }) {
  const value = Number(text);
  const places = text.includes('.') ? text.split('.')[1].length : 0;
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!open || motion !== 'full') return setShown(null);
    const from = places ? value * 0.9 : 0;
    const ease = chBezier(CH_EASE_OUT);
    const delay = COUNTUP_START_MS + index * CASCADE_STEP_MS;
    let raf = 0;
    const t0 = performance.now() + delay;
    setShown(from.toFixed(places));
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / CH_DUR_MS.reveal));
      setShown(p >= 1 ? null : (from + (value - from) * ease(p)).toFixed(places));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- runs per open, not per value change
  if (shown !== null) return <span aria-hidden="true">{shown}</span>;
  return <DigitRoll value={value} point={places > 0} />;
}
