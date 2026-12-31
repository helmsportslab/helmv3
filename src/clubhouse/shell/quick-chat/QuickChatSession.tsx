'use client';

import { ArrowUpRight, SquarePen, X } from 'lucide-react';
import { useGolfUserOptional } from '@/contexts/golf-user-context';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCoachHelmChat } from '@/hooks/coachhelm/useCoachHelmChat';
import type { ChatUIMessage } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { chAskToLeave, chLeavesPage } from '../../lib/leave-guard';
import { useChMotionMode } from '../../lib/reduced-motion';
import { chLiveY, sheetSettleHaptic } from '../../lib/sheet-drag';
import { useChPhone } from '../../lib/use-phone';
import { useOverlayScrollLock } from '../../lib/overlay-scroll';
import { CoachMark } from '../../screens/coachhelm/chat/CoachMark';
import { conversationHref } from '../../screens/coachhelm/chat/History';
import { Button, IconButton } from '../../ui/Button';
import { publishedKeyboard } from '../../lib/published-keyboard';
import type { ChAskSheetChat } from '../AskSheet';
import { useQcCtx } from './qc-context';
import { useQcSeam } from './qc-seam';
import { easeHeight } from './composer-grow';
import { DRAG_CLOSE_SHARE, DRAG_FLING, DRAG_REST_MS, DRAG_SLOP_PX } from './qc-timing';
import { QuickChatThread } from './QuickChatThread';
import { readTodayThread } from './earlier-today';
import { usePanelHistory } from './use-panel-history';
import { dragCloses, useQcMotion } from './useQcMotion';

const ASK_HOME = '/golf/dashboard/coachhelm?view=ask';
/** The keyboard's height once it has been seen this session, so the next open arrives with the composer already in place (MO-1-3). */
let knownKeyboard = 0;

/** How far the composer's drawn bottom stands above the keyboard's top edge. */
const KEYBOARD_GAP_PX = 8;

/** An element's bottom edge in viewport coordinates from layout alone: a transform in flight (the composer riding) does not move it. */
function layoutBottom(node: HTMLElement): number {
  let y = 0;
  for (let n: HTMLElement | null = node; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
  return y + node.offsetHeight;
}

/** The room a toast needs under the panel: its own height and the gaps round it. */
const TOAST_ROOM_PX = 84;

/**
 * A toast ("Copied", "Couldn't send") stands over the chat, so it must not stand on the message box and Send. Where the panel leaves
 * no room under it the app's root carries the height to clear, the keyboard included (quick-chat.css); elsewhere the toast keeps its place.
 */
export function liftToasts(panel: HTMLElement, keyboard: number): void {
  const root = panel.closest<HTMLElement>('.ch-root');
  const foot = panel.querySelector<HTMLElement>('.qc__foot');
  if (!root || !foot) return;
  const under = document.documentElement.clientHeight - layoutBottom(panel);
  if (panel.hidden || (under >= TOAST_ROOM_PX && keyboard === 0)) return dropToasts(panel);
  root.style.setProperty('--ch-qc-toast-lift', `${Math.max(0, Math.round(under + foot.offsetHeight + keyboard))}px`);
  root.dataset.qcToast = '';
}
function dropToasts(panel: HTMLElement): void {
  const root = panel.closest<HTMLElement>('.ch-root');
  root?.style.removeProperty('--ch-qc-toast-lift');
  if (root) delete root.dataset.qcToast;
}

/**
 * "Inert others": every sibling of each kept element's ancestors, up to the body, stops taking pointer, key and
 * VoiceOver focus. The page behind stays drawn and alive; only the chat and its key can be reached. A pop-up is left alone: it
 * opens over the chat and has to take a tap (the permission question a first message asks sat here with a dead Allow), and
 * a closed one can't be reached anyway. So are the toasts, which show over the chat and are read aloud from there.
 */
const overTheChat = (el: Element) => el.tagName === 'DIALOG' || el.classList.contains('ch-toasts');
export function inertOthers(keep: readonly Element[]): () => void {
  const changed: HTMLElement[] = [];
  const kept = (el: Element) => keep.some((k) => el === k || el.contains(k));
  for (const k of keep) {
    for (let node: Element | null = k; node && node !== document.body && node.parentElement; node = node.parentElement) {
      for (const sib of node.parentElement.children) {
        if (sib === node || kept(sib) || !(sib instanceof HTMLElement) || sib.inert || overTheChat(sib) || sib.tagName === 'SCRIPT' || sib.tagName === 'STYLE') continue;
        sib.inert = true;
        changed.push(sib);
      }
    }
  }
  return () => {
    for (const el of changed) el.inert = false;
  };
}

/**
 * The quick chat's frame (QUICK-CHAT.md, Moment 1): the popover that opens from the key (96% to whole over 260 ms, S3.5), its scrim, its header, every
 * way of closing it, and what the page behind does meanwhile. The conversation inside is `QuickChatThread`, mounted
 * once on `warm` and never keyed by path: the stream route aborts when its request goes, so a remount per path would
 * end the run (wiring QW1).
 */
export default function QuickChatSession({ open, onClose, looking, pathname, planOn = false, chat = useCoachHelmChat, initialText = '' }: { planOn?: boolean; open: boolean; onClose: () => void; looking: { label: string; playerId: string | null; playerName: string | null }; pathname: string; chat?: ChAskSheetChat; initialText?: string }) {
  const router = useRouter();
  const phone = useChPhone();
  const mode = useChMotionMode();
  const seam = useQcSeam();
  const { keyRef, session, seed } = useQcCtx();
  const panel = useRef<HTMLElement>(null);
  // RD-006 C-7: on a desk the frame is as tall as the fresh start while it is fresh, and takes its full height from the first send.
  const [isFresh, setIsFresh] = useState(true);
  const panelH = useRef(0);
  const wasFresh = useRef(true);
  useLayoutEffect(() => {
    const el = panel.current;
    const changed = wasFresh.current !== isFresh;
    wasFresh.current = isFresh;
    // Only a sheet that is on screen has a height to ease from (a closed one reads 0).
    if (!el || !changed || phone || panelH.current < 1) return;
    easeHeight(el, panelH.current, el.getBoundingClientRect().height, mode !== 'full');
  }, [isFresh, phone, mode]);
  useEffect(() => {
    const el = panel.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      panelH.current = el.getBoundingClientRect().height;
      liftToasts(el, Number.parseFloat(el.style.getPropertyValue('--ch-qc-kb')) || 0);
    });
    ro.observe(el);
    // The message box grows with its words; the toast keeps clear of it.
    const foot = el.querySelector('.qc__foot');
    if (foot) ro.observe(foot);
    return () => {
      ro.disconnect();
      dropToasts(el);
    };
  }, []);
  const scrim = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [shown, setShown] = useState(open);
  const [text, setText] = useState(seed?.text ?? seam?.text ?? initialText);
  // Words handed over by the search palette's Ask CoachHelm row land in the field, ready to send or change.
  const seededAt = useRef(seed?.at ?? 0);
  useEffect(() => {
    if (!seed || seed.at === seededAt.current) return;
    seededAt.current = seed.at;
    setText(seed.text);
  }, [seed]);
  /** The speed the sheet was thrown at (px per ms), for the close that follows it; 0 for every other close. */
  const thrown = useRef(0);
  const motion = useQcMotion(mode);
  /** The close is the app going somewhere (Open in Ask, a receipt's Open): focus and history belong to the destination. */
  const leaving = useRef(false);

  // `ST-9.qc.today.restored`: today's thread, read once when the key is first warmed. The live hook holds it from then on.
  const live = chat === useCoachHelmChat && !seam;
  const [restored, setRestored] = useState<{ id: string; messages: ChatUIMessage[] } | null>(null);
  // Only this team's thread is picked up again (coach audit, 13 Nov 2026); New chat starts over without leaving the panel.
  const teamId = useGolfUserOptional()?.teamId ?? null;
  const [fresh, setFresh] = useState(0);
  const sessionAt = useRef(session);
  sessionAt.current = session;
  useEffect(() => {
    if (!live) return;
    let alive = true;
    void readTodayThread(new Date(), teamId).then((thread) => {
      if (!alive) return;
      // A question asked before the read answered starts its own conversation; the earlier one stays in Ask.
      if (thread && !sessionAt.current?.messages.length && !sessionAt.current?.busy) setRestored(thread);
    });
    return () => {
      alive = false;
    };
  }, [live, teamId]);

  // The panel hangs 6px under the bar on both layouts; it opens from the key's centre.
  const place = useCallback(() => {
    const el = panel.current;
    const key = keyRef.current?.getBoundingClientRect();
    if (!el || !key) return { x: window.innerWidth - 60, y: 60 };
    const top = (phone ? (window.visualViewport?.offsetTop ?? 0) : 0) + key.bottom;
    el.style.setProperty('--ch-qc-top', `${top + 6}px`);
    scrim.current?.style.setProperty('--ch-qc-scrim-top', `${top}px`);
    return { x: key.left + key.width / 2, y: key.top + key.height / 2 };
  }, [keyRef, phone]);

  // MO-1-3: the sheet's frame never changes; the composer rides the keyboard on a transform (the CSS transition on --ch-qc-kb).
  // I-1: the app's own height (`--keyboard-height`) comes first; the visual viewport is the web's signal, and the preview seam stands in for either.
  const ride = useCallback(
    (predicted?: number) => {
      const el = panel.current;
      if (!el) return;
      const native = publishedKeyboard();
      const vv = window.visualViewport;
      let measured = 0;
      if (native > 0) {
        // The keyboard covers the screen's bottom `native` pt. The composer is lifted until its drawn bottom stands 8 pt above the keys.
        // It is measured where it rests, not where the sheet ends: the phone's grab handle and the footer's padding sit below it.
        const composer = el.querySelector<HTMLElement>('.qc__foot .cmp');
        const rest = composer ? layoutBottom(composer) : el.offsetTop + el.offsetHeight;
        // On the web the published height is `clientHeight - vv.height`, so the keys' top is `vv.offsetTop + vv.height` once Safari pans the view.
        const keysTop = document.documentElement.clientHeight - native + (vv?.offsetTop ?? 0);
        measured = Math.max(0, Math.round(rest - (keysTop - KEYBOARD_GAP_PX)));
      } else if (phone && vv) {
        measured = Math.max(0, Math.round(el.offsetTop + el.offsetHeight - (vv.offsetTop + vv.height) + KEYBOARD_GAP_PX));
      }
      const cover = seam?.keyboard ?? (native > 0 ? measured : (predicted ?? (measured > 120 ? measured : 0)));
      if ((native > 0 || predicted === undefined) && measured > 120) knownKeyboard = measured;
      el.style.setProperty('--ch-qc-kb', `${cover}px`);
      liftToasts(el, cover);
    },
    [phone, seam?.keyboard],
  );

  const releaseInert = useRef<(() => void) | null>(null);
  const history = usePanelHistory(open, onClose);
  // F-25 (audit 2026-11-19): on the phone quick chat covers the page as a sheet does, so the page behind it holds still.
  useOverlayScrollLock(phone && open);
  useLayoutEffect(() => {
    if (open) setShown(true);
  }, [open]);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    if (open) {
      el.hidden = false;
      if (scrim.current) scrim.current.hidden = false;
      leaving.current = false;
      const origin = place();
      // The key focused a field of its own inside the tap, so iOS raises the keyboard in this gesture: the composer takes it over.
      const proxy = keyRef.current?.querySelector<HTMLInputElement>('.ch-qc-kbd');
      const summoned = !!proxy && document.activeElement === proxy;
      const fine = !phone && window.matchMedia('(pointer: fine)').matches;
      ride(summoned && knownKeyboard ? knownKeyboard : undefined);
      motion.open(el, scrim.current, origin, () => {
        // MQ-1-8: the page is live through the open and inert from its last frame.
        releaseInert.current?.();
        const wrapper = el.closest('.ch-qcs');
        releaseInert.current = inertOthers([...(wrapper ? [wrapper] : [el]), ...(keyRef.current ? [keyRef.current] : [])]);
      });
      if (fine || summoned) field.current?.focus({ preventScroll: true });
      else el.focus({ preventScroll: true });
    } else if (shown) {
      dropToasts(el);
      releaseInert.current?.();
      releaseInert.current = null;
      motion.close(
        el,
        scrim.current,
        () => {
          el.hidden = true;
          if (scrim.current) scrim.current.hidden = true;
          setShown(false);
        },
        thrown.current,
      );
      thrown.current = 0;
      if (!leaving.current) keyRef.current?.querySelector<HTMLElement>('[data-ch-qc-key]')?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on the toggle
  }, [open, phone]);
  useEffect(() => () => releaseInert.current?.(), []);

  // The sheet's top is set when it opens and never again while it is open (I-4): the keyboard moves the composer, not the frame.
  // Only a change of width (a turned phone, a resized window) places it anew.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !open) return;
    let width = vv.width;
    const fit = () => {
      if (vv.width !== width) {
        width = vv.width;
        place();
      }
      ride();
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, [open, place, ride]);

  // I-1: in the app nothing resizes, so the keyboard's arrival is the property CapacitorProvider writes on the root.
  useEffect(() => {
    if (!open) return;
    let last = publishedKeyboard();
    const watch = new MutationObserver(() => {
      const now = publishedKeyboard();
      if (now === last) return;
      last = now;
      ride();
    });
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    return () => watch.disconnect();
  }, [open, ride]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.tagName === 'INPUT' || t?.closest('[role="menu"], .ch-modal')) return;
      // On a touch screen the open menu leaves the focus in the text box, so its Escape arrives here: it closes the menu, not the chat.
      const menuKey = panel.current?.querySelector<HTMLElement>('[aria-haspopup="menu"][aria-expanded="true"]');
      if (menuKey) {
        menuKey.click();
        return;
      }
      // First Escape leaves a field that has words in it; the next closes (QC-20).
      if (t?.tagName === 'TEXTAREA' && (t as HTMLTextAreaElement).value) {
        panel.current?.focus({ preventScroll: true });
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  /** Close because the app is going somewhere: the destination takes the panel's history entry, so Back returns to the page. */
  const leaveTo = useCallback(
    (href: string) => {
      const go = () => {
        const mine = history.forget();
        leaving.current = true;
        onClose();
        if (mine) router.replace(href);
        else router.push(href);
      };
      // Asked before the panel lets go of its step in the history: "Keep editing" leaves the chat as it was.
      if (chLeavesPage(href)) chAskToLeave(go);
      else go();
    },
    [history, onClose, router],
  );
  const conversationId = session?.conversationId ?? null;
  const toAsk = () => {
    leaveTo(conversationId ? conversationHref(conversationId) : ASK_HOME);
  };

  // Tab stays inside the dialog, with the key as one more stop after the last (AC-QC-PNL-08).
  const onPanelKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab' || !panel.current) return;
    const stops = [...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, a[href], input:not(:disabled), [tabindex="0"]')].filter((el) => el.offsetParent !== null);
    const key = keyRef.current?.querySelector<HTMLElement>('[data-ch-qc-key]');
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last || !key) return;
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === panel.current)) {
      e.preventDefault();
      key.focus();
    } else if (!e.shiftKey && at === last) {
      e.preventDefault();
      key.focus();
    }
  };

  // MO-1-5: the header and the grab bar are the sheet's handles. A drag follows the finger from the grab point, either way.
  // `base` is where the sheet stood as the finger took it: caught on its way back to rest, it goes on from there.
  const drag = useRef<{ id: number; y0: number; base: number; on: boolean; y: number; t: number; v: number } | null>(null);
  const handle = phone
    ? {
        onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
          if ((e.target as HTMLElement).closest('button, a')) return;
          drag.current = { id: e.pointerId, y0: e.clientY, base: 0, on: false, y: e.clientY, t: e.timeStamp, v: 0 };
        },
        onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
          const d = drag.current;
          const el = panel.current;
          if (!d || d.id !== e.pointerId || !el) return;
          const dy = e.clientY - d.y0;
          if (!d.on) {
            if (Math.abs(dy) < DRAG_SLOP_PX) return;
            d.on = true;
            d.y0 += Math.sign(dy) * DRAG_SLOP_PX;
            d.base = chLiveY(el);
            // A pointer the browser no longer has cannot be captured; the drag still follows its moves.
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Not capturable: nothing to do.
            }
          }
          const dt = e.timeStamp - d.t;
          if (dt > 0) d.v = (e.clientY - d.y) / dt;
          d.y = e.clientY;
          d.t = e.timeStamp;
          motion.dragTo(el, scrim.current, d.base + e.clientY - d.y0);
        },
        onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
          const d = drag.current;
          const el = panel.current;
          drag.current = null;
          if (!d?.on || !el) return;
          const dy = d.base + e.clientY - d.y0;
          // A finger that rested before it lifted is not a fling: its last speed is stale.
          const v = e.timeStamp - d.t > DRAG_REST_MS ? 0 : d.v;
          if (dragCloses(dy, v, el.offsetHeight, DRAG_CLOSE_SHARE, DRAG_FLING)) {
            // Thrown, the close starts at the finger's speed instead of at rest.
            thrown.current = Math.sign(v) === Math.sign(dy) ? Math.abs(v) : 0;
            sheetSettleHaptic();
            onClose();
          } else motion.dragBack(el, scrim.current, dy, v);
        },
        onPointerCancel: () => {
          const d = drag.current;
          drag.current = null;
          if (d?.on && panel.current) motion.dragBack(panel.current, scrim.current, d.base + d.y - d.y0, 0);
        },
      }
    : {};

  return (
    <div className={'ch-qcs' + (phone ? ' is-phone' : ' is-desk') + (mode !== 'full' ? ' is-reduce' : '')}>
      <div data-ctl="CTL-P001-045" ref={scrim} className="scrim" hidden={!shown} onClick={onClose} aria-hidden="true" />
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the dialog keeps Tab inside itself (AC-QC-PNL-08) */}
      <section id="ch-qc-panel" data-fw-keyboard-aware="" data-fresh={isFresh ? '' : undefined} ref={panel} className="qc ch-ask ch-ask-a" role="dialog" aria-modal="true" aria-label="CoachHelm" tabIndex={-1} hidden={!shown} data-ch-qc-panel="" onKeyDown={onPanelKey}>
        <header className="qc__h" data-qc-drag="" {...handle}>
          {/* RD-006 C-1, C-2: the brass wheel, the name, New chat, the way into Ask and Close. The row never changes while a turn runs: the steps draw in the thread, as Ask draws them. */}
          <span className="qc__mark">
            <CoachMark size={28} />
          </span>
          <b className="qc__ttl">CoachHelm</b>
          {/* C-3: always in the row; dimmed and not pressable while the sheet is fresh, live once there is a turn. */}
          <IconButton data-ctl="CTL-P001-046"
            icon={SquarePen}
            label="New chat"
            size="sm"
            className="qc__new"
            disabled={!conversationId}
            onClick={() => {
              setRestored(null);
              setFresh((n) => n + 1);
              setText('');
              requestAnimationFrame(() => field.current?.focus());
            }}
          />
          <Button data-ctl="CTL-P001-047" variant="ghost" size="sm" className="qc__full" rightIcon={ArrowUpRight} aria={{ label: 'Open in Ask' }} onClick={toAsk}>
            <span className="qc__full-l">Open in Ask</span>
          </Button>
          <IconButton data-ctl="CTL-P001-048" icon={X} label="Close" size="sm" className="qc__x" onClick={onClose} />
        </header>
        <div className="qc__sheet">
          <QuickChatThread
            key={restored?.id ?? `fresh-${fresh}`}
            chat={chat}
            conversationId={restored?.id ?? null}
            initialMessages={restored?.messages}
            restored={!!restored}
            open={open}
            onClose={onClose}
            leaveTo={leaveTo}
            looking={looking}
            pathname={pathname}
            planOn={planOn}
            phone={phone}
            mode={mode}
            text={text}
            setText={setText}
            field={field}
            onFresh={setIsFresh}
          />
          {phone && <i className="ch-grab ch-grab--hit" aria-hidden="true" data-qc-drag="" {...handle} />}
        </div>
      </section>
    </div>
  );
}
