/**
 * The shell bridge, the page's side (native premium pass, 2026-12-16).
 *
 * The iPhone app's native side (ios/App/App/GolfBridgeViewController.swift, "The shell bridge") installs a `helmBridge`
 * WKScriptMessageHandler and announces what it answers at document start as `window.__helmNative.caps`. This module
 * gives the page the typed client of contract v1 (helm-bridge.ts) over that handler, and one small function per thing
 * the page asks for: the app icon's badge, the Home Screen quick actions, keeping the screen on while scoring, and
 * Add to Calendar.
 *
 * Old App Store binaries run new web code: every function here first checks the capability the installed binary
 * announces (`hasShellCapability`, synchronous, true exactly where the Swift is) and otherwise does nothing. Nothing
 * here throws; a failed call is reported as `null` or `false`, and the page keeps its web behaviour.
 */
import { HelmBridge, type CalendarEventDraft, type Capability, type QuickActionItem } from './helm-bridge';

/** The handler name native registers (HelmShellMessageHandler.name). */
export const SHELL_HANDLER = 'helmBridge';

interface MessageHandler {
  postMessage(body: unknown): void;
}

interface ShellWindow {
  webkit?: { messageHandlers?: Record<string, MessageHandler | undefined> };
  __helmNative?: { bridge?: number; caps?: readonly string[] };
  __helmBridge?: { receive(raw: string): void };
}

function shellWindow(): ShellWindow | null {
  return typeof window === 'undefined' ? null : (window as unknown as ShellWindow);
}

function handler(): MessageHandler | null {
  const h = shellWindow()?.webkit?.messageHandlers?.[SHELL_HANDLER];
  return h && typeof h.postMessage === 'function' ? h : null;
}

/** True when the installed binary answers `cap` on the shell bridge. False on the web and on builds without it. */
export function hasShellCapability(cap: Capability): boolean {
  if (!handler()) return false;
  const caps = shellWindow()?.__helmNative?.caps;
  return Array.isArray(caps) && caps.includes(cap);
}

let client: HelmBridge | null = null;

/** How long Add to Calendar waits for the person to save or cancel iOS's sheet. */
export const CALENDAR_SHEET_TIMEOUT_MS = 30 * 60 * 1000;

/** The one client for this page, with `window.__helmBridge.receive` wired to it; null where there is no handler. */
export function shellBridge(): HelmBridge | null {
  const w = shellWindow();
  if (!w || !handler()) return null;
  if (!client) {
    const created = new HelmBridge({ post: (message) => handler()?.postMessage(message) });
    w.__helmBridge = { receive: (raw: string) => created.receive(raw) };
    client = created;
  }
  return client;
}

async function call<T>(cap: Capability, run: (bridge: HelmBridge) => Promise<T>): Promise<T | null> {
  if (!hasShellCapability(cap)) return null;
  const bridge = shellBridge();
  if (!bridge) return null;
  try {
    return await run(bridge);
  } catch {
    return null;
  }
}

/** The app icon's badge: the person's unread messages (0 clears it). Resolves true when native took it. */
export async function setAppBadge(count: number): Promise<boolean> {
  const n = Number.isFinite(count) ? Math.max(0, Math.min(9999, Math.floor(count))) : 0;
  return (await call('badgeV1', (b) => b.call('badge.set', { count: n }).then(() => true))) ?? false;
}

/** Replaces the Home Screen quick actions (iOS shows four). An empty list removes them (sign-out). */
export async function setQuickActions(items: ReadonlyArray<QuickActionItem>): Promise<boolean> {
  return (await call('quickActionsV1', (b) => b.call('quickActions.set', { items: items.slice(0, 4) }).then(() => true))) ?? false;
}

/** Reads (no argument) or sets whether the screen stays on while scoring. Null where the build doesn't have it. */
export async function keepAwakeWhileScoring(enabled?: boolean): Promise<boolean | null> {
  const r = await call('keepAwakeV1', (b) => b.call('screen.keepAwake', enabled === undefined ? {} : { enabled }));
  return r ? r.enabled : null;
}

/**
 * Opens iOS's New Event sheet with the event filled in. 'saved' or 'cancelled' by the person; 'failed' when the build
 * has it but the call failed; null where the build doesn't have it. Waits as long as the sheet is open.
 */
export async function addEventToCalendar(draft: CalendarEventDraft): Promise<'saved' | 'cancelled' | 'failed' | null> {
  if (!hasShellCapability('calendarEventV1')) return null;
  const bridge = shellBridge();
  if (!bridge) return null;
  try {
    // The sheet is the person's: it may stay open a while (the bridge's 8 s is for answers, not for people).
    const r = await bridge.call('calendar.addEvent', draft, CALENDAR_SHEET_TIMEOUT_MS);
    return r.saved ? 'saved' : 'cancelled';
  } catch {
    return 'failed';
  }
}

/**
 * Sign-out: the next person on this phone sees neither the last person's quick actions nor their unread count on the
 * icon. Never rejects, and does nothing on the web or on a build without the shell bridge.
 */
export async function clearShellForSignOut(): Promise<void> {
  await Promise.all([setQuickActions([]), setAppBadge(0)]);
}

/** Test-only: forget the client. */
export function __resetShellBridgeForTests(): void {
  client = null;
}
