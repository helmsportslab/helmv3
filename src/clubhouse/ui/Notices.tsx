'use client';

import { ChevronLeft, CircleAlert, House, RotateCw } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Button } from './Button';
import { stateTitle } from './States';
import { OFFLINE_LINE, useOfflineRetry } from './Retry';
import { CH_NAV_COACH, CH_NAV_PLAYER, routeLabel } from '../shell/nav';
import { chSignal } from '../lib/signal';

/**
 * Where a notice sits: `card` when nothing between it and the page paints a surface, so the notice is bare on the page
 * (`edge` when it also starts at the screen's edge, inside no page gutter), else null: it is inside a card, a sheet or
 * a feature card and stays flush there. Read from what is drawn, so a lane's own card counts without declaring itself.
 */
export function noticePlace(el: HTMLElement): 'card' | 'edge' | null {
  const page = el.closest<HTMLElement>('.ch-pscreen, .ch-canvas, dialog') ?? el.ownerDocument.body;
  const paper = getComputedStyle(page).backgroundColor;
  for (let n = el.parentElement; n && n !== page; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
    const bg = cs.backgroundColor;
    if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)' && bg !== paper) return null;
  }
  return el.getBoundingClientRect().left - page.getBoundingClientRect().left < 8 ? 'edge' : 'card';
}

/**
 * A part of the page could not load (catalog kind 2). Inside a card it is flush: no fill, no ring and no stripe, the
 * icon in the danger ink, the title in the page's ink, the body in the secondary ink, and Try again beside the words,
 * or under them in a narrow rail and on the phone (shell.css). The title is a headline, so it shows without a trailing
 * full stop (`stateTitle`).
 *
 * On the phone no text sits on the page (DESIGN_LANGUAGE law 1; 9: "Empty and failed states: inside the card that would
 * have held the data"). The right place for a notice is inside the card it belongs to, under that card's head, with
 * the values that did load left in place. A notice a page holds directly is caught here: it finds that it is bare
 * (`noticePlace`, once, before paint) and draws the card itself (`data-ch-bare`, shell.css), so it never floats as text
 * on the page. A whole page that failed is not a notice: use `EmptyState tone="danger" size="page"` (ui/States), the
 * centred danger page. Try again is the regular 36pt key, which reaches 44pt on the phone (controls.css).
 */
export function InlineNotice({
  title,
  body,
  onRetry,
  retrying = false,
  covered = false,
  code,
  retryHook,
}: {
  title: string;
  body?: ReactNode;
  onRetry?: () => void;
  /** The retry is in flight (`useRefresh().refreshing`): the control says so and does nothing on a second tap. */
  retrying?: boolean;
  /**
   * The page's PageNotice already says this part failed and carries the one Try again: only the title stays here, to
   * mark the gap under the part's heading, with no body, no button and no second alert.
   */
  covered?: boolean;
  /** Catalog number (docs/clubhouse/catalog). */
  code?: string;
  /** A `data-ch` on Try again, for a capture tool or a test to find. */
  retryHook?: string;
}) {
  // Try again while offline would fail the same way: say so instead (CH-1905).
  const { retry, offline } = useOfflineRetry(onRetry, retrying);
  const ref = useRef<HTMLDivElement>(null);
  const [bare, setBare] = useState<'card' | 'edge' | null>(null);
  useLayoutEffect(() => {
    if (ref.current) setBare(noticePlace(ref.current));
  }, []);
  // E4 (Bridge plan §4.2): a numbered notice is counted once each time it is drawn (a PageNotice through this one).
  useEffect(() => {
    if (code) chSignal({ kind: 'state', code });
  }, [code]);
  return (
    <div
      ref={ref}
      className={'ch-notice ch-notice--danger' + (covered ? ' ch-notice--covered' : '')}
      role={covered ? undefined : 'alert'}
      data-ch-code={code}
      data-ch-bare={bare ?? undefined}
      aria-busy={retrying || undefined}
    >
      <div className="ch-notice__in">
        <Icon icon={CircleAlert} size={16} className="ch-notice__icon" />
        <div className="ch-notice__txt">
          <p className="ch-notice__title">{stateTitle(title)}</p>
          {!covered && body && <p className="ch-notice__body">{body}</p>}
          {offline && (
            <p className="ch-notice__body" data-ch-code="CH-1905">
              {OFFLINE_LINE}
            </p>
          )}
        </div>
        {!covered && onRetry && (
          <div className="ch-notice__act">
            <Button data-ctl="CTL-P000-027" variant="secondary" leftIcon={RotateCw} onClick={retry} busy={retrying} data={retryHook ? { 'data-ch': retryHook } : undefined}>
              {retrying ? 'Trying again…' : 'Try again'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** "A, B and C", the first letter raised: the parts a page notice names, as the start of a sentence. */
export function partsSentence(parts: readonly string[]): string {
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '');
  return list.charAt(0).toUpperCase() + list.slice(1);
}

/**
 * B10.3: the failure templates. A failure says what didn't happen, that nothing saved was lost, and what to do; it never
 * says the error was reported (nobody on the page can act on that) and never guesses at a cause. Three shapes cover the
 * screens: a read that failed (`load`), a part of a page that couldn't be drawn (`shown`) or a whole page (`page`), a save
 * that failed with the edit still there (`save` on its own, `kept` under a title that already says what didn't save), and
 * offline (`offline`, the CH-1905 line). Offline is the one cause a line names, because the browser says so.
 */
export const FAILURE_COPY = {
  /** "Your rounds and this week’s schedule didn’t load. Nothing you saved is lost. Try again." */
  load: (parts: readonly string[]) => `${partsSentence(parts)} didn’t load. Nothing you saved is lost. Try again.`,
  shown: 'The rest of the page is fine. Try again.',
  page: 'Nothing you saved is lost. Try again.',
  /** "Couldn’t save. Your changes are kept. Try again." */
  save: 'Couldn’t save. Your changes are kept. Try again.',
  /** Under "Couldn’t save your profile": the edit is still on screen. */
  kept: 'Your changes are kept. Try again.',
  offline: OFFLINE_LINE,
} as const;

/** The ranges an empty schedule names, as they read after "No events". */
export type NoEventsRange =
  | 'today'
  | 'this week'
  | 'this month'
  | 'left this week'
  | 'on this day'
  | 'in this range'
  | 'in the next 7 days'
  | 'in the next four months'
  | 'coming up'
  | 'yet';

/**
 * #2912 (UI Constitution: "Empty states say what will appear", "Voice is constant"): one phrase per empty situation, from
 * one place. An empty schedule is "No events" and its range, as Apple Calendar says it ("No events today", "No events
 * this week", "No events coming up"), never "Nothing scheduled" in one card and "Nothing on the calendar" in the next.
 * An empty feed is "Nothing new", never "You’re all caught up" (the stock inbox line Messages already avoids).
 */
export const EMPTY_COPY = {
  noEvents: (range?: NoEventsRange) => (range ? `No events ${range}` : 'No events'),
  feedEmpty: 'Nothing new',
} as const;

/**
 * More than one part of a page could not load (CH-1209): the page says so once, under its head, with one Try again
 * that re-runs the whole page, and each failed part keeps its heading with a covered notice (`covered`) marking the
 * gap, without a button of its own. A single failed part keeps its own notice, so below two parts this renders
 * nothing. This is for reads the server render already knows failed: the page passes those parts, as phrases that
 * read inside a sentence ("this week’s schedule", "recent rounds"), so nothing reflows after hydration. Sections that
 * crash in the browser are told the same way by their SectionGroup instead (CH-1210, ui/SectionBoundary).
 */
export function PageNotice({
  parts,
  onRetry,
  retrying = false,
  code = 'CH-1209',
}: {
  parts: readonly string[];
  onRetry: () => void;
  retrying?: boolean;
  code?: string;
}) {
  if (parts.length < 2) return null;
  return (
    <InlineNotice
      code={code}
      title="Some of this page didn’t load"
      body={FAILURE_COPY.load(parts)}
      onRetry={onRetry}
      retrying={retrying}
    />
  );
}

export type RouteErrorKind = 'chunk' | 'stale-action' | 'offline' | 'transient' | 'load' | 'unknown';

const COPY: Record<RouteErrorKind, { title: string; body: string }> = {
  // The page's read failed while the browser says it has no network (GAP-S-05): the cause the browser names, and the
  // promise RouteErrorBoundary keeps by trying again on the `online` event, never by retrying into the same failure.
  offline: {
    title: 'You’re offline',
    body: 'This page needs a connection. It loads by itself when you’re back online.',
  },
  chunk: {
    title: 'A newer version of GolfHelm is ready',
    body: 'This page was built for an older version. Reloading picks up the new one; nothing you saved is lost.',
  },
  'stale-action': {
    title: 'This page is out of date',
    body: 'GolfHelm updated while it was open. Reload to continue where you were.',
  },
  transient: {
    title: 'GolfHelm is slow to respond',
    body: `GolfHelm didn’t answer in time. ${FAILURE_COPY.page}`,
  },
  load: {
    title: 'This page didn’t finish loading',
    body: FAILURE_COPY.page,
  },
  unknown: {
    title: 'This page didn’t load',
    body: FAILURE_COPY.page,
  },
};

/** Catalog numbers of the full-page error views (docs/clubhouse/catalog/shell.md). */
const ROUTE_ERROR_CODE: Record<RouteErrorKind, string> = {
  chunk: 'CH-1202',
  'stale-action': 'CH-1203',
  offline: 'CH-1290',
  transient: 'CH-1204',
  load: 'CH-1205',
  unknown: 'CH-1206',
};

/** A route error's words and catalog number, for a view drawn outside the shell (the sign-in room's `GateError`). */
export function routeErrorWords(kind: RouteErrorKind, route: string | undefined): { title: string; body: string; code: string } {
  return { title: routeErrorTitle(kind, route), body: COPY[kind].body, code: ROUTE_ERROR_CODE[kind] };
}

/**
 * Where a route error's way back goes, by name: the route's own error boundary picks the place (`homePath`, its section
 * for a sub-screen, such as Rounds for a round), and null is Home (the dashboard, and /golf, which leads there).
 */
function placeName(path: string): string | null {
  if (path === '/' || path === '/golf' || path === '/golf/dashboard') return null;
  return [...CH_NAV_COACH, ...CH_NAV_PLAYER].find((item) => item.href === path)?.label ?? routeLabel(path);
}

/**
 * What a route is called in a route error's title: its nav item (the longest href it sits under, never Home), else its
 * first segment read as words (`routeLabel`), else null for Home and anything outside the dashboard, which keep the
 * fixed title. `/golf/dashboard/rounds/[id]` is "Rounds".
 */
export function routeErrorLabel(route: string | undefined): string | null {
  if (!route) return null;
  const path = route.replace(/[?#].*$/, '').replace(/\/+$/, '');
  let best: { href: string; label: string } | undefined;
  for (const item of [...CH_NAV_COACH, ...CH_NAV_PLAYER]) {
    if (item.href === '/golf/dashboard') continue;
    if ((path === item.href || path.startsWith(item.href + '/')) && (!best || item.href.length > best.href.length)) best = item;
  }
  return best?.label ?? routeLabel(path);
}

/** A load or unknown failure names the page that didn't load ("Rounds didn’t load"); the other kinds keep their copy. */
function routeErrorTitle(kind: RouteErrorKind, route: string | undefined): string {
  if (kind === 'load' || kind === 'unknown') {
    const label = routeErrorLabel(route);
    if (label) return `${label} didn’t load`;
  }
  return COPY[kind].title;
}

/**
 * Full-page route error inside the Clubhouse canvas. Logic lives in RouteErrorBoundary. It is the page empty state in
 * the danger tone (states audit, 2026-10-08): a brick medallion on faint rings, the title, one or two sentences, Try
 * again (Reload after an update) first and the way back beside it, and the error's reference as a quiet caption under
 * them (lead decision under the owner's full-auto brief; owner to confirm). No card.
 */
export interface RouteErrorViewProps {
  kind: RouteErrorKind;
  isRetrying: boolean;
  retryCount: number;
  onRetry: () => void;
  homePath?: string;
  /** The route that failed (the boundary's `route`), so a load or unknown failure can name the page. */
  route?: string;
  digest?: string;
  devDetail?: string;
}

export function RouteErrorView({
  kind,
  isRetrying,
  retryCount,
  onRetry,
  homePath,
  route,
  digest,
  devDetail,
}: {
  kind: RouteErrorKind;
  isRetrying: boolean;
  retryCount: number;
  onRetry: () => void;
  homePath?: string;
  /** The route that failed (the boundary's `route`), so a load or unknown failure can name the page. */
  route?: string;
  digest?: string;
  devDetail?: string;
}) {
  const copy = COPY[kind];
  const reload = kind === 'chunk' || kind === 'stale-action';
  const place = homePath ? placeName(homePath) : null;
  // Try again while offline would fail the same way: it says so instead (CH-1905), as every other Try again does. The
  // offline page already says it in its title, so it adds no second line.
  const { retry, offline } = useOfflineRetry(onRetry, isRetrying);
  return (
    <main className="ch-notyet" role="alert" data-ch-code={ROUTE_ERROR_CODE[kind]}>
      <div className="ch-empty-page ch-empty-page--danger">
        <div className="ch-empty-page__in">
          <span className="ch-empty-page__art" aria-hidden="true">
            <span className="ch-empty-page__ic">
              <Icon icon={CircleAlert} size={26} />
            </span>
          </span>
          <h1 className="ch-empty-page__title">{routeErrorTitle(kind, route)}</h1>
          <p className="ch-empty-page__body">{copy.body}</p>
          {retryCount > 0 && !isRetrying && (
            <p className="ch-empty-page__note">{retryCount === 1 ? 'Tried again once.' : `Tried again ${retryCount} times.`}</p>
          )}
          {offline && kind !== 'offline' && (
            <p className="ch-empty-page__note" data-ch-code="CH-1905">
              {OFFLINE_LINE}
            </p>
          )}
          <div className="ch-empty-page__a">
            <Button data-ctl="CTL-P000-028" variant="primary" leftIcon={RotateCw} onClick={retry} busy={isRetrying}>
              {isRetrying ? 'Trying again…' : reload ? 'Reload' : 'Try again'}
            </Button>
            {homePath && (
              <Button data-ctl="CTL-P000-029" variant="secondary" leftIcon={place ? ChevronLeft : House} href={homePath}>
                {place ? `Back to ${place}` : 'Back to Home'}
              </Button>
            )}
          </div>
          {digest && <p className="ch-empty-page__ref ch-num">Reference {digest}</p>}
          {devDetail && (
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls, so axe needs it focusable to scroll by keyboard
            <pre className="ch-notyet__dev" tabIndex={0}>
              {devDetail}
            </pre>
          )}
        </div>
      </div>
    </main>
  );
}
