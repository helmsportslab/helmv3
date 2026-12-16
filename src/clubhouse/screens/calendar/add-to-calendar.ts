'use client';

import { useEffect, useState } from 'react';
import { getCalendarFeeds } from '@/app/golf/actions/calendar-feeds';
import type { CalendarEventDraft } from '@/lib/native/helm-bridge';
import { addEventToCalendar, hasShellCapability } from '@/lib/native/helm-shell';
import { isNativeApp } from '@/lib/utils/capacitor';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import type { ChCalEvent } from './model';

/**
 * Handing events to the person's own calendar app (owner picks NA-5 and NA-6, 3 Dec 2026).
 *
 * NA-5, Subscribe: a feed link opened as `webcal://` is Calendar's own Subscribe prompt on an iPhone, an iPad or a Mac,
 * so Subscribe opens it instead of copying the link. Elsewhere (Windows, Android) a webcal link may open nothing, so the
 * sheet keeps Copy link and offers Subscribe only where Apple's Calendar answers.
 *
 * In the app, only on a build with `webcalV1` (native premium pass, 2026-12-16). Capacitor hands a top-level navigation
 * to iOS only when its host is not in `allowNavigation` (WebViewDelegationHandler.decidePolicyFor): a feed's webcal link
 * carries helmsportslabs.com, which is allowed, so an older build's WebView tries to load it itself and nothing opens.
 * Builds from the premium pass open webcal links with `UIApplication.shared.open` (HelmLinksPlugin's
 * `shouldOverrideLoad`, GolfBridgeViewController.swift); older ones keep Copy link.
 *
 * NA-6, Add to Calendar: one event as a calendar file (/api/calendar/events/<id>/ics, the calendar page's access). In
 * Safari a `text/calendar` answer opens iOS's event preview, with Add. WKWebView shows the file as text, so in the app,
 * on a build with `calendarEventV1` (iOS 17+), the same event (`?format=json`) fills in iOS's own New Event sheet
 * (EventKitUI, through the shell bridge: src/lib/native/helm-shell.ts). Older builds don't offer it.
 */

/** The single-event calendar file. */
export function eventIcsHref(id: string): string {
  return `/api/calendar/events/${encodeURIComponent(id)}/ics`;
}

/** A feed's https URL as the webcal link Calendar subscribes to. */
export function webcalUrl(url: string): string {
  return url.replace(/^https?:/, 'webcal:');
}

/**
 * Whether a webcal link opens Calendar's Subscribe prompt here: Safari on an Apple device (an iPad reports itself as a
 * Mac), and the app on a build that hands webcal links to iOS (above).
 */
export function opensWebcal(nav: Pick<Navigator, 'userAgent'> | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  if (isNativeApp()) return hasShellCapability('webcalV1');
  return !!nav && /iPhone|iPad|iPod|Macintosh/.test(nav.userAgent);
}

/** A full navigation, never the router's: neither a webcal link nor a calendar file is a page. */
export function openInCalendar(url: string): void {
  window.location.assign(url);
}

/** How recently a calendar app must have read a feed for it to count as subscribed. Apps poll about hourly. */
export const LIVE_FEED_DAYS = 7;

/** Whether one of the person's feeds was read by a calendar app lately: then their calendar already has the event. */
export function hasLiveFeed(feeds: ReadonlyArray<{ last_synced_at?: string | null }>, now: number = Date.now()): boolean {
  return feeds.some((f) => !!f.last_synced_at && now - Date.parse(f.last_synced_at) <= LIVE_FEED_DAYS * 86_400_000);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The person's device-local date, YYYY-MM-DD (the team's day differs by at most one at its edges: harmless here). */
function localToday(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Whether this is the app on a build with iOS's New Event sheet (above). */
export function addsInApp(): boolean {
  return isNativeApp() && hasShellCapability('calendarEventV1');
}

/**
 * Whether an event's peek offers Add to Calendar: a real team event (not a class, busy time or trip), not cancelled, not
 * over, on the web or in an app build that has it (`inApp`), and only when the person's calendar doesn't already have it
 * through a live feed (`live` is null while that is being read: not offered yet).
 */
export function offersAddToCalendar(
  e: ChCalEvent,
  live: boolean | null,
  now: Date = new Date(),
  native: boolean = isNativeApp(),
  inApp: boolean = native && addsInApp(),
): boolean {
  if ((native && !inApp) || live !== false) return false;
  if (e.type === 'class' || e.type === 'busy' || e.trip || e.cancelled || !UUID.test(e.id)) return false;
  return (e.span?.to ?? e.date) >= localToday(now);
}

let feedsRead: Promise<boolean> | null = null;

/** Test-only: forget the session's reading. */
export function __resetLiveFeedForTests(): void {
  feedsRead = null;
}

/** Called after a feed is created, replaced or removed (SubscribeSheet), so the next peek reads the links again. */
export function forgetLiveFeed(): void {
  feedsRead = null;
}

/**
 * Whether the person has a live feed, read once a session (the calendar page's peeks share it). A failed read counts as
 * none, so the item is offered: adding an event twice is the smaller harm than never offering it. In the app only on a
 * build that can add an event (`addsInApp`).
 */
export function useLiveFeed(): boolean | null {
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    if (isNativeApp() && !addsInApp()) return;
    let on = true;
    // Through a resolved promise, so a call that throws at once lands in the catch like one that rejects.
    feedsRead ??= Promise.resolve()
      .then(() => getCalendarFeeds())
      .then((r) => (r?.success ? hasLiveFeed(r.data ?? []) : false))
      .catch((err) => {
        chReport(err, { surface: 'calendar.addToCalendar', severity: 'low' });
        return false;
      });
    void feedsRead.then((v) => {
      if (on) setLive(v);
    });
    return () => {
      on = false;
    };
  }, []);
  return live;
}

/**
 * The app's Add to Calendar (NA-6): reads the event as the calendar file gives it, then opens iOS's New Event sheet
 * filled in. Saved is the person's own write landing: `success`. Cancelled is silent (they chose it). A failure to read
 * or to open says so through `onFailed` (the peek's toast) with an error haptic.
 */
export async function addToCalendarInApp(id: string, onFailed: () => void): Promise<void> {
  let draft: CalendarEventDraft | null = null;
  try {
    const r = await fetch(`${eventIcsHref(id)}?format=json`, { credentials: 'same-origin', cache: 'no-store' });
    if (r.ok) draft = (await r.json()) as CalendarEventDraft;
    else chReport(new Error(`event read ${r.status}`), { surface: 'calendar.addToCalendar', action: 'readInApp', severity: 'low' });
  } catch (err) {
    chReport(err, { surface: 'calendar.addToCalendar', action: 'readInApp', severity: 'low' });
  }
  const outcome = draft ? await addEventToCalendar(draft) : 'failed';
  if (outcome === 'saved') haptic('success');
  else if (outcome === 'failed' || outcome === null) {
    haptic('error');
    onFailed();
  }
}
