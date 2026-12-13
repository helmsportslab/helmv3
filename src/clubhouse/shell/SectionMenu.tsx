'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Bus, CalendarDays, Check, ChevronRight, Clock, GraduationCap, MapPin, Medal, Target, Trophy, Users, type LucideIcon } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { DigitRoll } from '../ui/DigitRoll';
import { Icon } from '../ui/Icon';
import { CH_DUR_MS, CH_EASE_OUT, CH_RUBBER_BAND, CH_SECTION_MENU, CH_SHEET, chBezier } from '../lib/motion';
import { useChMotionMode, type ChMotionMode } from '../lib/reduced-motion';
import { CoachHelmGlyph } from './CoachHelmGlyph';
import { badgeText, countdownText, type MenuRow, type MenuTile, type MenuUpNext } from './menu-data';
import type { ChNavItem } from './nav';
import { SECTION_MENU_ID, useSectionMenu } from './section-menu-state';

/**
 * The phone's section menu (docs/clubhouse/section-menu; behind clubhouse_section_menu): the panel that slides in from
 * the left under the top bar, over the drawn-back page, with the Up next card, four big tiles, the list and More. Draws
 * what section-menu-state.tsx built from menu-data.ts; owns open and close, focus, the swipe to close and the arrival
 * marks.
 *
 * Motion (MOTION.md): the panel and the page behind ride CSS transitions on --ch-menu-* tokens. The card cascade and the
 * figures rising on open are the named exceptions in lib/motion.ts (CH_SECTION_MENU, owner decision 2026-12-12). Reduce
 * Motion fades only; Animations off is instant. Shut, the panel stays in the document, hidden and inert.
 */
export function SectionMenu() {
  const menu = useSectionMenu();
  const { setOpen } = menu;
  const close = useCallback(() => setOpen(false), [setOpen]);
  if (!menu.enabled || !menu.model) return null;
  const m = menu.model;
  return <Panel open={menu.open} onClose={close} upNext={m.upNext} tiles={m.tiles} rows={m.rows} folded={m.folded} items={m.items} />;
}

const step = (i: number) => ({ '--ch-smenu-i': i }) as CSSProperties;

const KIND_ICON: Record<string, LucideIcon> = {
  Practice: Target,
  Qualifier: Trophy,
  'Tournament round': Medal,
  'Team meeting': Users,
  Travel: Bus,
  Class: GraduationCap,
};

function Panel({
  open,
  onClose,
  upNext,
  tiles,
  rows,
  folded,
  items,
}: {
  open: boolean;
  onClose: () => void;
  upNext: MenuUpNext;
  tiles: MenuTile[];
  rows: MenuRow[];
  folded: MenuRow[];
  items: Record<string, ChNavItem>;
}) {
  const mode = useChMotionMode();
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);

  // Focus to the first tile on open, back to the menu button on close; Escape closes (SPEC 5).
  useEffect(() => {
    if (!open) return;
    const first = panel.current?.querySelector<HTMLElement>('.ch-smenu-tile') ?? panel.current?.querySelector<HTMLElement>('a, button');
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.querySelector<HTMLElement>('.ch-menubtn')?.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  // The page behind draws back (the PhoneUnderlay idea, mirrored): the route's frame carries data-smenu while the menu is
  // open and while it closes, so the top bar stays where it is.
  useEffect(() => {
    const page = document.getElementById('ch-content');
    if (!page) return;
    page.dataset.smenuMotion = mode;
    if (open) {
      page.dataset.smenu = 'open';
      return;
    }
    if (page.dataset.smenu !== 'open') return;
    page.dataset.smenu = 'closing';
    const t = window.setTimeout(() => {
      if (page.dataset.smenu === 'closing') delete page.dataset.smenu;
    }, mode === 'off' ? 0 : CH_DUR_MS.release);
    return () => window.clearTimeout(t);
  }, [open, mode]);

  // Swipe left to close (MOTION.md 2): follow the finger, commit past 25% of the width or 0.4 px/ms, else settle back.
  useEffect(() => {
    const el = panel.current;
    const host = root.current;
    if (!el || !host || !open) return;
    const page = document.getElementById('ch-content');
    const slop = CH_SECTION_MENU.dragSlopPx;
    let x0 = 0;
    let y0 = 0;
    let t0 = 0;
    let dx = 0;
    let on = false;
    let decided = false;
    let dragged = false; // the click that ends a drag is not a tap on the ground
    const set = (v: number) => {
      host.style.setProperty('--ch-smenu-dx', `${v}px`);
      page?.style.setProperty('--ch-smenu-dx', `${v}px`);
    };
    const down = (e: PointerEvent) => {
      x0 = e.clientX;
      y0 = e.clientY;
      t0 = e.timeStamp;
      dx = 0;
      on = true;
      decided = false;
      dragged = false;
    };
    const move = (e: PointerEvent) => {
      if (!on) return;
      const mx = e.clientX - x0;
      const my = e.clientY - y0;
      if (!decided) {
        if (Math.abs(my) > slop) {
          on = false; // a scroll
          return;
        }
        if (mx > -slop) return;
        decided = true;
        dragged = true;
        if (mode === 'full') {
          host.dataset.drag = 'true';
          if (page) page.dataset.smenuDrag = 'true';
        }
      }
      dx = mx < 0 ? mx : mx * CH_RUBBER_BAND;
      if (mode === 'full') set(dx);
    };
    const up = (e: PointerEvent) => {
      if (!on || !decided) {
        on = false;
        return;
      }
      on = false;
      const w = el.offsetWidth || 1;
      const v = -dx / Math.max(1, e.timeStamp - t0);
      delete host.dataset.drag;
      if (page) delete page.dataset.smenuDrag;
      set(0);
      if (-dx / w >= CH_SHEET.commitFraction || v >= CH_SHEET.commitVelocity) onClose();
    };
    // A tap on the panel's own ground (between and around the cards, not on one) closes it, as a tap on the dimmed page
    // edge would (SPEC 5). Pointer only: Escape and the button's X are the keyboard's way out.
    const ground = (e: Event) => {
      if (dragged) {
        dragged = false;
        return;
      }
      if (!(e.target as Element).closest('a, button')) onClose();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', ground);
    return () => {
      el.removeEventListener('click', ground);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [open, mode, onClose]);

  const glyph = (id: string, size: number) =>
    id === 'coachhelm' ? <CoachHelmGlyph size={size} /> : items[id] ? <Icon icon={items[id]!.icon} size={size} /> : null;

  return (
    <div
      ref={root}
      id={SECTION_MENU_ID}
      className="ch-smenu"
      data-open={open}
      data-motion={mode}
      aria-hidden={!open}
      inert={!open || undefined}
    >
      <div ref={panel} className="ch-smenu__panel" role="dialog" aria-label="Sections">
        <div className="ch-smenu__content">
          <UpNextCard next={upNext} onGo={onClose} />

          <div className="ch-smenu-tiles">
            {tiles.map((t, i) => (
              <Link data-ctl="CTL-P001-059" key={t.id} href={t.href} className="ch-smenu-tile ch-smenu-step" style={step(i + 1)} aria-label={t.name} onClick={onClose}>
                <span className="ch-smenu-tile__head">
                  <span className="ch-smenu-tile__well">{glyph(t.id, 21)}</span>
                  <span className="ch-smenu-tile__label">{t.label}</span>
                  <ChevronRight className="ch-smenu-tile__chev" size={16} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
                </span>
                <span className="ch-smenu-tile__fig ch-num" aria-hidden="true">
                  {/^\d+(\.\d+)?$/.test(t.figure) ? <Figure text={t.figure} open={open} index={i} mode={mode} /> : t.figure}
                  {t.unit && <small>{t.unit}</small>}
                </span>
                <span className="ch-smenu-tile__line" data-hot={t.hot} aria-hidden="true">
                  {t.line}
                </span>
              </Link>
            ))}
          </div>

          <nav className="ch-smenu-list ch-smenu-step" style={step(tiles.length + 1)} aria-label="More sections">
            {[...rows, ...(more ? folded : [])].map((r) => (
              <Link data-ctl="CTL-P001-060" key={r.id} href={r.href} className="ch-smenu-row" aria-label={r.name} onClick={onClose}>
                <span className="ch-smenu-row__well">{glyph(r.id, 17)}</span>
                <span className="ch-smenu-row__label">{r.label}</span>
                <Trail trail={r.trail} />
                <ChevronRight className="ch-smenu-row__chev" size={16} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
              </Link>
            ))}
            {folded.length > 0 && (
              <button data-ctl="CTL-P001-061" type="button" className="ch-smenu-row ch-smenu-row--more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
                <span className="ch-smenu-row__label">{more ? 'Less' : 'More'}</span>
                {!more && <span className="ch-smenu-row__count ch-num">{folded.length}</span>}
              </button>
            )}
          </nav>
        </div>
      </div>
    </div>
  );
}

/** A row's trailing slot: one of badge, dot, time. A badge that arrives or grows while open pops in once. */
function Trail({ trail }: { trail: MenuRow['trail'] }) {
  const seen = useRef(trail?.kind === 'badge' ? trail.count : 0);
  const [arrived, setArrived] = useState(false);
  const count = trail?.kind === 'badge' ? trail.count : 0;
  useEffect(() => {
    if (count > seen.current) setArrived(true);
    seen.current = count;
  }, [count]);
  if (!trail) return null;
  if (trail.kind === 'dot') return <span className="ch-smenu-row__dot" aria-hidden="true" />;
  if (trail.kind === 'when') return <span className="ch-smenu-row__when" aria-hidden="true">{trail.text}</span>;
  return (
    <span className="ch-smenu-row__badge" data-arrived={arrived || undefined} onAnimationEnd={() => setArrived(false)}>
      <Badge tone="menu" decorative>
        {badgeText(trail.count)}
      </Badge>
    </span>
  );
}

function UpNextCard({ next, onGo }: { next: MenuUpNext; onGo: () => void }) {
  const left = useCountdown(next.startsAt);
  const kindIcon = KIND_ICON[next.kind.replace(/^Up next · /, '')] ?? CalendarDays;
  return (
    <Link data-ctl="CTL-P001-062" href={next.href} className="ch-smenu-next ch-smenu-step" style={step(0)} onClick={onGo}>
      <span className="ch-smenu-next__eyebrow">
        <span>{next.eyebrow}</span>
        {left && (
          <span className="ch-smenu-next__pill ch-num" aria-label={`Starts ${left}`}>
            <span key={left} data-tick="true">
              {left}
            </span>
          </span>
        )}
      </span>
      <span className="ch-smenu-next__body">
        <span className="ch-smenu-next__well">
          <Icon icon={kindIcon} size={22} />
        </span>
        <span className="ch-smenu-next__text">
          <span className="ch-smenu-next__kind">{next.kind}</span>
          <span className="ch-smenu-next__head">
            <span className="ch-smenu-next__title">{next.title}</span>
            {next.status && (
              <span className="ch-smenu-next__status" data-attention={next.status.attention || undefined}>
                {!next.status.attention && <Icon icon={Check} size={13} />}
                {next.status.text}
              </span>
            )}
          </span>
          {(next.when || next.where) && (
            <span className="ch-smenu-next__meta">
              {next.when && (
                <span>
                  <Icon icon={Clock} size={15} />
                  <span>{next.when}</span>
                </span>
              )}
              {next.where && (
                <span>
                  <Icon icon={next.where.startsWith('Bus') ? Bus : MapPin} size={15} />
                  <span>{next.where}</span>
                </span>
              )}
            </span>
          )}
        </span>
      </span>
      {next.waits.length > 0 && (
        <span className="ch-smenu-next__waits">
          {next.waits.slice(0, 2).map((w) => (
            <span key={w.text} className="ch-smenu-next__chip">
              <b className="ch-num">{badgeText(w.count)}</b>
              {w.text}
            </span>
          ))}
          {next.waits.length > 2 && <span className="ch-smenu-next__chip ch-smenu-next__chip--more">+{next.waits.length - 2}</span>}
        </span>
      )}
    </Link>
  );
}

/** The countdown pill's text, ticking each second under ten minutes and each half minute under an hour. */
function useCountdown(startsAt: number | null): string | null {
  const [now, setNow] = useState(() => Date.now());
  const ms = startsAt == null ? Infinity : startsAt - now;
  const fast = ms < 600e3;
  useEffect(() => {
    if (startsAt == null || ms > 3600e3) return;
    const t = window.setInterval(() => setNow(Date.now()), fast ? 1000 : 30e3);
    return () => window.clearInterval(t);
  }, [startsAt, fast]); // eslint-disable-line react-hooks/exhaustive-deps -- re-arm only when the cadence changes
  return countdownText(startsAt, now);
}

/**
 * A tile's plain-number figure. As the menu opens with full motion it rises to its value over the reveal beat on the
 * ease-out curve, whole numbers from 0 and decimals from 90%, keeping their decimal places: the section menu's named
 * count-up exception (CH_SECTION_MENU, owner decision 2026-12-12). After that, a change while open rolls its digits.
 */
function Figure({ text, open, index, mode }: { text: string; open: boolean; index: number; mode: ChMotionMode }) {
  const shown = useMenuCountUp(text, open && mode === 'full', CH_SECTION_MENU.figureStartMs + index * CH_SECTION_MENU.cascadeStepMs);
  if (shown !== null) return <span>{shown}</span>;
  return <DigitRoll value={text} point={text.includes('.')} still={mode !== 'full'} />;
}

function useMenuCountUp(text: string, run: boolean, delay: number): string | null {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!run) {
      setShown(null);
      return;
    }
    const value = Number(text);
    const places = text.includes('.') ? text.split('.')[1]!.length : 0;
    const from = places ? value * 0.9 : 0;
    const ease = chBezier(CH_EASE_OUT);
    const t0 = performance.now() + delay;
    let raf = 0;
    setShown(from.toFixed(places));
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / CH_DUR_MS.reveal));
      setShown(p >= 1 ? null : (from + (value - from) * ease(p)).toFixed(places));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps -- once per open, not per value change
  return shown;
}
