'use client';

import { ChevronLeft, type LucideIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from './Icon';

/**
 * The phone top bar's parts (owner design, m-shell.jsx `MTop`; foundation.md):
 * a back link (chevron plus the parent's name), a title, and at most one
 * trailing action, an icon button or a text action. `PhoneBar` is the whole
 * bar for a pushed screen; the shell's top bar hosts the same parts for a
 * page's own top (`PhoneTop`).
 */
export interface ChPhoneBarParts {
  /**
   * The back link. `label` is the parent's name; leave it empty for a bare
   * chevron (a conversation). `chevron: false` makes it a plain text action
   * on the left ("Cancel").
   */
  back?: { label?: string; onBack: () => void; ariaLabel?: string; chevron?: boolean; /** A capture hook (`data-ch`). */ hook?: string } | null;
  title: ReactNode;
  /** Left-aligned title block (a conversation's avatar, name and subline) instead of a centred title. */
  lead?: boolean;
  /** The tab root's look: the title at the left, in the larger size, with no back link. */
  start?: boolean;
  action?: ReactNode;
  /** The title's id, for the screen's aria-labelledby. */
  titleId?: string;
  /**
   * `false`: the bar's title is plain text, not an h1, because the page draws its own h1 (one h1 per screen; P001 shared
   * finding). The default keeps the bar's title as the page's h1.
   */
  heading?: boolean;
}

/** The gap kept between the back link's words and the centred title. */
const BACK_GAP = 8;

/**
 * UINavigationBar's back title: the parent's name ("‹ Practice", "‹ CoachHelm", "‹ My stats") while it clears the
 * centred title, then "Back", then the chevron alone (MOB-SHELL-3). The room is measured to the title as drawn: it is
 * centred, as wide as its words up to 52% of the bar, so a short title leaves the parent's name its place. (It was
 * measured to a title assumed to fill its 52%, so on a phone only a five-letter parent ever showed.) The title's width
 * is its content's (`scrollWidth`), which holds while a large title keeps the bar's own title faded out.
 */
function BackLabel({ label, fits }: { label: string; fits: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  // The name's own width per em, read off the bar while it is drawn: "Home" is far wider than four average letters.
  const drawn = useRef<{ label: string; em: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const bar = el?.closest<HTMLElement>('.ch-pbar, .ch-topbar');
    if (!el || !fits || !bar || typeof ResizeObserver === 'undefined') return;
    const title = el.closest('button')?.parentElement?.querySelector<HTMLElement>(':scope > .ch-pbar__title:not(.is-start)') ?? null;
    const measure = () => {
      const width = bar.clientWidth;
      const titleWidth = title ? Math.min(title.scrollWidth, width * 0.52) : width * 0.52;
      const room = (width - titleWidth) / 2 - (el.getBoundingClientRect().left - bar.getBoundingClientRect().left) - BACK_GAP;
      const em = parseFloat(getComputedStyle(el).fontSize) || 17;
      const own = el.textContent === label ? el.getBoundingClientRect().width : 0;
      if (own > 0) drawn.current = { label, em: own / em };
      // A name not drawn yet, and "Back", go by an average letter of 0.6em.
      const wide = (t: string) => (drawn.current?.label === t ? drawn.current.em * em : t.length * em * 0.6);
      setStep(room <= 0 || wide(label) <= room ? 0 : wide('Back') <= room ? 1 : 2);
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(bar);
    if (title) seen.observe(title);
    return () => seen.disconnect();
  }, [label, fits]);
  return (
    <span ref={ref} aria-hidden="true">
      {step === 0 ? label : step === 1 ? 'Back' : ''}
    </span>
  );
}

/** The gap kept between the centred title and whatever stands to its right. */
const TITLE_GAP = 8;

/**
 * The centred title ends before what stands at the bar's right: the page's action and, in the shell's bar, the CoachHelm
 * key before it (design review, 10 Nov 2026: "Player stats" ran under the key, and a wide action was no better). The
 * title stays centred in the bar, so its room is twice the way from the bar's centre to the nearest of them, less the
 * gap; it is handed to the stylesheet as `--ch-pbar-title-max`, which never lets it pass 52% of the bar, and a longer
 * name ends in its ellipsis there. Measured, because an action is as wide as its words at the reader's Text Size.
 * The same holds on its left: where large text leaves no room in the centre beside a key that keeps its words ("Cancel"),
 * the title moves over into the room there is (`--ch-pbar-title-shift`), as iOS's does, and ends in its ellipsis there.
 * `right` is the bar's own action slot; a left-aligned title (`lead`, `start`) is in the row and needs none of this.
 */
function useTitleRoom(right: RefObject<HTMLSpanElement | null>, centred: boolean) {
  useLayoutEffect(() => {
    const slot = right.current;
    const bar = slot?.closest<HTMLElement>('.ch-pbar, .ch-topbar');
    const title = slot?.parentElement?.querySelector<HTMLElement>(':scope > .ch-pbar__title:not(.is-start)') ?? null;
    if (!centred || !slot || !bar || !title || typeof ResizeObserver === 'undefined') return;
    // The shell's bar keeps its shared actions (the key) in its own box, beside the page's slot.
    const shared = bar.querySelector<HTMLElement>(':scope > .ch-topbar__actions');
    const sides = shared ? [slot, shared] : [slot];
    const back = slot.parentElement?.querySelector<HTMLElement>(':scope > .ch-pbar__back') ?? null;
    const measure = () => {
      const box = bar.getBoundingClientRect();
      const centre = box.left + box.width / 2;
      let edge = Infinity;
      for (const side of sides) {
        const at = side.getBoundingClientRect();
        if (at.width > 0) edge = Math.min(edge, at.left);
      }
      const words = (title.querySelector<HTMLElement>(':scope > .ch-pbar__tt') ?? title).scrollWidth;
      const from = back ? back.getBoundingClientRect().right + TITLE_GAP : box.left + TITLE_GAP;
      const to = (edge === Infinity ? box.right : edge) - TITLE_GAP;
      if (back && words > 2 * (centre - from) && to > from) {
        const width = Math.min(words, to - from);
        title.style.setProperty('--ch-pbar-title-max', `${Math.floor(to - from)}px`);
        title.style.setProperty('--ch-pbar-title-shift', `${Math.round(from + width / 2 - centre)}px`);
        return;
      }
      title.style.removeProperty('--ch-pbar-title-shift');
      if (edge === Infinity) title.style.removeProperty('--ch-pbar-title-max');
      else title.style.setProperty('--ch-pbar-title-max', `${Math.max(0, Math.floor(2 * (edge - TITLE_GAP - centre)))}px`);
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(bar);
    for (const side of sides) seen.observe(side);
    if (back) seen.observe(back);
    return () => {
      seen.disconnect();
      title.style.removeProperty('--ch-pbar-title-max');
      title.style.removeProperty('--ch-pbar-title-shift');
    };
  }, [right, centred]);
}

/**
 * `heading: false` draws the title as plain text, not the page's h1: a page that has its own h1, and the shell's stand-in
 * for a page's own top while the page loads (CH-1402), which leaves the heading to the page.
 */
export function PhoneBarParts({ back, title, lead = false, start = false, action, titleId, heading = true }: ChPhoneBarParts) {
  const chevron = back?.chevron !== false;
  const Title = heading ? 'h1' : 'span';
  const right = useRef<HTMLSpanElement>(null);
  useTitleRoom(right, !lead && !start);
  return (
    <>
      {back && (
        <button data-ctl="CTL-P000-033"
          type="button"
          className={'ch-pbar__back' + (back.label ? '' : ' is-bare') + (chevron ? '' : ' is-text')}
          onClick={back.onBack}
          data-ch={back.hook}
          aria-label={back.ariaLabel ?? (!chevron ? back.label : back.label ? `Back to ${back.label}` : 'Back')}
        >
          {chevron && <Icon icon={ChevronLeft} size={20} />}
          {back.label && <BackLabel label={back.label} fits={chevron && !lead && !start} />}
        </button>
      )}
      {lead ? (
        <div className="ch-pbar__lead" id={titleId}>
          {title}
        </div>
      ) : (
        <Title className={'ch-pbar__title' + (start ? ' is-start' : '')} id={titleId} tabIndex={heading ? -1 : undefined}>
          {/* Plain words sit in their own box so a long name ends in an ellipsis: a bare text run in the flex title was
              cut off at the edge (H1). */}
          {typeof title === 'string' ? <span className="ch-pbar__tt">{title}</span> : title}
        </Title>
      )}
      <span className="ch-pbar__right" ref={right}>
        {action}
      </span>
    </>
  );
}

/**
 * The whole top bar of a pushed screen: the parts under the status bar, on the phone's green. Its row is 44px, as the
 * shell bar's, so the back link and a text action are full 44px keys (CH-1815).
 */
export function PhoneBar(props: ChPhoneBarParts) {
  return (
    <header className={'ch-pbar' + (props.lead ? ' is-lead' : '')}>
      <PhoneBarParts {...props} />
    </header>
  );
}

/** A 44px icon action in the top bar. */
export function PhoneIconAction({ icon, label, onClick, pressed, disabled, 'data-ctl': ctl }: { icon: LucideIcon; label: string; onClick: () => void; pressed?: boolean; disabled?: boolean; 'data-ctl'?: string }) {
  return (
    <button data-ctl={ctl} type="button" className="ch-pbar__icon" aria-label={label} aria-pressed={pressed} aria-disabled={disabled || undefined} onClick={() => !disabled && onClick()}>
      <Icon icon={icon} size={20} />
    </button>
  );
}

/** A text action in the top bar ("Next", "Create group", "Post"). Inert, in tertiary ink, while `disabled`. */
export function PhoneTextAction({ children, onClick, disabled, busy, 'data-ctl': ctl }: { children: ReactNode; onClick: () => void; disabled?: boolean; busy?: boolean; 'data-ctl'?: string }) {
  return (
    <button
      data-ctl={ctl}
      type="button"
      className="ch-pbar__text"
      onClick={() => !(disabled || busy) && onClick()}
      aria-disabled={disabled || busy || undefined}
      data-busy={busy || undefined}
    >
      {children}
    </button>
  );
}
