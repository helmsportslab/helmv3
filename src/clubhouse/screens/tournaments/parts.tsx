'use client';

import { ArrowUpRight, ChevronLeft, type LucideIcon, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSyncExternalStore, type ReactNode } from 'react';
import { chSwitchTo } from '../../lib/nav-motion';
import { usePushOnce } from '../../lib/nav-once';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { PageHeader } from '../../ui/Header';
import { Icon } from '../../ui/Icon';
import { PhoneIconAction } from '../../ui/PhoneBar';
import { LargeTitleSkeleton } from '../../ui/LargeTitle';
import { PageIntro } from '../../ui/Ledger';
import { Segmented } from '../../ui/Segmented';
import { EmptyState, SkelLine, Skeleton } from '../../ui/States';
import { formatToPar } from './format';
import { StaleNotice } from './keep-good';
import { useTourPaths } from './paths';
import { eventStateTone, eventStateWord, tournamentState, type ChEventViewer } from '../../lib/event-state';
import { Badge, type BadgeTone } from '../../ui/Badge';
import { Tile } from '../../ui/Tile';
import type { ChTourEvent, ChTourLoad } from './types';
import { chAskToLeave } from '../../lib/leave-guard';
import '../../styles/tournaments.css';

/**
 * The pieces every Tournaments view shares (base-owned, `.ch-tour-*` in styles/tournaments.css): the view's root and
 * head, the Events / Compare / History switch, the loading and failed page states, the crumb back to the season, and the
 * small marks (chips, coverage, a to-par in the gain only under par).
 */

/** The layout a view draws: the prop when a caller forces one (a test, the preview), else the viewport's. */
export function useTourPhone(forced?: boolean): boolean {
  const auto = useChPhone();
  return forced ?? auto;
}

/**
 * The phone's top bar. A root (Events, Compare, History) is the section's name at the left; a pushed page (an event)
 * goes back to the season. Desktop ignores it.
 * `add`: Events, Compare and History carry Add event as the bar's plus, the same key in the same place on all three
 * (it was a full-width button under the switch, and the next event started a third of the way down).
 */
export function TourPhoneTop({ phone, title, back, add = false }: { phone: boolean; title: string; back?: { label: string; href: string }; add?: boolean }) {
  const router = useRouter();
  const push = usePushOnce(router);
  const paths = useTourPaths();
  if (!phone) return null;
  return back ? (
    <PhoneTop heading={false} title={title} back={{ label: back.label, onBack: () => chAskToLeave(() => push(back.href)) }} />
  ) : (
    <PhoneTop heading={false} start title={title} action={add ? <PhoneIconAction data-ctl="CTL-P016-171" icon={Plus} label="Add event" onClick={() => router.push(paths.newEvent())} /> : undefined} />
  );
}

export type ChTourView = 'home' | 'desk' | 'review' | 'history' | 'links' | 'compare' | 'lineup' | 'form' | 'live' | 'player';

/** A view's root: `<main>` on the Ledger canopy (desktop), the view's name for tests and shots, the phone flag. */
export function TourMain({ view, phone, labelledBy, className, busy, label, children }: { view: ChTourView; phone: boolean; labelledBy?: string; className?: string; busy?: boolean; label?: string; children: ReactNode }) {
  return (
    <main
      className={'ch-tour' + (className ? ` ${className}` : '') + (phone ? ' is-phone' : '')}
      aria-labelledby={label ? undefined : labelledBy}
      aria-label={label}
      aria-busy={busy || undefined}
      data-ch-code={busy ? 'CH-16401' : undefined}
      data-ch-tour-view={view}
      data-canopy={phone ? undefined : ''}
    >
      {children}
    </main>
  );
}

/**
 * The view's head. Desktop: the canopy head (an eyebrow, the title, one line, then `meta` such as a row of chips, and the
 * actions on the right). Phone: the kit's PageIntro, `meta`, and the actions at full width.
 */
/** The desk head's own hooks on the one header (dsx-08): tournaments.css places it, the header draws it. */
const TOUR_HEAD = { root: 'ch-tour-head', text: 'ch-tour-head__t', eyebrow: 'ch-tour-head__k', end: 'ch-tour-head__a' } as const;

/** The heads' fixed sentences, in one place so the loading heads say them too. */
export const HEAD_LINE = {
  season: 'What happened at each event, who counted, and how it compares with qualifying, practice and last season.',
  links: 'GolfHelm rounds that look like tournament rounds. Link one and it counts in that event.',
  review: 'What the rounds show, what each rests on, and what might explain it.',
  create: 'Name it, pick the days and the course. The team’s lineup comes next.',
  edit: 'Change the days, the course or the format. Scores and the lineup stay as they are.',
} as const;

export function TourHead({ id, phone, eyebrow, title, line, meta, actions, crumb, tightAlways = false }: { id: string; phone: boolean; tightAlways?: boolean; eyebrow: ReactNode; title: ReactNode; line?: ReactNode; meta?: ReactNode; actions?: ReactNode; crumb?: ReactNode }) {
  if (phone)
    return (
      <>
        {crumb}
        <PageIntro className="ch-tour-intro ch-head--home" eyebrow={eyebrow} title={title} titleId={id} brief={line} large />
        {meta}
        {actions && <div className="ch-tour-head__a">{actions}</div>}
        <StaleNotice />
      </>
    );
  return (
    <>
      {crumb}
      <PageHeader
        slots={TOUR_HEAD}
        look="home"
        tight={tightAlways ? 'always' : true}
        large={false}
        eyebrow={eyebrow ?? ''}
        title={title}
        titleId={id}
        meta={line || undefined}
        detail={meta}
        toolbar={actions || undefined}
      />
      <StaleNotice />
    </>
  );
}

/**
 * Events, Compare and History: three routes of one page, switched in place with the fade Practice's tabs use.
 * `held`: drawn by the route's loading state, inert and hidden from assistive tech, at the view the address names, so the switch
 * a tap just used stays where it is while the next view loads (it was missing from the loading head, then appeared).
 */
export function TourViewSwitch({ current, phone, held = false }: { current: 'home' | 'compare' | 'history'; phone: boolean; held?: boolean }) {
  const router = useRouter();
  const paths = useTourPaths();
  const go = (v: 'home' | 'compare' | 'history') =>
    chSwitchTo(() => router.push(v === 'home' ? paths.home() : v === 'compare' ? paths.compare() : paths.history()));
  return (
    <div className={'ch-tour-views ch-br-seg' + (phone ? ' is-phone' : '')} inert={held || undefined} aria-hidden={held || undefined}>
      <Segmented
        label="Tournaments view"
        size="md"
        block={phone}
        value={current}
        onChange={go}
        options={[
          { value: 'home', label: 'Events' },
          { value: 'compare', label: 'Compare' },
          { value: 'history', label: 'History' },
        ]}
      />
    </div>
  );
}

/** "‹ Tournaments": back to the season from an event's own pages. */
export function TourCrumb({ href, children = 'Tournaments', 'data-ctl': ctl }: { href: string; children?: ReactNode; 'data-ctl'?: string }) {
  return (
    <Link data-ctl={ctl ?? 'CTL-P016-133'} href={href} className="ch-tour-crumb">
      <Icon icon={ChevronLeft} size={15} />
      {children}
    </Link>
  );
}

/** The host's own results page, opened beside the app: the coach's event page and the player's say it the same way. */
export function OfficialResults({ href, 'data-ctl': ctl }: { href: string; 'data-ctl': string }) {
  return (
    <a data-ctl={ctl} className="ch-tour-official" href={href} target="_blank" rel="noopener noreferrer">
      <Icon icon={ArrowUpRight} size={15} />
      <span>Official results</span>
    </a>
  );
}

/**
 * Whether Events last showed its Link rounds button, kept on this device so the loading head can hold its place beside the
 * switch (the button shows only when there is something to link, which a loading state cannot know). A guess at worst: the
 * page's own read replaces it. Never read on the server: the first render matches the server's, then follows the device.
 */
const LINKS_KEY = 'ch-tour-links';
export function rememberTourLinks(shown: boolean): void {
  try {
    window.localStorage.setItem(LINKS_KEY, shown ? '1' : '0');
  } catch {
    /* storage off or full: the hint is lost, nothing else */
  }
}
const noSubscribe = () => () => {};
function readTourLinks(): boolean {
  try {
    return window.localStorage.getItem(LINKS_KEY) === '1';
  } catch {
    return false;
  }
}

/** The views whose head carries the Events, Compare and History switch (TourViewSwitch). */
const SWITCHED: ReadonlySet<ChTourView> = new Set(['home', 'compare', 'history']);

/** The views that open with the way back to the season or the event (TourCrumb) on a desk. */
const DETAIL_VIEWS: ReadonlySet<ChTourView> = new Set(['desk', 'review', 'links', 'lineup', 'form', 'live']);

/** The title a view always has, so its loading head says it. An event's own name, and a round's number, wait for the read. */
function knownTitle(view: ChTourView, title: string): string | null {
  if (SWITCHED.has(view)) return 'Tournaments';
  return view === 'links' || view === 'lineup' || view === 'form' || view === 'player' ? title : null;
}

/** The sentence under a loading head: the real one where it never changes, a bar where it depends on the read, or none. */
function waitingLine(view: ChTourView, title: string, phone: boolean): ReactNode {
  if (SWITCHED.has(view)) return phone ? null : HEAD_LINE.season;
  if (view === 'links') return HEAD_LINE.links;
  if (view === 'review') return HEAD_LINE.review;
  if (view === 'form') return title === 'Edit event' ? HEAD_LINE.edit : HEAD_LINE.create;
  if (view === 'player' && title === 'Tournaments') return null;
  return <Skeleton width={220} height={12} />;
}

/** The lines a loaded head draws under its sentence (chips, the result, its keys), by height, so the cards start where they will. */
const HEAD_ROWS: Partial<Record<ChTourView, { phone: number[]; desk: number[] }>> = {
  desk: { phone: [28, 43, 44], desk: [] },
  live: { phone: [28, 48, 38], desk: [28, 38] },
  lineup: { phone: [56], desk: [24, 36] },
  compare: { phone: [], desk: [70] },
};

/**
 * The loading state at the view's final geometry (CH-16401): the head with its title where that is already known and bars
 * where it isn't, then the view's own body blocks, in place, marked busy.
 */
export function TourLoading({ view, phone, title, className, children }: { view: ChTourView; phone: boolean; title: string; className?: string; children: ReactNode }) {
  // The three views under the head's switch draw it, held, at the view the address names (TourViewSwitch).
  // Beside it, where the loaded head puts Add event (its quiet key on all three views), so the switch stands where it will: the head's
  // actions sit at its right edge on a desk, and the switch slides left when a button arrives beside it. Link rounds, which Events
  // shows only when there is something to link, is held when this device last saw it there (rememberTourLinks).
  const paths = useTourPaths();
  const path = usePathname();
  const links = useSyncExternalStore(noSubscribe, readTourLinks, () => false);
  const held = SWITCHED.has(view) ? (
    <>
      <TourViewSwitch current={view as 'home' | 'compare' | 'history'} phone={phone} held />
      {!phone && view === 'home' && links && <Skeleton width={150} height={36} radius={12} />}
      {!phone && <Skeleton width={108} height={36} radius={12} />}
    </>
  ) : null;
  const known = knownTitle(view, title);
  const line = waitingLine(view, title, phone);
  const event = view === 'player' && title !== 'Tournaments';
  // The way back stands in the bar while the page is read, as it will once it lands: an event's own pages go to the event.
  const eventId = /\/tournaments\/([0-9a-f-]{36})\/[a-z]+/i.exec(path ?? '')?.[1];
  const back = eventId ? { label: 'Event', href: paths.desk(eventId) } : { label: 'Tournaments', href: paths.home() };
  const rows = (event ? (phone ? [24, 24] : [41]) : (HEAD_ROWS[view]?.[phone ? 'phone' : 'desk'] ?? [])).map((h, i) => (
    <Skeleton key={i} width={h === 44 || h === 48 ? '100%' : h > 50 ? '80%' : 240} height={h} radius={12} />
  ));
  return (
    <TourMain view={view} phone={phone} busy label={`Loading ${title.toLowerCase()}`} className={'ch-tour--skel' + (className ? ` ${className}` : '')}>
      {phone ? (
        <>
          {/* The bar keeps Add event's plus through a switch, still, where the loaded views draw it. */}
          {(DETAIL_VIEWS.has(view) || event) && <TourPhoneTop phone title={title} back={back} />}
          {SWITCHED.has(view) && (
            <PhoneTop
              heading={false}
              start
              title={title}
              action={
                <span className="ch-pbar__icon" aria-hidden="true">
                  <Icon icon={Plus} size={20} />
                </span>
              }
            />
          )}
          {/* The phone's head is the kit's PageIntro (TourHead above): the eyebrow's line where the view has one (New event
              and Link rounds have none), then the large title's own block, so the title stands where it will and the bar
              hides its copy while loading as it does once the page lands (CONS-13). The view switch under it is the real
              one, held, as TourHead draws it in its actions row. */}
          <header className="ch-intro ch-tour-intro ch-head--home" aria-hidden="true">
            {view !== 'form' && view !== 'links' && (
              <span className="ch-intro__eyebrow">
                <Skeleton width={150} height={13} />
              </span>
            )}
            <span className="ch-intro__row">
              {known ? (
                <div className="ch-large-title ch-intro__title" data-ch-large-title="">
                  {known}
                </div>
              ) : (
                <LargeTitleSkeleton width={200} className="ch-intro__title" />
              )}
            </span>
            {line && <p className="ch-intro__brief">{line}</p>}
          </header>
          {rows}
          {held && <div className="ch-tour-head__a">{held}</div>}
        </>
      ) : (
        <>
          {/* An event's own pages open with the way back over the head: its line is held, so the head stands on the detail
              pages' line while loading as it does once the page lands. */}
          {(DETAIL_VIEWS.has(view) || event) && (
            <span className="ch-tour-crumb" aria-hidden="true">
              <Skeleton width={90} height={12} />
            </span>
          )}
          <header className="ch-tour-head ch-head--home" data-canopy-head="tight">
            <div className="ch-tour-head__t">
              {/* The eyebrow's own line and the title's (tournaments.css), so both stand where the loaded ones do. */}
              <span className="ch-tour-head__k">
                <Skeleton width={150} height={13} />
              </span>
              {known ? (
                <span className="ch-tour-head__known" aria-hidden="true">
                  {known}
                </span>
              ) : (
                <SkelLine line={41} bar={30} width={300} />
              )}
              {line && <p className="ch-head__meta">{line}</p>}
            </div>
            {held && <div className="ch-tour-head__a">{held}</div>}
          </header>
          {rows}
        </>
      )}
      {children}
    </TourMain>
  );
}

/** The page failure (CH-16201): the head stays, then "Tournaments didn’t load" with Try again. */
export function TourFailed({ view, phone, id, eyebrow, title, className }: { view: ChTourView; phone: boolean; id: string; eyebrow: ReactNode; title: ReactNode; className?: string }) {
  const paths = useTourPaths();
  // Events, Compare and History are the section itself; every other page came from there, and keeps its way back.
  const root = title === 'Tournaments' || title === 'Compare' || title === 'History';
  return (
    <TourMain view={view} phone={phone} labelledBy={id} className={className}>
      <TourPhoneTop phone={phone} title={root || typeof title !== 'string' ? 'Tournaments' : title} back={root ? undefined : { label: 'Tournaments', href: paths.home() }} />
      <TourHead id={id} phone={phone} crumb={phone || root ? undefined : <TourCrumb data-ctl="CTL-P016-178" href={paths.home()} />} eyebrow={eyebrow} title={title} />
      <EmptyState size="page" tone="danger" code="CH-16201" title="Tournaments didn’t load" body="Nothing is lost. Your events and scores are still saved; try again." />
    </TourMain>
  );
}

/** Load gate: the skeleton, the failure, or the view. */
export function tourGate(load: ChTourLoad | undefined, states: { loading: () => ReactNode; failed: () => ReactNode; ready: () => ReactNode }): ReactNode {
  if (load === 'loading') return states.loading();
  if (load === 'failed') return states.failed();
  return states.ready();
}

const CHIP: Record<'ok' | 'warn' | 'live', BadgeTone> = { ok: 'positive', warn: 'warning', live: 'accent' };

/** A small pill in the shared Badge: neutral, positive (confirmed, complete), warning (provisional, missing data) or live. */
export function TourChip({ tone, dot = false, children }: { tone?: 'ok' | 'warn' | 'live'; dot?: boolean; children: ReactNode }) {
  return (
    <Badge tone={tone && CHIP[tone]} dot={dot}>
      {children}
    </Badge>
  );
}

/** Where an event is, in the words every screen uses (lib/event-state.ts). */
export function TourState({ show, viewer = 'coach', cancelled = false }: { show: ChTourEvent['show']; viewer?: ChEventViewer; /** Every round is cancelled: said in place of the state, which would read Finished. */ cancelled?: boolean }) {
  if (cancelled) return <Badge tone="neutral">Cancelled</Badge>;
  const state = tournamentState(show);
  return (
    <Badge tone={eventStateTone(state, viewer)} dot={state !== 'upcoming'}>
      {eventStateWord(state, viewer)}
    </Badge>
  );
}

/**
 * A titled card on every Tournaments view: the shared Tile, with a sentence under the title where the numbers need one
 * (`note`) and a short count at the head's end (`count`). The title keeps its own id, so a page can name it.
 */
export function TourCard({ id, title, icon, rank, count, note, actions, flush, className, children }: { id: string; /** Names the widget, in the brass seat. */ icon?: LucideIcon; /** `lead` for the one card that answers the page's question, `rim` for the next where a green card leads. */ rank?: 'lead' | 'rim'; title: ReactNode; count?: ReactNode; note?: ReactNode; actions?: ReactNode; flush?: boolean; className?: string; children?: ReactNode }) {
  return (
    <Tile title={<span id={`${id}-t`}>{title}</span>} icon={icon} rank={rank} meta={count} action={actions || undefined} flush={flush} className={'ch-tour-card ch-br-empty' + (className ? ` ${className}` : '')}>
      {note != null && note !== false && <p className="ch-tour-note">{note}</p>}
      {children}
    </Tile>
  );
}

/** A to-par in the team's ink, the gain only under par (MOTION-AND-VISUAL 4.7). */
export function ToPar({ value, className }: { value: number | null | undefined; className?: string }) {
  const under = value != null && value < 0;
  return <span className={'ch-num' + (under ? ' ch-tour-under' : '') + (className ? ` ${className}` : '')}>{formatToPar(value)}</span>;
}

/** Shot-data coverage: a short bar and "11 of 15", or "Scorecards only". */
export function Coverage({ withShots, of }: { withShots: number; of: number }) {
  const pct = of ? Math.round((withShots / of) * 100) : 0;
  return (
    <span className="ch-tour-cov">
      <span className="ch-tour-cov__bar" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </span>
      <span className="ch-num">{withShots ? `${withShots} of ${of}` : 'Scorecards only'}</span>
    </span>
  );
}
