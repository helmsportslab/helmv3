'use client';

import { AnimatePresence, m } from 'motion/react';
import { Check, ChevronsUpDown, Users } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CountPill } from '../ui/CountPill';
import { BrassSeat } from '../ui/Brass';
import { Icon } from '../ui/Icon';
import { haptic } from '../lib/haptics';
import { chMenuMotion } from '../lib/menu-motion';
import { useChReducedMotion } from '../lib/reduced-motion';
import { useSectionMenu } from './section-menu-state';
import { unreadCount, useOtherTeamsUnread, useTeamSwitch, type ChTeamSwitch } from './team-switch';
import { HelmGlyph } from '../ui/HelmGlyph';

const OPTION = '[role="option"]';

/**
 * Desktop: the Team switcher heads the sidebar in the brand slot (top bar package, docs/clubhouse/top-bar SPEC 1), led by
 * the brass Glyph with the school under the team: a menu button (up-down chevrons) that opens the coach's teams. A listbox in a portal, so the sidebar's scroll never clips it: arrows, Home and End move, Enter or Space
 * picks, Esc closes and focus goes back to the button.
 */
export function TeamSwitch({
  model,
  teamName,
  school = null,
}: {
  model: ChTeamSwitch;
  teamName: string | null;
  /** The school under the team's name, when a read supplies it; no line without it. */
  school?: string | null;
}) {
  const sw = useTeamSwitch(model);
  const reduced = useChReducedMotion();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const unread = useOtherTeamsUnread(open);
  // The team on screen says what it is now, from the reads the search and the phone's menu share.
  const menu = useSectionMenu();
  const { warm } = menu;
  useEffect(() => {
    if (open) warm();
  }, [open, warm]);
  const about = ['roster', 'stats'].flatMap((t) => {
    const tile = menu.model?.tiles.find((x) => x.id === t);
    return !tile || tile.figure === '—' ? [] : [tile.brief ?? `${tile.figure} ${tile.unit ?? ''}`.trim()];
  });
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const current = model.choices.find((c) => c.id === sw.shownId)?.label ?? teamName;

  const close = useCallback((focus = true) => {
    setOpen(false);
    if (focus) btn.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const place = () => {
      const r = btn.current!.getBoundingClientRect();
      const width = Math.min(Math.max(r.width, 224), window.innerWidth - 16);
      setPos({
        left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
        top: r.bottom + 6,
        width,
        maxHeight: Math.max(0, window.innerHeight - r.bottom - 14),
      });
    };
    place();
    const onScroll = (e: Event) => {
      if (list.current && e.target instanceof Node && list.current.contains(e.target)) return;
      close(false);
    };
    window.addEventListener('resize', place);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !btn.current?.contains(t)) close(false);
    };
    document.addEventListener('mousedown', onDown);
    // The team you are on takes focus, so Enter again changes nothing and an arrow goes straight to the other.
    const frame = requestAnimationFrame(() => (list.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? list.current?.querySelector<HTMLElement>(OPTION))?.focus({ preventScroll: true }));
    return () => {
      document.removeEventListener('mousedown', onDown);
      cancelAnimationFrame(frame);
    };
  }, [open, close]);

  const onKey = (e: React.KeyboardEvent) => {
    const els = Array.from(list.current?.querySelectorAll<HTMLElement>(OPTION) ?? []);
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      els[e.key === 'Home' ? 0 : els.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  const choose = (teamId: string) => {
    // CH-1707: a selection tick; nothing more when the switch lands, the error pattern when it fails (useAction).
    haptic('select');
    close();
    sw.pick(teamId);
  };

  return (
    <>
      <button data-ctl="CTL-P001-037"
        ref={btn}
        type="button"
        className="ch-teamswitch"
        // The folded rail's name tip reads it (RailTip.tsx), as it reads a nav row's.
        data-label={current ?? undefined}
        aria-label={`${current ?? 'Your team'}. Switch team`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-busy={sw.pending || undefined}
        data-ch-code="CH-1813"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <HelmGlyph size={30} />
        <span className="ch-teamswitch__name">
          <b>{current ?? 'Choose a team'}</b>
          {school && <small>{school}</small>}
        </span>
        <span className="ch-teamswitch__chev">
          <Icon icon={ChevronsUpDown} size={14} />
        </span>
      </button>
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <m.div
                id={id}
                className="ch-popover ch-tsw"
                data-ui="clubhouse"
                style={{ left: pos?.left ?? -9999, top: pos?.top, width: pos?.width, maxHeight: pos?.maxHeight, transformOrigin: 'top left' }}
                {...chMenuMotion(reduced)}
                onKeyDown={onKey}
              >
                <div className="ch-popover__label" id={`${id}-l`}>
                  Switch team
                </div>
                <div ref={list} role="listbox" aria-labelledby={`${id}-l`}>
                  {model.choices.map((c) => {
                    const on = c.id === sw.shownId;
                    const waiting = on ? undefined : unread[c.id];
                    return (
                      <button data-ctl="CTL-P001-038" key={c.id} type="button" role="option" aria-selected={on} tabIndex={-1} className="ch-tsw__opt" onClick={() => choose(c.id)}>
                        {on ? (
                          <BrassSeat icon={Users} size={28} />
                        ) : (
                          <span className="ch-tsw__ic">
                            <Icon icon={Users} size={15} />
                          </span>
                        )}
                        <span className="ch-tsw__name">
                          {c.label}
                          {on && about.length > 0 && !sw.pending && (
                            <small>
                              {about.map((words, i) => (
                                <span key={words}>{i < about.length - 1 ? `${words} · ` : words}</span>
                              ))}
                            </small>
                          )}
                        </span>
                        {waiting && <CountPill {...unreadCount(waiting)} />}
                        {on && <Icon icon={Check} size={16} className="ch-tsw__tick" />}
                      </button>
                    );
                  })}
                </div>
              </m.div>
            )}
          </AnimatePresence>,
          document.querySelector('.ch-root') ?? document.body,
        )}
    </>
  );
}

/**
 * Phone: the More sheet lists the coach's teams under who they are, the current one ticked. Each is a plain button
 * (the current one is `aria-current`), so the sheet's own focus trap and Tab order already cover it. The sheet closes
 * once a switch lands, so the new team's page is what is on screen; a refused one stays open with its Retry toast.
 */
export function MoreTeamSwitch({ model, onSwitched }: { model: ChTeamSwitch; onSwitched: () => void }) {
  const sw = useTeamSwitch(model, onSwitched);
  // The sheet's rows mount as it opens, so this reads then and not with the page.
  const unread = useOtherTeamsUnread(true);
  const label = useId();
  return (
    <section className="ch-more__team" data-ch-code="CH-1814">
      <h3 className="ch-more__cap" id={label}>
        Team
      </h3>
      <div className="ch-more__list" role="group" aria-labelledby={label} aria-busy={sw.pending || undefined}>
        {model.choices.map((c) => {
          const on = c.id === sw.shownId;
          const waiting = on ? undefined : unread[c.id];
          return (
            <button data-ctl="CTL-P001-039"
              key={c.id}
              type="button"
              className="ch-more__row"
              aria-current={on ? 'true' : undefined}
              onClick={() => {
                if (on) return;
                haptic('select');
                sw.pick(c.id);
              }}
            >
              <span className="ch-more__ic">
                <Icon icon={Users} size={17} />
              </span>
              <span className="ch-more__label">{c.label}</span>
              {waiting && <CountPill {...unreadCount(waiting)} />}
              {on && <Icon icon={Check} size={17} className="ch-more__tick" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}
