'use client';

import { Command, useCommandState } from 'cmdk';
import { AtSign, CalendarDays, ChartColumn, Plus } from 'lucide-react';
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode, type RefObject } from 'react';
import {
  ASK_RANGES,
  insertMention,
  matchPlayers,
  mentionQuery,
  withRangeClause,
  type ChAskPlayer,
  type ChAskRange,
} from '../../../data/coachhelm-chat-shape';
import { ASK_STATS, matchStats } from '../../../data/coachhelm-mentions';
import { matchSlash, slashQuery, type ChAskSlash } from '../../../data/coachhelm-slash';
import { publishedKeyboard } from '../../../lib/published-keyboard';
import { translateYOf } from './use-keyboard-ride';
import { markTall } from '../../../lib/field-lines';
import { haptic } from '../../../lib/haptics';
import { isOffline } from '../../../lib/use-action';
import { AskOfflineQueue } from './offline-queue';
import { AskPlusMenu } from './PlusMenu';
import { Avatar } from '../../../ui/Avatar';
import { AddSheet, focusBoxOnceClosed, MentionSheet, RangeSheet } from './AskSheets';
import { Icon } from '../../../ui/Icon';
import { Menu } from '../../../ui/Menu';
import { NativeGlass } from '../../../ui/NativeGlass';
import { useToast } from '../../../ui/Toast';
import { Tooltip } from '../../../ui/Tooltip';
import { useAskDraft } from './drafts';
import { Textarea } from '../../../ui/Input';
import { AskSend, AskStop } from './ask-icons';

/** The text box grows with its text and stops here; past it the box scrolls (a taller one hides the answer it is about). */
const MAX_HEIGHT = 168;

/** The keys the text box hands to the open picker; cmdk's own navigation, wrap-around, scrolling and pick then run. */
const PICKER_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Enter', 'Tab']);

/** A real pointer implies a real keyboard, and only a real keyboard has the Shift+Enter this composer's Enter depends on. */
function useFinePointer(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia('(pointer: fine)');
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    () => window.matchMedia('(pointer: fine)').matches,
    () => false,
  );
}

type PickerIds = { list?: string; active?: string };

/**
 * The picker's listbox and highlighted row, so the text box can point at them (cmdk sets both ids itself). The row is read
 * from the list once a selection has rendered: cmdk's own `selectedItemId` misses the first row it highlights on mount.
 */
function PickerIdsProbe({ list, onIds }: { list: RefObject<HTMLDivElement | null>; onIds: (ids: PickerIds) => void }) {
  const selected = useCommandState((s) => s.value);
  useLayoutEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[cmdk-item][aria-selected="true"]');
    onIds({ list: list.current?.id, active: row?.id });
  }, [selected, list, onIds]);
  return null;
}

/**
 * Offline, a send is refused before anything is sent: the shell's error toast (CH-1903) and an error haptic, and the text
 * stays where it is (CH-13920). Returns true when it refused. A question from a pill, a finding or a shortcut goes
 * through the same gate, so nothing half-sends.
 */
export function useRefuseOffline(): () => boolean {
  const toast = useToast();
  return useCallback(() => {
    if (!isOffline()) return false;
    haptic('warning');
    toast({ tone: 'error', title: 'Couldn’t send: you’re offline', body: 'Reconnect, then try again. Nothing was sent.', code: 'CH-1903' });
    return true;
  }, [toast]);
}

export interface AskComposerProps {
  /** The box is riding the keyboard (use-keyboard-ride.ts): a list that is not up yet waits until it stops. */
  riding?: boolean;
  /** Ask v2's scope chips (E-COMP): what the next answer will read, from the words so far. None: no chips. */
  scopeOf?: (text: string) => string[];
  /** On a phone, the same words for the page's "Reading" line as they change; null while the box is empty. */
  onScope?: (scope: string | null) => void;
  /** Ask v2's `/` list (ask 05). A pick fills the box. */
  slash?: readonly ChAskSlash[];
  /** `hero`: the new chat's big box with its Players and date chips. `dock`: the one-line box at the foot of a thread. */
  variant: 'hero' | 'dock';
  phone: boolean;
  players: ChAskPlayer[];
  /** Ask v2's home line, one line on a phone (E-HOME). */
  hint?: string;
  /** The same line once a chat is under way. */
  followHint?: string;
  /** A task card waits for the coach. The box stays open (a new question sets the card aside) and its hint says so. */
  waiting?: boolean;
  /** A reply is on its way: Send becomes Stop. */
  busy: boolean;
  /** The last send failed: its text comes back into the box (once, and only into an empty box). */
  failed: boolean;
  /** An action card is waiting for Confirm or Cancel: a new question can't go over it (PR #2105 fixes that on the server). */
  blocked: boolean;
  /** A player out of Ask: the box stays, says why and takes nothing (E-OUT). */
  paused?: string;
  onSend: (text: string) => void;
  onStop: () => void;
  autoFocus?: boolean;
  /** A new chat (no messages yet): the box invites a first question, whatever its shape (the phone's new chat is the one-row box). */
  fresh?: boolean;
  /** "Ask about this" from another page (`?q=`): the question waits in the box, unsent. */
  seed?: string | null;
  /** Who and which chat the unsent text belongs to ("coach:chat"), so it comes back when the coach returns to this page; none, none kept. */
  draftKey?: string | null;
  /**
   * Whether `players` is the team's roster. The shell's Ask sheet loads none, so it passes false: its picker offers the
   * stats alone, never a "No active players" that is not true of the team.
   */
  roster?: boolean;
  /** The home's questions (AskQuestions): shown while the box is tapped and empty. A phone draws them over the bar, a desk inside the box. */
  ideas?: ReactNode;
}

/** Space kept between the picker and the edge that would cut it off. */
const PICK_EDGE = 8;
/** The gap between the box and the picker (`.ch-ask-pick`'s `calc(100% + 8px)`). */
const PICK_GAP = 8;
/**
 * The room the picker needs under the desktop's new-chat box to open there (about five rows). With less, it opens above
 * when that side has more: the box sits low on its page now, and the list had 80px for 23 rows (owner's preview, 11 Nov 2026).
 */
const PICK_MIN_BELOW = 240;

/**
 * Where the picker opens and how tall it may be there: from the box to the nearest edge that would clip it. That edge is
 * the closest ancestor that clips its overflow (the Ask sheet's panel, a page's scroller) or the visible viewport (the
 * phone's keyboard); the CSS caps take the smaller of this and their own height. `preferBelow` (the desktop's new-chat
 * box) opens below while it has PICK_MIN_BELOW, else on the roomier side. Remeasured on a resize or the keyboard moving:
 * in the iOS app the keyboard never resizes the web view or its visible area, only the page that makes room for it, so the
 * box and everything around it are watched too (EAR-C19), and so are `--keyboard-height` and `body.keyboard-open`: a growing
 * keyboard is measured at once, a leaving one when the ride ends. On the phone the edge above is the title bar, and a ride's
 * transform is taken off, so the box is measured where it rests (RD-007 fix 1).
 */
function usePickerRoom(anchor: RefObject<HTMLElement | null>, open: boolean, preferBelow: boolean, phone: boolean, riding: boolean): { room: number | null; below: boolean } {
  const [fit, setFit] = useState<{ room: number; below: boolean } | null>(null);
  const ridingNow = useRef(riding);
  ridingNow.current = riding;
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const el = anchor.current;
      if (!el) return;
      const box = el.getBoundingClientRect();
      const dock = el.closest('.ch-ask-dock');
      const lift = dock ? translateYOf(dock) : 0;
      const r = { top: box.top - lift, bottom: box.bottom - lift };
      const vv = window.visualViewport;
      let top = vv ? vv.offsetTop : 0;
      let bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (!/(hidden|clip|auto|scroll)/.test(`${s.overflow} ${s.overflowY}`)) continue;
        const pr = p.getBoundingClientRect();
        top = Math.max(top, pr.top);
        bottom = Math.min(bottom, pr.bottom);
      }
      const bar = phone ? document.querySelector('.ch-topbar') : null;
      if (bar) top = Math.max(top, bar.getBoundingClientRect().bottom);
      const under = Math.max(0, Math.floor(bottom - r.bottom - PICK_GAP - PICK_EDGE));
      const over = Math.max(0, Math.floor(r.top - top - PICK_GAP - PICK_EDGE));
      const below = preferBelow && (under >= PICK_MIN_BELOW || under >= over);
      setFit((was) => (was && was.room === (below ? under : over) && was.below === below ? was : { room: below ? under : over, below }));
    };
    if (!ridingNow.current) measure();
    let keyboard = publishedKeyboard();
    let frame = 0;
    let landing = false;
    const moved = () => {
      const next = publishedKeyboard();
      const grew = next >= keyboard;
      keyboard = next;
      cancelAnimationFrame(frame);
      landing = !grew;
      if (grew) measure();
      // A leaving keyboard is measured once the box has landed; with no ride (none starts) that is the next frame.
      else
        frame = requestAnimationFrame(() => {
          if (ridingNow.current) return;
          landing = false;
          measure();
        });
    };
    const watch = new MutationObserver(moved);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    watch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    // iOS pans the viewport over the keyboard without resizing it.
    window.visualViewport?.addEventListener('scroll', measure);
    const around = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => (landing || ridingNow.current ? undefined : measure()));
    for (let p: HTMLElement | null = anchor.current; p && p !== document.body; p = p.parentElement) around?.observe(p);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
      around?.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('scroll', measure);
    };
  }, [anchor, open, preferBelow, phone, riding]);
  return open && fit ? fit : { room: null, below: preferBelow };
}

/**
 * The Ask composer (mockups Main, Thread, PhoneHome; spec 3.5). One box for the new chat and the thread.
 *
 *  - Enter sends on a fine pointer, Shift+Enter is a new line; Enter while an IME is composing is left alone.
 *  - `+` opens the seven starters. A starter seeds the text and never sends.
 *  - Typing `@` (or the Players chip, the `@` key, the Add player starter) opens the mention picker (cmdk): the roster and
 *    the stats CoachHelm can read, filtered as the coach types. The text box keeps the focus (and the phone its keyboard);
 *    the arrow keys, Enter and Tab pick, Esc closes. It is a list docked above the box (below the desktop's new-chat box),
 *    never a sheet. A pick puts `@Name` or `@Greens in regulation` into the text, where the coach reads it; the model gets
 *    the words, never a hidden id (nothing is sent on the coach's behalf that they cannot see).
 *  - The date chip starts unset. Choosing a range adds its sentence to the sent text, visibly.
 *  - Offline, Send is refused before anything is sent: an error toast (CH-1903) and the text stays.
 *  - A send that failed puts its text back (once, into an empty box); a card awaiting a decision disables Send.
 */
export function AskComposer({ seed, scopeOf, onScope, variant, phone, players, busy, failed, blocked, paused, onSend, onStop, autoFocus, fresh = false, draftKey = null, roster = true, hint, followHint = 'Ask a follow-up', waiting = false, slash = [], ideas, riding = false }: AskComposerProps) {
  const refuseOffline = useRefuseOffline();
  // Option A: offline, a question waits in the thread instead of being refused (offline-queue.tsx).
  const hold = useContext(AskOfflineQueue);
  const finePointer = useFinePointer();
  const hero = variant === 'hero';
  const [value, setValue, clearDraft] = useAskDraft(draftKey);
  useEffect(() => {
    if (seed) setValue(seed);
    // Mount only: it is a starting point, not a value to hold on to.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [range, setRange] = useState<ChAskRange | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [pickIds, setPickIds] = useState<PickerIds>({});
  // A phone's +, date and @ keys open sheets; a desk keeps its menus and the picker over the box (RD-010).
  const [sheet, setSheet] = useState<'add' | 'dates' | 'mention' | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // S-ASK.toolcard.ask-about: a chart mark fills the field; it never sends.
  useEffect(() => {
    const fill = (e: Event) => {
      setValue((e as CustomEvent<string>).detail);
      box.current?.focus();
    };
    window.addEventListener('ch-ask-fill', fill);
    return () => window.removeEventListener('ch-ask-fill', fill);
  }, [setValue]);
  const frame = useRef<HTMLDivElement>(null);
  const cmd = useRef<HTMLDivElement>(null);
  const cmdList = useRef<HTMLDivElement>(null);
  const listId = useId();
  const last = useRef<{ text: string; range: ChAskRange | null } | null>(null);
  /** What a Players or `@` chip added to the text (`@` or ` @`) while that picker is still the one open; a starter seeds text to keep. */
  const opened = useRef<string | null>(null);

  // Grows with the text, up to the cap.
  const fit = useCallback(() => {
    const el = box.current;
    // Where the browser sizes a field to its text (`field-sizing`, ask CSS), nothing is written per key. Never animated either way.
    if (!el || CSS.supports?.('field-sizing', 'content')) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, []);
  useLayoutEffect(() => fit(), [value, fit]);

  // ...and again when its text wraps differently with no new text: the box gets narrower or wider, or the iPhone's Text
  // Size lands (--ch-type-scale on <html>, written by the shell's layout effect after this one ran on mount).
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const root = document.documentElement;
    const scaleOf = () => root.style.getPropertyValue('--ch-type-scale');
    let scale = scaleOf();
    const type = new MutationObserver(() => {
      if (scaleOf() === scale) return;
      scale = scaleOf();
      fit();
    });
    type.observe(root, { attributes: true, attributeFilter: ['style'] });
    let width = el.offsetWidth;
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      // A new height is a line more or a line fewer: the box's shape goes by it.
      markTall(el);
      // Only a new width re-wraps the text; the height is the one this sets.
      if (el.offsetWidth === width) return;
      width = el.offsetWidth;
      fit();
    });
    size?.observe(el);
    return () => {
      type.disconnect();
      size?.disconnect();
    };
  }, [fit]);

  useEffect(() => {
    if (autoFocus && finePointer) box.current?.focus();
    // Mount only: an empty page exists to be typed into, but the phone keyboard must not open by itself.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The box was tapped (or tabbed to), not merely focused for the person on arrival: the page opens quiet (RD-010). Armed after the
  // effect above, so its focus is not counted.
  const [asking, setAsking] = useState(false);
  const armed = useRef(false);
  useEffect(() => {
    armed.current = true;
  }, []);

  // CH-13921: the text a send just failed on comes back, only on the transition into a failure and only into an empty box.
  const wasFailed = useRef(false);
  useEffect(() => {
    if (failed && !wasFailed.current && last.current) {
      const back = last.current;
      setValue((v) => (v.trim() ? v : back.text));
      setRange((r) => r ?? back.range);
    }
    wasFailed.current = failed;
  }, [failed, setValue]);

  const query = mentionQuery(value);
  const pickerOpen = query !== null && !dismissed;
  const matches = useMemo(() => (roster ? matchPlayers(players, query ?? '', value) : []), [roster, players, query, value]);
  const stats = useMemo(() => matchStats(ASK_STATS, query ?? '', value), [query, value]);
  const pickable = matches.length + stats.length > 0;
  // The list waits while the box is moving. Once it is up it stays up and rides with the box.
  const [shown, setShown] = useState(false);
  useLayoutEffect(() => {
    if (!pickerOpen) setShown(false);
    else if (!riding) setShown(true);
  }, [pickerOpen, riding]);
  const listUp = pickerOpen && shown;
  const { room, below: pickBelow } = usePickerRoom(frame, listUp, hero && !phone, phone, riding);
  const typedSlash = slashQuery(value);
  const slashes = useMemo(() => (typedSlash === null || dismissed ? [] : matchSlash(slash, typedSlash)), [slash, typedSlash, dismissed]);
  const [slashAt, setSlashAt] = useState(0);
  const slashActive = Math.min(slashAt, Math.max(0, slashes.length - 1));

  const focusEnd = useCallback(() => {
    // Focus inside the tap itself, so a phone raises its keyboard (or keeps it up); the caret goes to the end once the new
    // text is in.
    box.current?.focus();
    requestAnimationFrame(() => {
      const el = box.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }, []);

  const submit = () => {
    const typed = value.trim();
    if (!typed || busy || blocked || paused) return;
    const waits = !!hold && isOffline();
    if (!waits && refuseOffline()) return;
    last.current = { text: typed, range };
    haptic('press');
    if (waits) hold(withRangeClause(typed, range));
    else onSend(withRangeClause(typed, range));
    setValue('');
    clearDraft();
    setRange(null);
    setDismissed(false);
    opened.current = null;
  };

  const pick = (name: string) => {
    haptic('select');
    setValue((v) => insertMention(v, name));
    setDismissed(false);
    opened.current = null;
    focusEnd();
  };

  /** The Players chip, the `@` key and the Add player starter: an `@` at the end of the text opens the picker. */
  const openPlayers = (chip = false) => {
    setDismissed(false);
    opened.current = null;
    if (chip && mentionQuery(value) === null) opened.current = `${value && !/\s$/.test(value) ? ' ' : ''}@`;
    setValue((v) => (mentionQuery(v) !== null ? v : `${v}${v && !/\s$/.test(v) ? ' ' : ''}@`));
    focusEnd();
  };

  const pickSlash = (c: ChAskSlash) => {
    haptic('select');
    setValue(c.seed);
    setSlashAt(0);
    focusEnd();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // 229: a soft keyboard (iOS autocorrect, an IME) still has the key; the event handed to cmdk would lose that mark.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (slashes.length > 0) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashAt((slashActive + (e.key === 'ArrowDown' ? 1 : -1) + slashes.length) % slashes.length);
        return;
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        pickSlash(slashes[slashActive]!);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setDismissed(true);
        return;
      }
    }
    // The picker's keys go to cmdk's root. It sits beside the box, not around it, so a closed picker never takes Enter,
    // the arrows or a Shift+Enter from the text. Tab picks as Enter does.
    if (listUp && pickable && PICKER_KEYS.has(e.key) && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      cmd.current?.dispatchEvent(new KeyboardEvent('keydown', { key: e.key === 'Tab' ? 'Enter' : e.key, bubbles: true, cancelable: true }));
      return;
    }
    if (pickerOpen && e.key === 'Escape') {
      e.preventDefault();
      setDismissed(true);
      // An `@` the chip put there goes with the picker; one the person typed stays.
      const added = opened.current;
      if (added && value.endsWith(added)) setValue(value.slice(0, -added.length));
      opened.current = null;
      return;
    }
    if (e.key === 'Escape' && asking) {
      setAsking(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const canSend = value.trim().length > 0 && !blocked && !paused;
  // The key's return motion (the square leaving, the arrow coming back) belongs to a turn that ran in this visit, never to first paint.
  const [hasRun, setHasRun] = useState(false);
  if (busy && !hasRun) setHasRun(true);
  // A phone's box holds the words and its keys only: a row of chips inside it made the box jump taller at the first letter. What the
  // typed words will read goes up to the page's own "Reading" line instead.
  const scopeChips = scopeOf && !phone ? scopeOf(value) : [];
  const typedScope = scopeOf && phone && value.trim() ? scopeOf(value).join(' · ') : null;
  useEffect(() => onScope?.(typedScope), [onScope, typedScope]);
  const first = hero || fresh;
  const placeholder = paused ? paused : waiting ? 'Ask, or answer the card' : first && hint ? hint : first ? (phone ? 'Ask about a player, a stat, or the week' : 'Ask about a player, a stat, or the week ahead') : followHint;

  const addSeed = (seed: string) => setValue((v) => (v ? `${v.trimEnd()} ${seed}` : seed));
  const plusKey = (props: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <Tooltip>
      <button data-ctl="CTL-P013-017" type="button" className="ch-ask-cmp__round" aria-label={roster ? 'Add to your question' : 'Choose dates'} data-ch-press="" {...props}>
        <Icon icon={Plus} size={phone ? 20 : 18} />
      </button>
    </Tooltip>
  );
  // A player's Ask has the dates alone, on either size: the starters are a coach's.
  const phonePicker = roster ? 'add' : 'dates';
  const plus = phone ? (
    plusKey({ 'aria-haspopup': 'dialog', 'aria-expanded': sheet === phonePicker, onClick: () => setSheet(phonePicker) })
  ) : (
    <AskPlusMenu
      datesOnly={!roster}
      onPlayer={() => openPlayers()}
      onSeed={(seed) => {
        addSeed(seed);
        focusEnd();
      }}
      trigger={plusKey}
    />
  );

  const sheets = phone && (
    <>
      <AddSheet
        open={sheet === 'add'}
        onClose={() => setSheet(null)}
        onPick={(s) => {
          if (s.id === 'add-player') return setSheet('mention');
          if (s.id === 'date-range') return setSheet('dates');
          setSheet(null);
          addSeed(s.seed);
          setDismissed(true);
          focusBoxOnceClosed();
        }}
      />
      <RangeSheet
        open={sheet === 'dates'}
        onClose={() => setSheet(null)}
        range={range}
        onPick={(r) => {
          haptic('select');
          setRange(r);
          setSheet(null);
        }}
      />
      <MentionSheet
        open={sheet === 'mention'}
        onClose={() => setSheet(null)}
        roster={roster}
        players={matchPlayers(players, '', value, players.length)}
        stats={matchStats(ASK_STATS, '', value)}
        onPick={(name) => {
          haptic('select');
          setSheet(null);
          setValue((v) => insertMention(v, name));
          focusBoxOnceClosed();
        }}
      />
    </>
  );
  const rangeLabel = phone && range ? ASK_RANGES.find((r) => r.id === range)?.label : undefined;

  // One key, in one place, whose meaning changes in the frame of the tap (MOTION MO-3-3, MO-3-6): the arrow leaves upward, the
  // ink disc and the stop square come up under it; when the turn ends the square goes and the arrow comes back from below.
  const send = (
    <Tooltip>
      <button data-ctl="CTL-P013-018"
        type="button"
        className={'ch-ask-cmp__send' + (busy ? ' is-stop' : '') + (hasRun ? ' has-run' : '')}
        aria-label={busy ? 'Stop generating' : 'Send'}
        data-ch-code={busy ? 'CH-13421' : undefined}
        disabled={!busy && !canSend}
        onClick={busy ? onStop : submit}
      >
        <span className="ink" aria-hidden="true" />
        <span className="g g-send" aria-hidden="true">
          <Icon icon={AskSend} size={18} />
        </span>
        <span className="g g-stop" aria-hidden="true">
          <Icon icon={AskStop} size={18} />
        </span>
      </button>
    </Tooltip>
  );

  // A fragment that matches nothing keeps one quiet line (in the Players group) rather than an empty panel. Without a
  // roster (the shell's Ask sheet) there is no Players group at all, and the line stands alone.
  const showPlayers = roster && (matches.length > 0 || !query || stats.length === 0);
  const noPlayers = players.length === 0 ? 'No active players' : query && stats.length === 0 ? 'No player or stat by that name' : 'No match on your roster';
  const pickLabel = roster ? 'Mention a player or stat' : 'Mention a stat';

  const showIdeas = !!ideas && asking && !value && !paused;

  // The outer div only hears focus leave the box and the questions together; it is nothing to a screen reader.
  return (
    <>
    {sheets}
    <div
      role="presentation"
      className={'ch-ask-cmp is-' + variant + (phone ? ' is-phone' : '') + (showIdeas ? ' is-asking' : '')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAsking(false);
      }}
    >
      {phone && showIdeas && ideas}
      <div className="ch-ask-cmp__box" ref={frame}>
        {phone && <NativeGlass />}
        {(scopeChips.length > 0 || rangeLabel) && (
          <div className="ch-ak-cscope" role="group" aria-label="What the next answer reads">
            {scopeChips.map((c) => (
              <span key={c}>{c}</span>
            ))}
            {rangeLabel && (
              <button data-ctl="CTL-P013-358" type="button" className="ch-ak-cscope__range" aria-haspopup="dialog" onClick={() => setSheet('dates')}>
                {rangeLabel}
              </button>
            )}
          </div>
        )}
        <label className="ch-ask-cmp__label" htmlFor={`${listId}-ta`}>
          {first ? 'Ask CoachHelm' : 'Reply to CoachHelm'}
        </label>
        <Textarea data-ctl="CTL-P013-360"
          kind="message"
          id={`${listId}-ta`}
          ref={box}
          className="ch-ask-cmp__ta"
          rows={hero && !phone ? 2 : 1}
          value={value}
          disabled={!!paused}
          placeholder={placeholder}
          aria-describedby={blocked ? `${listId}-blocked` : undefined}
          aria-autocomplete="list"
          aria-controls={listUp ? pickIds.list : undefined}
          aria-activedescendant={listUp && pickable ? pickIds.active : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setDismissed(false);
            opened.current = null;
          }}
          onKeyDown={onKeyDown}
          onClick={() => setAsking(true)}
          onFocus={() => armed.current && setAsking(true)}
        />
        <div className="ch-ask-cmp__bar" data-ch-code="CH-13821">
          {plus}
          {/* A player's Ask has no roster to mention (finding 8, audit 2026-12-02): no Players chip. */}
          {hero && !phone && roster && (
            <button data-ctl="CTL-P013-019" type="button" className="ch-ask-cmp__chip" onClick={() => openPlayers(true)}>
              <Icon icon={AtSign} size={15} />
              Players
            </button>
          )}
          {hero && !phone && (
            <Menu
              label="Date range"
              className="ch-ask-menu is-compose"
      width={300}
              align="start"
              items={[
                { label: 'Any dates', checked: range === null, onSelect: () => setRange(null) },
                ...ASK_RANGES.map((r) => ({ label: r.label, checked: range === r.id, onSelect: () => setRange(r.id) })),
              ]}
              trigger={(t) => (
                <button data-ctl="CTL-P013-020" type="button" className={'ch-ask-cmp__chip' + (range ? ' is-set' : '')} {...t}>
                  <Icon icon={CalendarDays} size={15} />
                  {range ? ASK_RANGES.find((r) => r.id === range)?.label : 'Any dates'}
                </button>
              )}
            />
          )}
          <span className="ch-ask-cmp__grow" />
          {(!hero || phone) && (
            <Tooltip>
              <button data-ctl="CTL-P013-021"
                type="button"
                className="ch-ask-cmp__round is-quiet"
                aria-label={pickLabel}
                data-ch-press=""
                // The text box keeps the focus, so a phone keyboard that is up stays up.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (phone ? setSheet('mention') : openPlayers(true))}
              >
                <Icon icon={AtSign} size={18} />
              </button>
            </Tooltip>
          )}
          {send}
        </div>
        {!phone && showIdeas && ideas}
        {slashes.length > 0 && (
          // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- not a control; it only keeps the focus in the text box
          <div className="ch-ask-pick" data-ch-code="CH-13821" onMouseDown={(e) => e.preventDefault()}>
            <div className="ch-ask-pick__list" role="listbox" aria-label="Commands">
              {slashes.map((c, i) => (
                <button data-ctl="CTL-P013-022" key={c.command} type="button" role="option" aria-selected={i === slashActive} data-selected={i === slashActive ? 'true' : undefined} className="ch-ask-pick__row" onClick={() => pickSlash(c)}>
                  <span className="ch-ask-pick__name">{c.command}</span>
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {listUp && (
          // A press on the picker never moves the focus: the text box keeps it, and the phone its keyboard.
          // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- not a control; it only keeps the focus in the text box
          <div
            className="ch-ask-pick ch-ask-pick--at"
            data-side={hero && !phone && !pickBelow ? 'up' : undefined}
            data-ch-code="CH-13821"
            // The CSS caps the list by this, so a short sheet or a raised keyboard never cuts it off.
            style={room === null ? undefined : { ['--ch-ask-pick-room' as string]: `${room}px` }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <Command
              // A new fragment starts the list again, at its first row.
              key={query}
              ref={cmd}
              shouldFilter={false}
              loop
              vimBindings={false}
              // The keys the text box hands over stop here, so nothing further up hears them twice.
              onKeyDown={(e) => e.stopPropagation()}
            >
              <Command.List ref={cmdList} className="ch-ask-pick__list" label={pickLabel}>
                {!roster && stats.length === 0 && (
                  <Command.Item value="stats:none" disabled className="ch-ask-pick__none">
                    No stat by that name
                  </Command.Item>
                )}
                {showPlayers && (
                  <Command.Group heading="Players">
                    {matches.length === 0 ? (
                      <Command.Item value="players:none" disabled className="ch-ask-pick__none">
                        {noPlayers}
                      </Command.Item>
                    ) : (
                      matches.map((p) => (
                        <Command.Item key={p.id} value={`player:${p.id}`} className="ch-ask-pick__row" onSelect={() => pick(p.name)}>
                          <Avatar name={p.name} size="sm" />
                          <span className="ch-ask-pick__name">{p.name}</span>
                        </Command.Item>
                      ))
                    )}
                  </Command.Group>
                )}
                {stats.length > 0 && (
                  <Command.Group heading="Stats">
                    {stats.map((s) => (
                      <Command.Item key={s.id} value={`stat:${s.id}`} className="ch-ask-pick__row" onSelect={() => pick(s.label)}>
                        <span className="ch-ask-pick__mark" aria-hidden="true">
                          <Icon icon={ChartColumn} size={15} />
                        </span>
                        <span className="ch-ask-pick__name">{s.label}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
              </Command.List>
              <PickerIdsProbe list={cmdList} onIds={setPickIds} />
            </Command>
          </div>
        )}
      </div>
      {blocked && (
        <p className="ch-ask-cmp__note" id={`${listId}-blocked`} role="status" data-ch-code="CH-13120">
          Confirm or cancel the action above first
        </p>
      )}
    </div>
    </>
  );
}
