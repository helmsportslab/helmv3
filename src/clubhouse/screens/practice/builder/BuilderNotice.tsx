'use client';

import { AnimatePresence, m, useIsPresent } from 'motion/react';
import { CircleAlert, Info, TriangleAlert, WifiOff, type LucideIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Switch } from '../../../ui/Switch';
import { CH_TOAST_ACTION_MS, chCountdownAt } from '../../../ui/Toast';
import { haptic } from '../../../lib/haptics';
import { chTween } from '../../../lib/motion';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import type { Notice, NoticeAction, NoticeKind } from './call-sheet-model';
import '../../../styles/practice-builder-head.css';

/**
 * The builder's one notice slot (RD-001, States "Notice priority"). `pickNotice()` (call-sheet-model.ts) decides which of the ten notices
 * holds the slot; this draws it and nothing else, so the page never stacks banners. The caller owns the state that feeds `pickNotice` and what
 * each action does; this component owns how a notice looks, how it comes and goes, and the Sending notice's countdown.
 *
 * Props, all of them:
 *  - `notice`: what `pickNotice` returned, or null for an empty slot (the slot then has no height).
 *  - `onAction(id)`: a notice button was pressed: `loadLatest`, `tryAgain`, `reapply`, `discard`, `undo` or `show`. The caller maps each to its
 *    work (Load latest reloads the page's data, Undo cancels the held publish, Show opens the block with the first problem, and so on).
 *  - `holdStartedAt`: `Date.now()` at the moment Publish was tapped, for the Sending notice. The ring drains from there, so a re-render, or
 *    the notice swapping under it, never restarts it. Omitted, the hold is taken to start when the notice first draws.
 *  - `holdMs`: how long the hold runs; `CH_TOAST_ACTION_MS` (10 s, the same Undo window as every toast) by default. It must be the length of the
 *    caller's own timer: this only draws the time, it never commits or cancels anything.
 *  - `tell` and `onTellChange`: the "Tell players what changed" switch of the Edited-since-you-published notice, on by default. Controlled when
 *    `tell` is given, else it keeps its own state (starting on) and still reports each change. Not shown when the notice has no `tellSwitch`.
 *  - `className`: for the page to place the slot.
 *
 * Why it does not wrap `InlineNotice` (ui/Notices.tsx): that one is the danger-only "part of the page didn't load" card with its own Try again
 * (swapped for an offline line while offline), its own bare-card placement and a split title and body. The slot needs four tones, a bold first
 * sentence in one flowing line, up to two actions and the Sending ring, so it reuses the same vocabulary (the `CircleAlert` glyph, `Button`,
 * `Icon`) and not the component.
 *
 * Motion (Motion table): a notice arrives over the base beat, rising from 8px above its place with opacity; it leaves over the quick beat; a
 * higher notice replacing a lower one cross-fades (the old one fades out in the same cell the new one fades into). The height change is
 * never animated: the cell holds the taller of the two while both show, then snaps. Under Reduce Motion every one of those is a 180 ms fade
 * with no transform. First paint never animates. A notice never overlaps the title: it lives in the flow, above it.
 * Haptic: `warning` when Didn't save or the stale notice arrives, nothing for the rest.
 */
export interface BuilderNoticeProps {
  notice: Notice | null;
  onAction: (id: NoticeAction['id']) => void;
  holdStartedAt?: number | null;
  holdMs?: number;
  tell?: boolean;
  onTellChange?: (next: boolean) => void;
  className?: string;
}

const ICON: Partial<Record<NoticeKind, LucideIcon>> = {
  stale: TriangleAlert,
  failed: CircleAlert,
  fix: CircleAlert,
  offline: WifiOff,
  keptMine: Info,
  restored: Info,
  edited: CircleAlert,
  drills: CircleAlert,
  drift: CircleAlert,
};

/** The notices that tell the coach something went wrong with their work: they tick the warning haptic as they arrive (Motion table). */
const WARNS: ReadonlySet<NoticeKind> = new Set<NoticeKind>(['stale', 'failed']);

/**
 * "Sending to 11 players." and the rest: the first sentence leads in the strong weight, as in every picture. It ends at a full stop followed
 * by a capital, so "Eli B. saved changes." keeps its initial in the lead. A one-sentence notice has no lead and reads plain.
 */
export function splitLead(text: string): { lead: string; rest: string } {
  const hit = /^(.+?[.!?])\s+(?=[A-Z“‘"'(])/.exec(text);
  if (!hit) return { lead: '', rest: text };
  return { lead: hit[1]!, rest: text.slice(hit[0].length) };
}

/** Whole seconds left of a hold that began at `startedAt`, ticking while `on`; the number the ring wears and the Reduce Motion Undo reads. */
function useSecondsLeft(startedAt: number, holdMs: number, on: boolean): number {
  const at = () => Math.max(0, Math.ceil((holdMs - (Date.now() - startedAt)) / 1000));
  const [secs, setSecs] = useState(at);
  useEffect(() => {
    if (!on) return;
    const tick = () => setSecs(at());
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
    // `at` closes over the two numbers below; one timer for the hold.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startedAt, holdMs, on]);
  return secs;
}

/** The ring's arc as a dash offset on a 100-long path: 0 is full, 100 is empty (copied from ui/Toast.tsx, which keeps its own private). */
const ringOffset = (shown: number): string => String(Math.round((1 - shown) * 1e4) / 100);

/**
 * The hold's countdown ring: Toast.tsx's markup and approach, drawn from the hold's start instead of a toast clock. The arc empties on Web
 * Animations over what is left of the hold, linear, so the compositor runs it; it starts from `chCountdownAt` so a ring drawn late (the page
 * re-mounted it) stands where it should. The seconds left sit inside it. Hidden from assistive tech: nothing ticks aloud.
 */
function HoldRing({ startedAt, holdMs, seconds }: { startedAt: number; holdMs: number; seconds: number }) {
  const arc = useRef<SVGCircleElement>(null);
  useLayoutEffect(() => {
    const el = arc.current;
    if (!el) return;
    const now = Date.now();
    const shown = Math.round(chCountdownAt({ from: 1, at: startedAt, ms: holdMs }, now) * 1e4) / 1e4;
    el.style.strokeDashoffset = ringOffset(shown);
    const ms = Math.max(0, holdMs - (now - startedAt));
    if (typeof el.animate !== 'function' || ms <= 0) return;
    const run = el.animate([{ strokeDashoffset: ringOffset(shown) }, { strokeDashoffset: '100' }], { duration: ms, easing: 'linear', fill: 'forwards' });
    return () => run.cancel();
  }, [startedAt, holdMs]);
  return (
    <span className="ch-prb-note-ring" aria-hidden="true" data-ch-ring="">
      <svg viewBox="0 0 16 16" focusable="false">
        <circle className="ch-prb-note-ring-bg" cx="8" cy="8" r="6.5" />
        <circle ref={arc} className="ch-prb-note-ring-fg" cx="8" cy="8" r="6.5" pathLength={100} />
      </svg>
      <span className="ch-prb-note-sec ch-num">{seconds}</span>
    </span>
  );
}

function NoticeCard({
  notice,
  onAction,
  holdStartedAt,
  holdMs,
  tell,
  onTellChange,
  reduced,
}: {
  notice: Notice;
  onAction: (id: NoticeAction['id']) => void;
  holdStartedAt: number;
  holdMs: number;
  tell: boolean;
  onTellChange: (next: boolean) => void;
  reduced: boolean;
}) {
  // A notice on its way out takes no input: an Undo pressed twice never acts on a notice that has already gone.
  const present = useIsPresent();
  const counting = !!notice.countdown;
  const seconds = useSecondsLeft(holdStartedAt, holdMs, counting && present);
  const { lead, rest } = splitLead(notice.text);
  const glyph = ICON[notice.kind];
  const stacked = notice.actions.length > 1;
  return (
    <m.div
      className="ch-prb-note-card"
      data-tone={notice.tone}
      data-kind={notice.kind}
      data-stacked={stacked || undefined}
      role={notice.role}
      inert={!present}
      aria-hidden={present ? undefined : true}
      // First paint never animates (AnimatePresence initial={false}). Arriving: 8px above its place and clear, over the base beat.
      // Reduce Motion drops the rise and keeps the fade; leaving is the quick beat either way.
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: chTween('quick', reduced) }}
      transition={chTween('base', reduced)}
    >
      <div className="ch-prb-note-main">
        {counting && !reduced ? <HoldRing startedAt={holdStartedAt} holdMs={holdMs} seconds={seconds} /> : glyph ? <Icon icon={glyph} size={16} className="ch-prb-note-icon" /> : null}
        <p className="ch-prb-note-text">
          {lead && <b className="ch-prb-note-lead">{lead}</b>}
          {lead && ' '}
          {rest}
        </p>
        {notice.actions.length > 0 && (
          <div className="ch-prb-note-acts">
            {notice.actions.map((a) => (
              // Under Reduce Motion there is no ring, so the key counts: "Undo (9)". Its name is that text, which is what is on it.
              <Button data-ctl="CTL-P017-193" key={a.id} variant="secondary" data={{ 'data-ch-notice-action': a.id }} onClick={() => onAction(a.id)}>
                {a.id === 'undo' && counting && reduced ? `${a.label} (${seconds})` : a.label}
              </Button>
            ))}
          </div>
        )}
      </div>
      {notice.tellSwitch && (
        <div className="ch-prb-note-tell">
          <Switch checked={tell} onChange={onTellChange} label="Tell players what changed" />
        </div>
      )}
    </m.div>
  );
}

export function BuilderNotice({ notice, onAction, holdStartedAt, holdMs = CH_TOAST_ACTION_MS, tell, onTellChange, className }: BuilderNoticeProps) {
  const reduced = useChReducedMotion();
  // The hold's start when the caller gave none: the first draw of the Sending notice.
  const fallbackStart = useRef<number | null>(null);
  if (notice?.countdown && fallbackStart.current == null) fallbackStart.current = Date.now();
  if (!notice?.countdown) fallbackStart.current = null;
  const [ownTell, setOwnTell] = useState(true);
  const tellOn = tell ?? ownTell;
  const changeTell = (next: boolean) => {
    setOwnTell(next);
    onTellChange?.(next);
  };
  // The warning haptic as Didn't save or stale takes the slot, once per arrival (not on every re-render of the same notice).
  const kind = notice?.kind ?? null;
  const last = useRef<NoticeKind | null>(null);
  useEffect(() => {
    if (kind && kind !== last.current && WARNS.has(kind)) haptic('warning');
    last.current = kind;
  }, [kind]);
  return (
    <div className={'ch-prb-note-slot' + (className ? ` ${className}` : '')} data-ch="builder-notice">
      <AnimatePresence initial={false}>
        {notice && (
          <NoticeCard
            key={notice.kind}
            notice={notice}
            onAction={onAction}
            holdStartedAt={holdStartedAt ?? fallbackStart.current ?? Date.now()}
            holdMs={holdMs}
            tell={tellOn}
            onTellChange={changeTell}
            reduced={reduced}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
