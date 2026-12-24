'use client';

import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { UseCoachHelmChatResult } from '@/hooks/coachhelm/useCoachHelmChat';
import { useChPhone } from '../../lib/use-phone';
import { Keys } from '../command/Keys';
import { useCommandDesktop } from '../command/palette-open';
import { isApple, modKey } from '../command/shortcuts';
import { Tooltip } from '../../ui/Tooltip';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { AskSheetContext, lookingAt } from '../AskSheet';
import { useClubhouseRole } from '../context';
import { useCrumbTrail } from '../crumbs';
import '../../styles/quick-chat.css';

const loadSession = () => import('./QuickChatSession');
const QuickChatSession = lazy(loadSession);
import { HelmMark, QcCtx, useQcCtx, type QcRun } from './qc-context';
import { Input } from '../../ui/Input';
import { Spinner } from '../../ui/Spinner';

export { HelmMark, useQcCtx };
export type { QcRun };

const PreviewQuickChat = lazy(() => import('../../preview/PreviewQuickChat'));


export const useQuickChatPresent = (): boolean => useContext(QcCtx) !== null;
/** The run in progress, for Ask to attach to rather than start its own (05 S-PANEL.full). */
export const useQuickChatRun = (): UseCoachHelmChatResult | null => useContext(QcCtx)?.session ?? null;

/**
 * The top-bar Helm key's state. The session (the chat hook) sits in a lazy child mounted once on `warm` and never keyed by path: a remount per path would stop hearing the run, and the page's own chat could not join it (wiring QW1).
 */
export function QuickChatProvider({ plans = false, pathname, search, enabled, children }: { plans?: boolean; pathname: string; search: string; enabled: boolean; children: ReactNode }) {
  // Preview only: `?qc=<state>` opens the panel at that state with the design page's fixture (QC0).
  const previewState = pathname.startsWith('/clubhouse-preview') || process.env.NODE_ENV !== 'production' ? new URLSearchParams(search).get('qc') : null;
  // `&qcopen=0` starts a preview state with the panel closed, so the pour can be driven from the key.
  const initialOpen = !!previewState && previewState !== 'closed' && previewState !== 'live' && previewState !== 'live-work' && new URLSearchParams(search).get('qcopen') !== '0';
  const role = useClubhouseRole();
  const on = enabled && role === 'coach';
  const onCoachHelm = pathname === '/golf/dashboard/coachhelm' || pathname.startsWith('/golf/dashboard/coachhelm/');
  const trail = useCrumbTrail();
  const looking = lookingAt(pathname, search, trail);
  const [open, setOpen] = useState(initialOpen);
  // A new page closes it, so "Looking at" can't change under a task in progress (MOB-QC-10).
  const pathnameAt = useRef(pathname);
  useEffect(() => {
    if (pathnameAt.current !== pathname) setOpen(false);
    pathnameAt.current = pathname;
  }, [pathname]);
  const [loaded, setLoaded] = useState(!!previewState);
  const [run, setRun] = useState<QcRun>({ state: 'idle', label: '' });
  const [flag, setFlag] = useState(false);
  const [session, setSession] = useState<UseCoachHelmChatResult | null>(null);
  const keyRef = useRef<HTMLSpanElement | null>(null);
  const warm = useCallback(() => setLoaded(true), []);
  const [seed, setSeed] = useState<{ text: string; at: number } | null>(null);
  const ask = useCallback((text: string) => {
    setLoaded(true);
    setSeed({ text, at: Date.now() });
    setOpen(true);
  }, []);
  const toggle = useCallback(() => {
    setLoaded(true);
    setOpen((v) => !v);
  }, []);

  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      // Chrome autofill and password managers send a plain Event('keydown') with no `key`: not a press of J.
      if (typeof e.key !== 'string' || e.key.toLowerCase() !== 'j' || !(e.metaKey || e.ctrlKey)) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (typing && !t?.closest('.ch-qcs')) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [on, toggle]);

  useEffect(() => {
    if (open) setFlag(false);
  }, [open]);

  const value = useMemo(() => ({ pathname, on: on && !onCoachHelm, open, setOpen, toggle, warm, run, setRun, flag, setFlag, keyRef, session, setSession, ask, seed }), [pathname, on, onCoachHelm, open, toggle, warm, run, flag, session, ask, seed]);
  const legacy = useMemo(() => ({ open, setOpen, warm, available: on && !onCoachHelm }), [open, warm, on, onCoachHelm]);
  return (
    <QcCtx.Provider value={value}>
      <AskSheetContext.Provider value={legacy}>
        {children}
        {on && loaded && (
          <Suspense fallback={null}>
            {previewState ? (
              <PreviewQuickChat state={previewState} open={open} onClose={() => setOpen(false)} looking={looking} pathname={pathname} />
            ) : (
              <QuickChatSession open={open && !onCoachHelm} onClose={() => setOpen(false)} looking={looking} pathname={pathname} planOn={plans} />
            )}
          </Suspense>
        )}
      </AskSheetContext.Provider>
    </QcCtx.Provider>
  );
}



/**
 * The key in the bar's 44pt slot, and the live pill that grows from it while a task runs with the panel closed. Hidden on CoachHelm, as today's key is.
 * It says what it is (owner, 2026-11-05: a wheel alone and a shortcut were no way in): its name beside the mark on a tab root and on a wide desk, with the
 * chord on the desk. A pushed page's bar, a narrow desk and a very narrow phone keep the design's plain 44pt mark.
 */
export function HelmKey() {
  const c = useContext(QcCtx);
  const phone = useChPhone();
  const reduced = useChReducedMotion();
  const desktop = useCommandDesktop();
  if (!c?.on) return null;
  const { open, toggle, warm, run, flag, keyRef, session } = c;
  const live = !open && run.state !== 'idle';
  return (
    <span className={'ch-qck keyslot' + (phone ? ' is-phone' : ' is-desk') + (reduced ? ' is-reduce' : '')} ref={keyRef}>
      <Tooltip shortcut={[modKey(true), 'J']}>
      <button data-ctl="CTL-P001-043"
        type="button"
        className={'hkey' + (open ? ' is-on' : '') + (open && run.state === 'work' ? ' is-working' : '') + (flag ? ' has-flag' : '')}
        aria-haspopup="dialog"
        aria-expanded={open}
        // F-0015: the panel (QuickChatSession's #ch-qc-panel) is in the page only once it opens.
        aria-controls={open ? 'ch-qc-panel' : undefined}
        data-ch-qc-key=""
        data-ch-press=""
        style={live ? { visibility: 'hidden' } : undefined}
        onPointerEnter={warm}
        onFocus={warm}
        onPointerDown={warm}
        onClick={() => {
          // MO-1-3: opening on the empty start, the phone's keyboard rises in this gesture: iOS only raises it for a focus made
          // inside the tap, and the composer may not be mounted yet, so a field the key owns takes it and hands it on.
          if (phone && !open && !session?.messages.length) keyRef.current?.querySelector<HTMLInputElement>('.ch-qc-kbd')?.focus({ preventScroll: true });
          toggle();
        }}
      >
        <span className="hkey__disc" />
        <HelmMark className="hkey__mark" />
        {/* F-0011 (WCAG 2.5.3): named by its word, not an aria-label the ⌘J caps beside it disagreed with. The word is drawn
            only on a tab root and a wide desk, so the name is its own hidden copy and the drawn one stays out of it. */}
        <span className="ch-sr-only">CoachHelm</span>
        <span className="hkey__label" aria-hidden="true">
          CoachHelm
        </span>
        {desktop && <Keys keys={[modKey(isApple(navigator)), 'J']} className="ch-cmd-keys ch-qc-keys" />}
        <span className="hkey__flag" />
      </button>
      </Tooltip>
      {phone && <Input kind="message" className="ch-qc-kbd" tabIndex={-1} aria-hidden="true" />}
      {live && (
        <button data-ctl="CTL-P001-044" type="button" className="live" aria-live="polite" onClick={toggle}>
          <span className="live__ic">
            {run.state === 'work' && <Spinner tone="current" />}
            {run.state === 'wait' && <span className="live__dot" />}
            {run.state === 'failed' && <span className="live__dot is-failed" />}
            {run.state === 'done' && (
              <span className="live__ok">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 13l4 4L19 7" />
                </svg>
              </span>
            )}
          </span>
          <span className="live__l" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {run.label}
          </span>
        </button>
      )}
    </span>
  );
}
