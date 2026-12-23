'use client';

import Link from 'next/link';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode, MouseEvent } from 'react';
import { Icon } from './Icon';
import { haptic, type ChHaptic } from '../lib/haptics';
import { hapticPrepare } from '../lib/haptic-prepare';
import { Spinner } from './Spinner';
import { Tooltip } from './Tooltip';
import { usePressPrefetch } from '../shell/use-prefetch-tabs';

/** W1 (motion audit 2026-12-03): how long a key holds its done face before it returns to its label. */
export const CH_DONE_HOLD_MS = 1200;

type Variant = 'primary' | 'secondary' | 'ghost' | 'ink' | 'danger';
type Size = 'sm' | 'md' | 'lg';

/** What ui/Menu's `trigger` hands the key that opens it. */
export type ChMenuTrigger = { ref: (el: HTMLButtonElement | null) => void; onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'menu'; 'aria-controls': string | undefined };

interface CommonProps {
  variant?: Variant;
  size?: Size;
  leftIcon?: LucideIcon;
  rightIcon?: LucideIcon;
  kbd?: string;
  /**
   * Haptic on press. Silent by default (Article XX): a key opts in with `feel="press"` only where it commits something
   * with no outcome haptic after it. A write's success or error, and a destructive warning on its confirm, come from the
   * write, not the key.
   */
  feel?: ChHaptic | null;
  className?: string;
  /** The states a key carries for assistive tech (CONS-2): a name that differs from its label, a disclosure it opens, a toggle's state. */
  aria?: { label?: string; expanded?: boolean; controls?: string; pressed?: boolean; /** What says why: a disabled key's reason (an id). */ describedby?: string };
  /** A `data-ch-code` for the state this key starts (the CH- catalog). */
  code?: string;
  /** Extra `data-*` hooks, for a capture tool or a test to find this key. */
  data?: Record<`data-${string}`, string>;
  /** The caller's control id (CTL-P###-NNN, spec §4.7), written on the DOM element so the Bridge can count it. */
  'data-ctl'?: string;
  children: ReactNode;
}

type ButtonProps = CommonProps &
  ({
    href: string;
    /**
     * A push into a detail page (a round's review): fetched whole as a finger lands, and among the first rows on screen
     * while the page is idle, as list rows are (A13, usePressPrefetch). Audit 2026-11-18: Home's round links were not.
     */
    ahead?: boolean;
    /** The page it opens takes this one's place in the history, so Back skips it (a flow that is over, as sign-up's end). */
    replace?: boolean;
    /** Next's own: a plain press is about to go there. `preventDefault` keeps the reader here (Home's New event opens its form
     *  in place); a modified press, a middle press and "open in a new tab" never ask. */
    onNavigate?: (e: { preventDefault: () => void }) => void;
    /** What the press started is on its way, as on a button: aria-busy and the ring over the label. */
    busy?: boolean;
    onClick?: never; type?: never; disabled?: never; accessibleWhenDisabled?: never; menu?: never; done?: never; doneLabel?: never; announceDone?: never;
  } | {
    ahead?: never;
    replace?: never;
    onNavigate?: never;
    href?: undefined;
    onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
    type?: 'button' | 'submit';
    /** Not available: unlit and not clickable. Use `busy` for an action that is on its way. */
    disabled?: boolean;
    /** Disabled but still focusable (Ariakit): `aria-disabled` and a press that does nothing, for a key that turns off under the focus. */
    accessibleWhenDisabled?: boolean;
    /** A menu's trigger props (ui/Menu's `trigger`): the key with words opens that menu, as IconButton's does. */
    menu?: ChMenuTrigger;
    /**
     * The action this button starts is in flight: aria-busy, no second press, and it stays lit (working, not unavailable).
     * It stays focusable and keeps its name, as React Aria's Button does: `aria-disabled`, never the `disabled` attribute,
     * which would drop a keyboard or VoiceOver user's focus to the page the moment they pressed it (audit 2026-12-03, B1).
     */
    busy?: boolean;
    /**
     * GES-17 / W1 done state: the action just finished. The label crossfades to a check and `doneLabel` (default
     * "Saved") over the quick beat, holds, and crossfades back (useDoneFlash, 1200 ms, or as long as the caller's own
     * confirmation holds: Settings' save bar, CB-3); VoiceOver hears it once. Passing `done` at all (false included) stacks
     * both faces in one cell, so the key is as wide as its wider face and never jumps. The label stays the key's name, and
     * a press does nothing while the check shows.
     */
    done?: boolean;
    doneLabel?: string;
    /**
     * Whether the key says `doneLabel` to VoiceOver itself (a polite status), as by default. False where a status beside it
     * already says it (Settings' save bar: "Saved" is said once, by the bar; CB-3).
     */
    announceDone?: boolean;
  });

/** GES-17 / W1: a done state held for `ms` (1200 by default): call `flash()` when the save resolves. */
export function useDoneFlash(ms = CH_DONE_HOLD_MS): [boolean, () => void] {
  const [done, setDone] = useState(false);
  const t = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(t.current), []);
  return [
    done,
    () => {
      setDone(true);
      window.clearTimeout(t.current);
      t.current = window.setTimeout(() => setDone(false), ms);
    },
  ];
}

export function Button(props: ButtonProps) {
  const { variant = 'secondary', size = 'md', leftIcon, rightIcon, kbd, className, aria, code, data, children } = props;
  // No default feel (haptics pass 2026-12-13): a plain tap is silent, and a link never plays one.
  const feel = props.href === undefined ? (props.feel ?? null) : null;
  const cls = ['ch-btn', `ch-btn--${variant}`, size !== 'md' && `ch-btn--${size}`, className].filter(Boolean).join(' ');
  // Decision 14 (OQ-59, applied as recommended): a key's glyph is 16 (14 on the small key).
  const iconSize = size === 'sm' ? 14 : 16;
  const press = usePressPrefetch();
  const isDone = props.href === undefined && !!props.done && !props.busy;
  const doneLabel = (props.href === undefined && props.doneLabel) || 'Saved';
  // W1: a key wired for a done state keeps both faces mounted and crossfades between them (opacity only).
  const crossfade = props.href === undefined && props.done !== undefined;
  // A key that opens something (a menu, a disclosure) turns its ChevronDown with aria-expanded (styles/controls.css `.ch-chev`).
  const turns = props.href === undefined && (props.menu !== undefined || aria?.expanded !== undefined);
  const chev = (icon: LucideIcon) => (turns && icon === ChevronDown ? 'ch-chev' : undefined);
  const inner = (
    <>
      {/* The face's state layer (4.32.1, premium plan batch 5): hover and press show as this layer's opacity over the
          key's own fill, so the fill never changes colour and only opacity moves (styles/ui.css .ch-btn__layer). */}
      <span className="ch-btn__layer" aria-hidden="true" />
      {/* The press well (styles/ui.css .ch-press-well, owner 16 Dec 2026): a filled face reads pushed in while pressed. A
          ghost key has no face to push, so its wash is its whole answer. */}
      {variant !== 'ghost' && <span className="ch-press-well" aria-hidden="true" />}
      {crossfade ? (
        <span className="ch-btn__faces" data-done={isDone || undefined}>
          {/* CB-3: the label stays in the tree under the check, so the key keeps its name ("Save changes"). */}
          <span className="ch-btn__face">
            {leftIcon && <Icon icon={leftIcon} size={iconSize} />}
            <span>{children}</span>
          </span>
          <span className="ch-btn__done" aria-hidden="true">
            <Icon icon={Check} size={iconSize} />
            {doneLabel}
          </span>
          {props.href === undefined && props.announceDone !== false && (
            <span className="ch-sr-only" role="status">
              {isDone ? doneLabel : ''}
            </span>
          )}
        </span>
      ) : null}
      {!crossfade && leftIcon && !isDone && <Icon icon={leftIcon} size={iconSize} className={chev(leftIcon)} />}
      {crossfade ? null : isDone ? (
        <span className="ch-btn__done" role="status">
          <Icon icon={Check} size={iconSize} />
          {doneLabel}
        </span>
      ) : (
        <span>{children}</span>
      )}
      {rightIcon && <Icon icon={rightIcon} size={iconSize} className={chev(rightIcon)} />}
      {/* The hint is visual: VoiceOver read "New event, N" as the name (audit A-10); the shortcut is announced through
          aria-keyshortcuts on the control instead. */}
      {kbd && <kbd className="ch-btn__kbd" aria-hidden="true">{kbd}</kbd>}
      {/* In flight the ring sits over the label (which keeps its width, so the key does not jump) and the label stays in
          the accessibility tree: it is the name VoiceOver reads, with aria-busy saying it is on its way. */}
      {props.busy && <Spinner size={size === 'sm' ? 'sm' : 'md'} tone="current" className="ch-btn__spin" />}
    </>
  );
  if (props.href !== undefined) {
    return (
      <Link href={props.href} replace={props.replace} onNavigate={props.onNavigate} aria-busy={props.busy || undefined} className={cls} aria-keyshortcuts={kbd} aria-label={aria?.label} data-ch-code={code} data-ctl={props['data-ctl']} {...data} {...(props.ahead ? press(props.href) : {})}>
        {inner}
      </Link>
    );
  }
  return (
    <button
      ref={props.menu?.ref}
      type={props.type ?? 'button'}
      className={cls}
      aria-keyshortcuts={kbd}
      aria-label={aria?.label}
      aria-expanded={props.menu?.['aria-expanded'] ?? aria?.expanded}
      aria-haspopup={props.menu?.['aria-haspopup']}
      aria-controls={props.menu?.['aria-controls'] ?? aria?.controls}
      aria-pressed={aria?.pressed}
      aria-describedby={aria?.describedby}
      data-ch-code={code}
      data-ctl={props['data-ctl']}
      data-ch-done={isDone ? '' : undefined}
      {...data}
      disabled={props.disabled && !props.busy && !props.accessibleWhenDisabled && !isDone}
      aria-busy={props.busy || undefined}
      aria-disabled={props.busy || (props.disabled && props.accessibleWhenDisabled) || undefined}
      // A key with a feel wakes its generator as the finger lands and plays on the click (AX Part 6 "Button Tap").
      onPointerDown={feel ? () => hapticPrepare(feel) : undefined}
      onClick={(e) => {
        // Busy, done (the action just landed) or off but focusable: nothing runs, and a submit key sends no form (Enter in a
        // field lands here too).
        if (props.busy || isDone || (props.disabled && props.accessibleWhenDisabled)) {
          e.preventDefault();
          return;
        }
        if (feel) haptic(feel);
        props.onClick?.(e);
        props.menu?.onClick();
      }}
    >
      {inner}
    </button>
  );
}

/** What every icon key takes, as a button or as a link. */
interface IconButtonBase {
  icon: LucideIcon;
  label: string;
  size?: Size;
  feel?: ChHaptic | null;
  className?: string;
  /** The key that does the same, one string per key cap ("N", or "⌘" then "\\"). */
  shortcut?: readonly string[];
  /** Ghost by default; secondary where the key sits among a toolbar's raised keys (Calendar's More). */
  variant?: 'ghost' | 'secondary';
  /** The caller's control id (CTL-P###-NNN, spec §4.7), written on the DOM element. */
  'data-ctl'?: string;
}

/** The icon key as a button. */
interface IconButtonKey extends IconButtonBase {
  href?: undefined;
  scroll?: undefined;
  onClick?: () => void;
  disabled?: boolean;
  /**
   * Disabled but still focusable (Ariakit's `accessibleWhenDisabled`): `aria-disabled` instead of the attribute, for a key
   * that turns off under the focus, as a stepper's + at its maximum does, so the focus is not dropped to the page.
   */
  accessibleWhenDisabled?: boolean;
  /** Its action is in flight: aria-busy, focusable, no second press (as Button's `busy`). */
  busy?: boolean;
  /** A toggle's state, when the key is one. */
  pressed?: boolean;
  /** A menu's trigger props (ui/Menu's `trigger`): the key opens that menu (CONS-2). */
  menu?: ChMenuTrigger;
}

/** The icon key as a link (Stats' previous and next player): a link can't be disabled, open a menu or run a click. */
interface IconButtonLink extends IconButtonBase {
  /** Where it goes; `scroll` as next/link takes it. */
  href: string;
  scroll?: boolean;
  onClick?: never;
  disabled?: never;
  accessibleWhenDisabled?: never;
  busy?: never;
  menu?: never;
}

/**
 * An icon-only button. Its tooltip is its accessible name (and `shortcut`, when it has one: drawn as key caps, announced
 * through aria-keyshortcuts), shown on hover rest and keyboard focus and never on touch (ui/Tooltip.tsx). As a link it
 * reads and announces the same way.
 */
export function IconButton(props: IconButtonKey | IconButtonLink) {
  const { icon, label, size = 'md', feel = null, className, shortcut, variant = 'ghost' } = props;
  const cls = ['ch-btn', `ch-btn--${variant}`, 'ch-iconbtn', size !== 'md' && `ch-btn--${size}`, className].filter(Boolean).join(' ');
  const ariaKeys = shortcut?.length === 1 && shortcut[0]!.length === 1 ? shortcut[0] : undefined;
  if (props.href !== undefined)
    return (
      <Tooltip label={label} shortcut={shortcut} ariaKeys={ariaKeys}>
        <Link href={props.href} scroll={props.scroll} className={cls} aria-label={label} data-ctl={props['data-ctl']}>
          <span className="ch-btn__layer" aria-hidden="true" />
          <Icon icon={icon} size={size === 'sm' ? 15 : 16} />
        </Link>
      </Tooltip>
    );
  const { menu, onClick, busy } = props;
  // Off but focusable: said with aria-disabled, and the press does nothing (B9).
  const soft = busy || (!!props.disabled && !!props.accessibleWhenDisabled);
  return (
    <Tooltip label={label} shortcut={shortcut} ariaKeys={ariaKeys}>
      <button
        ref={menu?.ref}
        type="button"
        aria-label={label}
        data-ctl={props['data-ctl']}
        aria-pressed={props.pressed}
        aria-expanded={menu?.['aria-expanded']}
        aria-haspopup={menu?.['aria-haspopup']}
        aria-controls={menu?.['aria-controls']}
        disabled={props.disabled && !soft}
        aria-disabled={soft || undefined}
        aria-busy={busy || undefined}
        className={cls}
        onPointerDown={feel ? () => hapticPrepare(feel) : undefined}
        onClick={(e) => {
          if (soft) {
            e.preventDefault();
            return;
          }
          if (feel) haptic(feel);
          onClick?.();
          menu?.onClick();
        }}
      >
        {/* The state layer (B5): a finger's press lights it in the first frame (styles/base.css), as every key's does. */}
        <span className="ch-btn__layer" aria-hidden="true" />
        <Icon icon={icon} size={size === 'sm' ? 15 : 16} />
      </button>
    </Tooltip>
  );
}
