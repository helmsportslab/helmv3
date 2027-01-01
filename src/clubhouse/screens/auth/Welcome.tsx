'use client';

import { ArrowRight, CalendarDays, ChevronDown, ChevronRight, CircleAlert, CircleCheck, ClipboardCheck, Eye, Megaphone, MessageSquare, Sparkles, Users, type LucideIcon } from 'lucide-react';
import { m } from 'motion/react';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { markNotificationRead } from '@/app/golf/actions/unified-notifications';
import type { NotificationCategoryId } from '@/app/golf/actions/unified-notifications-model';
import type { ChArrival } from '../../data/arrival-shape';
import { isDashboardDestination, welcomeDestination, type ChWelcome, type ChWelcomeItem } from '../../data/welcome-shape';
import { haptic } from '../../lib/haptics';
import { useChMotionMode } from '../../lib/reduced-motion';
import { useChPhone } from '../../lib/use-phone';
import { chReport } from '../../lib/track';
import { Button } from '../../ui/Button';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { dropHandoffCurtain } from '../../lib/handoff';
import { markBrandWrite } from '../../shell/BrandWord';
import { HANDOFF_MS, WELCOME_LANDED_MS, WELCOME_PHONE_AUTO_MS, WELCOME_PHONE_CAP_MS, welcomeBody, welcomeCard, welcomeDate, welcomeHint, welcomeItem, welcomeLine1, welcomeMark, welcomeName, welcomeScrim, type AuthCustom } from './auth-motion';
import { Arrival, ArrivalBoundary, ArrivalShapes, handOver, type ArrivalGo } from './Arrival';
import { greetingWord, isDarkSky } from './scene-sky';
import { useLastHereLabel, useLocalDateLabel, useLocalHour, useSkyHour } from './use-hour';
import { useQueryParam } from './use-query-param';
import { fullPrefetchAllowed } from '../../lib/prefetch-guard';
import { useWelcomeStage } from './WelcomeStage';
import { HelmMark } from '../../ui/HelmMark';
import { EMPTY_COPY } from '../../ui/Notices';

const CATEGORY_ICON: Record<NotificationCategoryId, LucideIcon> = {
  messages: MessageSquare,
  events: CalendarDays,
  announcements: Megaphone,
  tasks: ClipboardCheck,
  coachhelm: Sparkles,
  pipeline: Users,
  profile_views: Eye,
};

function WelcomeIcon({ icon }: { icon: LucideIcon }) {
  return (
    <BrassSeat icon={icon} />
  );
}

/** Opening it here is opening it: the bell stops counting it, and it isn't new next time. Never waited for. */
function markRead(read: ChWelcomeItem['read']) {
  if (!read) return;
  const failed = (err: unknown) => chReport(err, { surface: 'auth.welcome', action: 'markRead', severity: 'low' });
  markNotificationRead(read.id, read.source).then((r) => {
    if (!r.success) failed(new Error(r.error ?? 'mark read failed'));
  }, failed);
}

function Item({ item, custom, go }: { item: ChWelcomeItem; custom: AuthCustom; go: ArrivalGo }) {
  const words = (
    <>
      <WelcomeIcon icon={CATEGORY_ICON[item.category] ?? Sparkles} />
      <span className="ch-au-wl-t">
        <b>{item.title}</b>
        {item.body && <em>{item.body}</em>}
      </span>
    </>
  );
  return (
    <m.li variants={welcomeItem} custom={custom}>
      {item.href ? (
        <Link data-ctl="CTL-P015-112" href={item.href} prefetch={false} className="ch-au-wl-row" data-ch-press="" onClick={(e) => {
            markRead(item.read);
            handOver(go, item.href!)(e);
          }}>
          {words}
          <Icon icon={ChevronRight} size={16} className="ch-au-wg__go" />
        </Link>
      ) : (
        <span className="ch-au-wl-row">{words}</span>
      )}
    </m.li>
  );
}

/** The card's empty and failed states (CH-15201, CH-15301, CH-15302): each says what is true and never claims what it could not check. */
function NewsEmpty({ icon, code, title, body, custom }: { icon: LucideIcon; code: string; title: string; body: string; custom: AuthCustom }) {
  return (
    <m.div className="ch-au-wl-empty" variants={welcomeItem} custom={custom} data-ch-code={code}>
      <WelcomeIcon icon={icon} />
      <span className="ch-au-wl-t">
        <b>{title}</b>
        <em>{body}</em>
      </span>
    </m.div>
  );
}

/**
 * /golf/welcome in Clubhouse: the course fills the frame, the camera pushes to
 * the pin, a ball lands, the greeting focuses in and the card says what has
 * happened since the last visit. On a desktop it waits for Continue (or
 * Return); on a phone it carries on by itself once the greeting has landed
 * (Q-137), and Continue still goes sooner. Then it folds the course into the app canvas and hands
 * over. The greeting and the date come off the viewer's clock after hydration
 * (the server draws the reserved lines), and the card is only as true as its
 * reads: a failed read says so.
 */
export function Welcome({ data, arrival = null, navigate }: { data: ChWelcome; /** The next event, and the last round or the team's week: read beside the greeting and streamed in after it. */ arrival?: Promise<ChArrival | null> | ChArrival | null; /** The preview and the tests replace where Continue goes. */ navigate?: (to: string) => void }) {
  const router = useRouter();
  const stage = useWelcomeStage();
  const next = useQueryParam('next');
  const motion = useChMotionMode();
  const reduced = motion !== 'full';
  const phone = useChPhone();
  const hour = useLocalHour();
  const sky = useSkyHour();
  const dateLabel = useLocalDateLabel();
  const lastHere = useLastHereLabel(data.lastSeenAt);
  const [armed, setArmed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Someone who has touched the cards, or is moving through them by keyboard, is reading: the phone stops going on by itself.
  const [held, setHeld] = useState(false);
  const reading = { onPointerDown: () => setHeld(true), onFocus: () => setHeld(true) };
  const [cards, setCards] = useState<'coming' | 'here'>(arrival ? 'coming' : 'here');
  const onLanded = useCallback((waiting: boolean) => {
    setCards('here');
    // A reply is being asked for: the page waits for the person, as a desktop does.
    if (waiting) setHeld(true);
  }, []);
  // On a short phone the news is one line until it is opened.
  const [openNews, setOpenNews] = useState(false);
  const shownAt = useRef(0);
  const [clock, setClock] = useState<{ wait: number; run: number } | null>(null);
  const started = useRef(false);
  const timer = useRef<number | null>(null);

  const destination = welcomeDestination(next, data.isAdmin);
  // The fold lands on the dashboard's canvas, so it is drawn only when that is where this goes and it is Clubhouse.
  const clubhouse = data.clubhouseDashboard;

  // The destination is known at mount, so it is fetched while the person reads: in full, data and all (owner,
  // 2026-10-16, "fix the login and animation mechanics"). The default prefetch of a dynamic page stops at its loading
  // boundary, so the dashboard was only asked for when the fold had landed and the empty frame waited a server render
  // (0.7s warm, over 2s cold, in dev). Read in full while the greeting plays, it is ready when Continue is pressed.
  useEffect(() => {
    // Not CoachHelm, which records what it returns as shown (CH-R1): it loads when it is opened.
    if (!navigate && fullPrefetchAllowed(destination)) router.prefetch(destination, { kind: PrefetchKind.FULL });
  }, [router, destination, navigate]);

  // Nothing starts before hydration has settled what the viewer's motion setting is: the text waits a frame.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      shownAt.current = performance.now();
      setArmed(true);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  /** Idempotent: a double tap, or Return on the focused button, starts one hand-off and no more. */
  const leaveFor = useCallback((to: string) => {
    if (started.current) return;
    started.current = true;
    const folds = clubhouse && isDashboardDestination(to) && !reduced;
    // CH-15604, CH-15705: Continue (or Return) commits once and folds the course into the canvas; a finish, so it
    // answers as one (CONS-25: commit is held for a sheet settling, a shot logged and pull-to-refresh).
    haptic('success');
    // The sidebar's wordmark writes itself in once when the app opens from here (owner, 2026-10-16). Only when the fold
    // hands over to the Clubhouse dashboard: left set on the way anywhere else, the ask waited in the tab and the word
    // wrote itself in on some later visit to the dashboard, out of nowhere.
    if (folds) markBrandWrite();
    setLeaving(true);
    stage.begin(folds ? 'fold' : 'fade');
    timer.current = window.setTimeout(
      () => {
        // The fold has landed on an empty canvas: hold that frame over the route change until the dashboard is drawn.
        if (folds) dropHandoffCurtain();
        if (navigate) navigate(to);
        else router.replace(to);
      },
      reduced ? HANDOFF_MS.reducedNavigate : folds ? HANDOFF_MS.navigate : HANDOFF_MS.plain,
    );
  }, [clubhouse, navigate, reduced, router, stage]);
  const proceed = useCallback(() => leaveFor(destination), [leaveFor, destination]);

  // Phone: sign-in flows into the dashboard without a tap (Q-137); the fold still plays.
  useEffect(() => {
    if (!armed || !phone || held) return;
    const since = performance.now() - shownAt.current;
    const wait = cards === 'here' ? Math.max(0, WELCOME_LANDED_MS - since) : 0;
    setClock(cards === 'here' ? { wait, run: WELCOME_PHONE_AUTO_MS } : null);
    const id = window.setTimeout(proceed, cards === 'here' ? wait + WELCOME_PHONE_AUTO_MS : WELCOME_PHONE_CAP_MS);
    return () => window.clearTimeout(id);
  }, [armed, phone, held, cards, proceed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Return on a card or a news row opens that one, not the dashboard.
      if (e.target instanceof Element && e.target.closest('a')) return;
      if (e.key === 'Enter' && !e.defaultPrevented && !e.repeat) proceed();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [proceed]);

  const word = hour === null ? null : greetingWord(hour);
  const named = data.name.status === 'named';
  // Before the viewer's clock is known (the server render and the hydration pass) line 1 holds a non-breaking space, which keeps its height.
  const line1 = word === null ? ' ' : named ? `${word},` : `${word}.`;
  const spoken = word === null ? '' : named ? `${word}, ${data.name.status === 'named' ? data.name.display : ''}.` : `${word}.`;
  // P015-A1: the type flips with the real sky; the greeting above stays on the clock.
  const dark = sky !== null && isDarkSky(sky);
  const custom: AuthCustom = { reduced, fade: motion === 'fade' };
  const { news } = data;

  return (
    <>
      <m.main className="ch-au-wl" aria-label="Welcome" data-dark={dark ? '' : undefined} initial="hidden" animate={leaving ? 'leave' : armed ? 'show' : 'hidden'} custom={custom}>
        {/* Announced once, when the sentence is final: the partial greeting would be two half sentences. */}
        <div className="ch-au-sr" role="status" aria-live="polite" aria-atomic="true" data-ch-code="CH-15803">
          {spoken}
        </div>
        <m.div className="ch-au-wl-scrim" variants={welcomeScrim} custom={custom} />
        <m.div className="ch-au-wl-mark" variants={welcomeMark} custom={custom}>
          <HelmMark size={32} />
          <span>
            Golf<b>Helm</b>
          </span>
        </m.div>
        <m.div className="ch-au-wl-body" variants={welcomeBody} custom={custom}>
          <m.span className="ch-au-wl-date" variants={welcomeDate} custom={custom}>
            {dateLabel}
          </m.span>
          <h1 data-ch-code={named ? undefined : 'CH-15303'}>
            <m.span className="ch-au-wl-l1" variants={welcomeLine1} custom={custom}>
              {line1}
            </m.span>
            {data.name.status === 'named' && (
              <span className="ch-au-wl-l2">
                <m.span variants={welcomeName} custom={custom}>
                  {data.name.display}.
                </m.span>
              </span>
            )}
          </h1>
        </m.div>
        <div className="ch-au-wl-board" {...reading}>
          <m.div className="ch-au-wl-widgets" variants={welcomeCard} custom={custom}>
            <ArrivalBoundary onFailed={onLanded}>
              <Suspense fallback={<ArrivalShapes />}>
                <Arrival load={arrival} go={leaveFor} onLanded={onLanded} />
              </Suspense>
            </ArrivalBoundary>
          </m.div>
          <m.div className="ch-au-wl-news" variants={welcomeCard} custom={{ ...custom, index: 1 }} data-open={openNews || undefined} data-rows={news.items.length || undefined}>
            {!news.failed && news.items.length > 0 && (
              <button data-ctl="CTL-P015-120" type="button" className="ch-au-wl-more" aria-expanded={openNews} aria-controls="ch-au-wl-list" onClick={() => setOpenNews((o) => !o)}>
                <span>
                  <b className="ch-num">{news.items.length}</b> new since you last signed in
                </span>
                <Icon icon={ChevronDown} size={16} />
              </button>
            )}
            <div className="ch-au-wl-news__h">
              <b>{news.first ? 'Your first time in' : 'Since you last signed in'}</b>
              {!news.first && lastHere && <span>{lastHere}</span>}
            </div>
            {news.failed ? (
              <NewsEmpty icon={CircleAlert} code="CH-15201" title="Updates didn’t load" body="They’ll be waiting in your notifications." custom={custom} />
            ) : news.items.length > 0 ? (
              <ul id="ch-au-wl-list">
                {news.items.map((item, i) => (
                  <Item key={item.id} item={item} go={leaveFor} custom={{ ...custom, index: i }} />
                ))}
              </ul>
            ) : news.first ? (
              <NewsEmpty icon={Sparkles} code="CH-15302" title="Your team’s updates will show up here" body="Messages, posted rounds and RSVPs land here each time you sign in." custom={custom} />
            ) : (
              <NewsEmpty icon={CircleCheck} code="CH-15301" title={EMPTY_COPY.feedEmpty} body="Messages, posted rounds and RSVPs since your last visit show up here." custom={custom} />
            )}
          </m.div>
        </div>
        <m.div className="ch-au-wl-foot" variants={welcomeCard} custom={{ ...custom, index: 2 }}>
          <div className="ch-au-wl-cta">
            <Button data-ctl="CTL-P015-043" variant="primary" size="lg" rightIcon={ArrowRight} feel={null} onClick={proceed}>
              Continue
            </Button>
            {/* P015-B3: on the phone the welcome goes on by itself; a brass line draws along Continue's foot over the time
                left, so the page says it will continue, and a tap simply goes now. Still under reduced motion. */}
            {phone && clock && !leaving && !held && (
              <span className="ch-au-wl-auto" style={{ ['--ch-au-auto' as string]: `${clock.run}ms`, ['--ch-au-auto-wait' as string]: `${clock.wait}ms` }} aria-hidden="true" data-reduced={reduced ? '' : undefined} />
            )}
          </div>
          {!phone && (
          <m.span className="ch-au-wl-hint" variants={welcomeHint} custom={custom}>
            or press <kbd>Return</kbd>
          </m.span>
        )}
        </m.div>
      </m.main>
    </>
  );
}
