'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { localDay } from '../../../data/coachhelm-chat-shape';
import { Icon } from '../../../ui/Icon';
import type { ChClock } from '../../../lib/clock-cookie';
import { formatClock, formatWith } from '../../../lib/dates';

/**
 * Option A's chats list (BUILD step 7): the pieces the list adds on top of today's rows, all drawn only when the look is A.
 * The words that match the search are marked, each row says when the chat was last used, and on a touch screen a row slides
 * to Rename and Delete. The "…" menu stays (keyboards, mice and screen readers reach the same two acts through it).
 */

/** The title with the coach's search words marked. No search, or no match: the title as it is. */
export function MarkedTitle({ title, query }: { title: string; query: string }): ReactNode {
  const words = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (words.length === 0) return title;
  const parts = title.split(new RegExp(`(${words.join('|')})`, 'i'));
  if (parts.length === 1) return title;
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="ch-aka-hist__mark">
            {p}
          </mark>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

/** "2:14 PM" for today ("14:14" in 24 hours), the weekday for the six days before, "Dec 4" after that: in the team's zone, like the groups. */
export function whenLabel(iso: string, nowIso: string, timezone: string, clock: ChClock): string {
  const day = localDay(iso, timezone);
  const today = localDay(nowIso, timezone);
  const at = new Date(iso);
  if (day === today) return formatClock(at, timezone, clock);
  const gap = Math.round((Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)) - Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))) / 86_400_000);
  if (gap < 7) return formatWith(at, { timeZone: timezone, weekday: 'short' });
  return formatWith(at, { timeZone: timezone, month: 'short', day: 'numeric' });
}

const OPEN_AT = 144;
const SNAP = 56;

/**
 * A row that slides left under a finger to show Rename and Delete. Touch only: a mouse has the "…" menu. The row follows the
 * finger once the move is mostly sideways, snaps open past 56 pt or closed otherwise, and a tap on the row while it is open
 * closes it instead of opening the chat. Delete stays out of reach while the chat's answer is still on its way.
 */
export function SwipeRow({ children, onRename, onDelete, deleteWaits, label }: { children: ReactNode; onRename?: () => void; onDelete?: () => void; deleteWaits?: boolean; label: string }) {
  const [x, setX] = useState(0);
  const [live, setLive] = useState(false);
  const latest = useRef(0);
  const start = useRef<{ x: number; y: number; from: number; sideways: boolean | null } | null>(null);
  const open = x <= -SNAP;
  if (!onRename && !onDelete) return <>{children}</>;
  const move = (to: number) => {
    latest.current = to;
    setX(to);
  };
  const settle = (to: number) => {
    setLive(false);
    move(to);
  };
  return (
    <div className="ch-aka-swipe" data-open={open ? '' : undefined} data-live={live ? '' : undefined}>
      <div className="ch-aka-swipe__acts" aria-hidden={open ? undefined : true}>
        {onRename && (
          <button data-ctl="CTL-P013-320" type="button" className="ch-aka-swipe__act is-rename" tabIndex={open ? 0 : -1} aria-label={`Rename ${label}`} onClick={() => { settle(0); onRename(); }}>
            <Icon icon={Pencil} size={18} />
            Rename
          </button>
        )}
        {onDelete && (
          <button data-ctl="CTL-P013-321" type="button" className="ch-aka-swipe__act is-delete" tabIndex={open ? 0 : -1} disabled={deleteWaits} aria-label={`Delete ${label}`} onClick={() => { settle(0); onDelete(); }}>
            <Icon icon={Trash2} size={18} />
            Delete
          </button>
        )}
      </div>
      <div data-ctl="CTL-P013-322"
        className="ch-aka-swipe__face"
        style={{ transform: `translateX(${x}px)`, transition: live ? 'none' : undefined }}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') return;
          start.current = { x: e.clientX, y: e.clientY, from: x, sideways: null };
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (s.sideways === null && Math.abs(dx) + Math.abs(dy) > 8) s.sideways = Math.abs(dx) > Math.abs(dy) * 1.5;
          if (!s.sideways) return;
          setLive(true);
          move(Math.max(-OPEN_AT, Math.min(0, s.from + dx)));
        }}
        onPointerUp={() => {
          const s = start.current;
          start.current = null;
          if (s?.sideways) settle(latest.current <= -SNAP ? -OPEN_AT : 0);
        }}
        onPointerCancel={() => {
          start.current = null;
          settle(0);
        }}
        onClickCapture={(e) => {
          // An open row's first tap only closes it.
          if (open) {
            e.preventDefault();
            e.stopPropagation();
            settle(0);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
