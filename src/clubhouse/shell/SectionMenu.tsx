'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Bus, CalendarDays, Check, ChevronLeft, ChevronRight, CircleUserRound, Clock, GraduationCap, MapPin, Medal, Search, Target, Trophy, Users, type LucideIcon } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { DigitRoll } from '../ui/DigitRoll';
import { Icon } from '../ui/Icon';
import { formatFixed } from '../lib/format';
import { CH_DUR_MS, CH_EASE_OUT, CH_RUBBER_BAND, CH_SECTION_MENU, CH_SHEET, chBezier } from '../lib/motion';
import { useChMotionMode, type ChMotionMode } from '../lib/reduced-motion';
import { releaseSpeed } from '../lib/sheet-drag';
import { CoachHelmGlyph } from './CoachHelmGlyph';
import { navLinkPrefetch } from './link-prefetch';
import { badgeText, countdownText, type MenuRow, type MenuTile, type MenuUpNext } from './menu-data';
import { openCommandPalette } from './command/palette-open';
import { CH_PHONE_TABS, type ChNavItem } from './nav';
import { SECTION_MENU_ID, useSectionMenu, type ChMenuBack } from './section-menu-state';
import { useSectionSwitch } from './section-switch';
import { useIdleRowsAhead, usePrefetchTabs } from './use-prefetch-tabs';

/** How long a chosen section may take to arrive before the menu closes over the page it left. */
const SWITCH_GIVE_UP_MS = 5000;

/**
 * The phone's section menu (docs/clubhouse/section-menu), the phone's one section switcher (owner, 13 Dec 2026: no flag,
 * the strip is retired): the panel that slides in from the left under the top bar, over the drawn-back page, with the Up
 * next card, four big tiles, the list and More. Draws what section-menu-state.tsx built from menu-data.ts; owns open and
 * close, focus, the swipe to close and the arrival marks, and, taken over from the strip, choosing a section (`go`), the
 * retap to the top (CH-1907) and keeping the sections warm.
 *
 * Motion (MOTION.md): the panel and the page behind ride CSS transitions on --ch-menu-* tokens. The card cascade and the
 * figures rising on open are the named exceptions in lib/motion.ts (CH_SECTION_MENU, owner decision 2026-12-12). Reduce
 * Motion fades only; Animations off is instant. Shut, the panel stays in the document, hidden and inert.
 */
export function SectionMenu() {
  const menu = useSectionMenu();
  const sw = useSectionSwitch();
  const router = useRouter();
  const mode = useChMotionMode();
  const { setOpen, pathname, role } = menu;
  const close = useCallback(() => setOpen(false), [setOpen]);
  const giveUp = useRef(0);
  useEffect(() => () => window.clearTimeout(giveUp.current), []);
  useEffect(() => window.clearTimeout(giveUp.current), [pathname]);

  // The first sections are fetched whole ahead of the tap (P0-2), as the tab bar's and then the strip's were, and so are
  // the last two others visited, for the way back; the rest by an idle sweep. At every width (the frame mounts the menu at
  // every width): the desktop sidebar's first links are the same sections (owner, desktop Safari, 2026-10-16). The
  // switch's sections are already the rebuilt ones for this role and are used as they are (E-3, audit 2026-11-19: a
  // second filter once left Tournaments out).
  const sections = sw?.sections ?? [];
  usePrefetchTabs(
    sections.filter((s) => CH_PHONE_TABS[role].includes(s.id)).map((s) => s.href),
    pathname,
    sections.map((s) => s.href),
  );
  // And the first few rows on each page, while it is idle (row 13).
  useIdleRowsAhead(pathname);

  /**
   * A tile or row was chosen (the strip's choose and retap, ported). A modified click (a new tab) is left to the link.
   * The open section again does what a retapped tab did (CH-1907; MOTION-AND-VISUAL 3.3): pop its pushed screens through
   * history, or scroll its root to the top, smoothly unless Reduce Motion is on. Another section is shown at once (the
   * selection tick, `switching`), the menu closes, and the route change waits a frame, so the close is on the compositor
   * before the new page's commit can hold its first frame (F-0008). RouteFrame puts the section's place back itself, so
   * Next's scroll is off.
   */
  const go = useCallback(
    (e: MouseEvent<HTMLAnchorElement>, item: ChNavItem | undefined) => {
      if (!sw?.enabled || !item) return close();
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return close();
      if (sw.current?.id === item.id) {
        close();
        const level = (window.history.state as { chPhone?: unknown } | null)?.chPhone;
        if (typeof level === 'number' && level > 0) {
          e.preventDefault();
          window.history.go(-level);
          return;
        }
        if ((pathname.replace(/\/$/, '') || '/') !== item.href) return;
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: mode === 'full' ? 'smooth' : 'instant' });
        return;
      }
      // The page is asked for on the tap and the menu stays up over the old one until the new address commits (the
      // provider shuts it on the route change, and the Panel hands the drawn-back page to the new one), so the old page
      // never slides back in between. If the address never moves, the menu gives up and closes (SWITCH_GIVE_UP_MS).
      e.preventDefault();
      sw.choose(item);
      router.push(item.href, { scroll: false });
      window.clearTimeout(giveUp.current);
      giveUp.current = window.setTimeout(() => {
        if ((window.location.pathname.replace(/\/$/, '') || '/') !== item.href) close();
      }, SWITCH_GIVE_UP_MS);
    },
    [sw, close, pathname, mode, router],
  );

  if (!menu.enabled || !menu.model) return null;
  const m = menu.model;
  return (
    <Panel
      open={menu.open}
      onClose={close}
      onGo={go}
      pathname={pathname}
      roots={sections.map((s) => s.href).join(' ')}
      upNext={m.upNext}
      tiles={m.tiles}
      rows={m.rows}
      folded={m.folded}
      items={m.items}
      onAccount={() => sw?.setAccountOpen(true)}
      coach={role === 'coach'}
      back={menu.back}
    />
  );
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
  onGo,
  pathname,
  roots,
  upNext,
  tiles,
  rows,
  folded,
  items,
  onAccount,
  coach,
  back,
}: {
  coach: boolean;
  /** The page's own way back, the first row (useSectionMenuBack). */
  back: ChMenuBack | null;
  open: boolean;
  onClose: () => void;
  /** Opens the account sheet (AccountSheet.tsx) once the menu is closing. */
  onAccount: () => void;
  onGo: (e: MouseEvent<HTMLAnchorElement>, item: ChNavItem | undefined) => void;
  pathname: string;
  /** Every section of the role, Home included: the phone's section roots (lib/section-links.ts). */
  roots: string;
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
    const el = panel.current;
    const first = el?.querySelector<HTMLElement>('.ch-smenu-back button') ?? el?.querySelector<HTMLElement>('.ch-smenu-tile') ?? el?.querySelector<HTMLElement>('a, button');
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

  // A route change while the menu is up swaps #ch-content for the new page's (RouteFrame keys it by route). The new one is
  // marked open before it paints, so it arrives already drawn back under the menu and grows into place as the menu goes,
  // instead of the old page returning and the new one snapping in.
  const openRef = useRef(open);
  openRef.current = open;
  useLayoutEffect(() => {
    if (!openRef.current) return;
    const page = document.getElementById('ch-content');
    if (page && page.dataset.smenu !== 'open') {
      page.dataset.smenuMotion = mode;
      page.dataset.smenu = 'open';
    }
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps -- once per address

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
    let dx = 0;
    /** Time and travel toward closing, for the speed the finger leaves at. */
    let samples: Array<[number, number]> = [];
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
      dx = 0;
      samples = [[e.timeStamp, 0]];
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
      samples.push([e.timeStamp, -dx]);
      if (samples.length > 12) samples.shift();
      if (mode === 'full') set(dx);
    };
    /** The finger is gone: the menu is let go toward its open place. True when there was a drag to let go of. */
    const letGo = () => {
      const was = on && decided;
      on = false;
      if (!was) return false;
      delete host.dataset.drag;
      if (page) delete page.dataset.smenuDrag;
      set(0);
      return true;
    };
    const up = (e: PointerEvent) => {
      if (!letGo()) return;
      const w = el.offsetWidth || 1;
      // The speed of the last stretch (the sheets' rule): a pause before letting go is not a flick, however fast it began.
      const v = releaseSpeed(samples, e.timeStamp);
      if (-dx / w >= CH_SHEET.commitFraction || v >= CH_SHEET.commitVelocity) onClose();
    };
    // The system took the touch (a call, a scroll, the app switcher): nobody let go, so nothing is chosen and the menu stays.
    const cancel = () => void letGo();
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
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('click', ground);
    return () => {
      el.removeEventListener('click', ground);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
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
      data-ch-roots={roots}
    >
      <div ref={panel} className="ch-smenu__panel" role="dialog" aria-label="Sections">
        <div className="ch-smenu__content">
          {back && (
            <div className="ch-smenu-list ch-smenu-back ch-smenu-step" style={step(0)}>
              <button data-ctl="CTL-P001-102"
                type="button"
                className="ch-smenu-row"
                onClick={() => {
                  // The menu shuts first and the page leaves a frame later, so the close is on the compositor before the commit.
                  const leave = back.onBack;
                  onClose();
                  requestAnimationFrame(() => leave());
                }}
              >
                <span className="ch-smenu-row__well">
                  <Icon icon={ChevronLeft} size={17} />
                </span>
                <span className="ch-smenu-row__label">{back.label}</span>
              </button>
            </div>
          )}
          {/* Every screen's way to the search, also where a page's own action has the bar's room (SET-C32). */}
          {coach && (
            <button data-ctl="CTL-P001-096"
              type="button"
              className="ch-smenu-search ch-smenu-step"
              style={step(0)}
              aria-haspopup="dialog"
              onClick={() => {
                onClose();
                openCommandPalette();
              }}
            >
              <Icon icon={Search} size={17} />
              Search Clubhouse
            </button>
          )}
          <UpNextCard next={upNext} pathname={pathname} onGo={onClose} />

          <div className="ch-smenu-tiles">
            {tiles.map((t, i) => (
              <Link
                data-ctl="CTL-P001-059"
                key={t.id}
                href={t.href}
                // The page on screen is never prefetched (MAC-12, link-prefetch.ts); RouteFrame restores the scroll.
                prefetch={navLinkPrefetch(t.href, pathname)}
                scroll={false}
                data-ch-section=""
                className="ch-smenu-tile ch-smenu-step"
                // A tile that opens a section presses in as a key does (owner, 16 Dec 2026): scale and well.
                data-ch-press-scale=".97"
                style={step(i + 1)}
                aria-label={t.name}
                onClick={(e) => onGo(e, items[t.id])}
              >
                <span className="ch-smenu-tile__head">
                  <span className="ch-smenu-tile__well">{glyph(t.id, 21)}</span>
                  <span className="ch-smenu-tile__label">{t.label}</span>
                  <Icon icon={ChevronRight} className="ch-smenu-tile__chev" size={16} stroke={1.5} />
                </span>
                <span className="ch-smenu-tile__fig ch-num" aria-hidden="true">
                  {/^\d+(\.\d+)?$/.test(t.figure) ? <Figure text={t.figure} open={open} index={i} mode={mode} /> : t.figure}
                  {t.unit && <small>{t.unit}</small>}
                </span>
                <span className="ch-smenu-tile__line" data-hot={t.hot} aria-hidden="true">
                  {t.line}
                </span>
                <span className="ch-press-well" aria-hidden="true" />
              </Link>
            ))}
          </div>

          <nav className="ch-smenu-list ch-smenu-step" style={step(tiles.length + 1)} aria-label="More sections">
            {[...rows, ...(more ? folded : [])].map((r) => (
              <Link
                data-ctl="CTL-P001-060"
                key={r.id}
                href={r.href}
                prefetch={navLinkPrefetch(r.href, pathname)}
                scroll={false}
                data-ch-section=""
                className="ch-smenu-row"
                aria-label={r.name}
                onClick={(e) => onGo(e, items[r.id])}
              >
                <span className="ch-smenu-row__well">{glyph(r.id, 17)}</span>
                <span className="ch-smenu-row__label">{r.label}</span>
                <Trail trail={r.trail} />
                <Icon icon={ChevronRight} className="ch-smenu-row__chev" size={16} stroke={1.5} />
              </Link>
            ))}
            {folded.length > 0 && (
              <button data-ctl="CTL-P001-061" type="button" className="ch-smenu-row ch-smenu-row--more" aria-expanded={more} onClick={() => setMore((m) => !m)}>
                <span className="ch-smenu-row__label">{more ? 'Less' : 'More'}</span>
                {!more && <span className="ch-smenu-row__count ch-num">{folded.length}</span>}
              </button>
            )}
            {/* The account sheet (profile, team, settings, sign out): the strip's Account pill opened it, and the menu is
                the phone's one way to every place now (docs/clubhouse/section-menu PLACEMENT, owner 13 Dec 2026). */}
            <button data-ctl="CTL-P001-083"
              type="button"
              className="ch-smenu-row ch-smenu-row--account"
              onClick={() => {
                onClose();
                onAccount();
              }}
            >
              <span className="ch-smenu-row__well">
                <Icon icon={CircleUserRound} size={17} />
              </span>
              <span className="ch-smenu-row__label">Account</span>
              <Icon icon={ChevronRight} className="ch-smenu-row__chev" size={16} stroke={1.5} />
            </button>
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
  if (trail.kind === 'when') return <span className="ch-smenu-row__when ch-num" aria-hidden="true">{trail.text}</span>;
  return (
    <span className="ch-smenu-row__badge" data-arrived={arrived || undefined} onAnimationEnd={() => setArrived(false)}>
      <Badge tone="menu" decorative>
        {badgeText(trail.count)}
      </Badge>
    </span>
  );
}

export function UpNextCard({ next, pathname, onGo }: { next: MenuUpNext; pathname: string; onGo: () => void }) {
  const left = useCountdown(next.startsAt);
  // The first time drawn stands still; only a minute that changes afterwards rolls in. The menu is always in the document,
  // so without this its hidden pill moved every time a page opened.
  const [first, setFirst] = useState(left);
  if (first === null && left !== null) setFirst(left);
  const kindIcon = KIND_ICON[next.kind.replace(/^Up next · /, '')] ?? CalendarDays;
  return (
    // The menu is always in the document, so a card that opens the page on screen (Calendar's fallback) is not prefetched
    // (MAC-12, link-prefetch.ts).
    <Link data-ctl="CTL-P001-062" href={next.href} prefetch={navLinkPrefetch(next.href, pathname)} className="ch-smenu-next ch-smenu-step" style={step(0)} onClick={onGo}>
      <span className="ch-smenu-next__eyebrow">
        <span>{next.eyebrow}</span>
        {left && (
          <span className="ch-smenu-next__pill ch-num" role="img" aria-label={`Starts ${left}`}>
            <span key={left} data-tick={first !== null && left !== first ? 'true' : undefined}>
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
      {/* A full-width card presses in without scaling (CH-1606): the well alone. */}
      <span className="ch-press-well is-deep" aria-hidden="true" />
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
    setShown(formatFixed(from, places));
    const tick = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - t0) / CH_DUR_MS.reveal));
      setShown(p >= 1 ? null : formatFixed(from + (value - from) * ease(p), places));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps -- once per open, not per value change
  return shown;
}
