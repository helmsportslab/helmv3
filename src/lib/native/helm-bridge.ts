/**
 * Helm web <-> native bridge, contract v1.
 *
 * One file defines every message that crosses the WKWebView boundary. The web app imports
 * the types and the client; the Swift side implements the same method names and payloads
 * (see docs in the roadmap, "Bridge contract"). A change here is a change to both sides.
 *
 * Transport: web -> native via window.webkit.messageHandlers.helmBridge.postMessage(json)
 * native -> web via window.__helmBridge.receive(json) (evaluateJavaScript on the main actor).
 * Both directions carry the envelopes below, serialised as JSON strings.
 */

export const BRIDGE_VERSION = 1 as const;

/** Mirrors src/lib/native/capabilities.ts. A feature is usable only when native reports it. */
export type Capability =
  | 'coreHapticsV1'
  | 'hapticsV2'
  | 'liquidGlassV1'
  | 'badgeV1'
  | 'liveActivityV1'
  | 'notificationActionsV1'
  | 'calendarEventV1'
  | 'nativeChromeV1'
  | 'nativeSheetV1'
  | 'nativeMenuV1'
  | 'widgetsV1'
  | 'appIntentsV1'
  | 'spotlightV1'
  /** Native premium pass (2026-12-16), ios/App/App/GolfBridgeViewController.swift: Home Screen quick actions. */
  | 'quickActionsV1'
  /** The screen stays on while a round is being scored (Settings › This device turns it off). */
  | 'keepAwakeV1'
  /** A calendar feed's webcal:// link opens Calendar's own Subscribe prompt (NA-5). */
  | 'webcalV1'
  /** The screen open now is offered to the person's Mac or iPad (Handoff). Native only; nothing for the page to call. */
  | 'handoffV1';

/**
 * The haptic vocabulary: the same list as `CH_HAPTICS` in src/clubhouse/lib/haptics.ts and `HelmHapticsMath.kinds` in
 * ios/App/App/HelmHapticsPlugin.swift (haptics plan §4.1). Names describe meaning, never strength; native owns the
 * pattern. Today it travels on the `helmHaptic` handler (src/lib/native/helm-haptics.ts), not this envelope.
 */
export type HapticName =
  | 'select' // a picker, segment, switch, choice or checkbox changing
  | 'press' // a committing primary key with no outcome after it
  | 'commit' // a drag-drop commit, a shot logged
  | 'threshold' // a threshold crossed mid-gesture: a pull armed, a swipe armed
  | 'lift' // a long press lifting a thing, a drag picked up
  | 'snap' // a drag snapping to a detent, slot or end stop
  | 'settle' // a soft landing: a sheet dragged shut
  | 'success' // a write the person made landed
  | 'warning' // a confirmed destructive action, a write refused offline
  | 'error' // a write the person made failed
  | 'holed' // signature: a hole's score saved with the ball holed
  | 'posted'; // signature: a round posted

export type TabId = 'home' | 'roster' | 'rounds' | 'schedule' | 'more' | (string & {});

export type ChromeConfig = {
  /** Native tab bar. Omit to hide it (full-screen flows). */
  tabs?: ReadonlyArray<{ id: TabId; title: string; symbol: string; route: string; badge?: number | null }>;
  selected?: TabId;
  /** Native navigation bar. */
  nav?: {
    title: string;
    largeTitle?: boolean;
    back?: boolean;
    actions?: ReadonlyArray<{ id: string; symbol: string; label: string; menu?: MenuSpec }>;
  };
  /** Web draws behind native chrome; these are the insets native expects the page to honour. */
  scrollEdge?: 'automatic' | 'soft' | 'hard';
};

export type SheetDetent = 'small' | 'medium' | 'large' | { fraction: number };

export type SheetSpec = {
  id: string;
  /** Route the sheet web content loads (rendered in its own WKWebView). */
  route: string;
  title?: string;
  detents: ReadonlyArray<SheetDetent>;
  grabber?: boolean;
  dismissible?: boolean;
};

export type MenuItem = {
  id: string;
  title: string;
  symbol?: string;
  destructive?: boolean;
  disabled?: boolean;
  children?: ReadonlyArray<MenuItem>;
};
export type MenuSpec = { title?: string; items: ReadonlyArray<MenuItem> };

export type LiveActivityState = {
  kind: 'round' | 'game';
  title: string;
  subtitle?: string;
  progress?: number;
  values: Record<string, string | number>;
};

/** A Home Screen quick action: a `/golf/…` route and an SF Symbol name. */
export type QuickActionItem = { title: string; subtitle?: string; symbol?: string; route: string };
/**
 * One event for iOS Calendar. Timed: ISO instants. All-day: its first and last days (inclusive), YYYY-MM-DD, placed on
 * the phone's own calendar. `url` is a `/golf/…` route back to the event in Helm.
 */
export type CalendarEventDraft =
  | { title: string; location?: string | null; allDay: false; start: string; end?: string | null; url?: string }
  | { title: string; location?: string | null; allDay: true; startDay: string; endDay?: string | null; url?: string };
export type SpotlightItem = { id: string; title: string; subtitle?: string; route: string; keywords?: string[] };

/** Widget data is written by the web app and read by the widget extension from the App Group container. */
export type SnapshotKey = 'nextLesson' | 'todayDrill' | 'streak' | (string & {});

export type PermissionKind = 'notifications' | 'location' | 'camera' | 'photos';
export type PermissionStatus = 'granted' | 'denied' | 'undetermined' | 'restricted' | 'provisional';

/** Web -> native calls. */
export interface BridgeMethods {
  'bridge.hello': {
    params: { webVersion: string };
    result: { bridge: typeof BRIDGE_VERSION; build: number; os: string; capabilities: Capability[] };
  };
  'chrome.configure': { params: ChromeConfig; result: void };
  'chrome.setBadge': { params: { tab: TabId; count: number | null }; result: void };
  /** The app icon's badge: unread messages. 0 clears it. (badgeV1) */
  'badge.set': { params: { count: number }; result: void };
  /** Replaces the Home Screen quick actions (at most 4 are kept); an empty list removes them. (quickActionsV1) */
  'quickActions.set': { params: { items: ReadonlyArray<QuickActionItem> }; result: { count: number } };
  /** Keep the screen on while scoring: `{ enabled }` sets it, `{}` reads it. (keepAwakeV1) */
  'screen.keepAwake': { params: { enabled?: boolean }; result: { enabled: boolean } };
  /** iOS's own New Event sheet, filled in; resolves when the person saves or cancels. (calendarEventV1, iOS 17+) */
  'calendar.addEvent': { params: CalendarEventDraft; result: { saved: boolean } };
  'haptic.play': { params: { name: HapticName }; result: void };
  'sheet.present': { params: SheetSpec; result: { id: string } };
  'sheet.dismiss': { params: { id: string }; result: void };
  'menu.present': { params: MenuSpec & { anchor?: { x: number; y: number } }; result: { selected: string | null } };
  'share.present': { params: { url?: string; text?: string }; result: { completed: boolean } };
  'live.start': { params: LiveActivityState; result: { id: string } };
  'live.update': { params: { id: string; state: LiveActivityState }; result: void };
  'live.end': { params: { id: string; final?: LiveActivityState }; result: void };
  'snapshot.write': { params: { key: SnapshotKey; value: unknown; reloadTimelines?: boolean }; result: void };
  'spotlight.index': { params: { items: ReadonlyArray<SpotlightItem> }; result: void };
  'permission.request': { params: { kind: PermissionKind }; result: { status: PermissionStatus } };
  'permission.status': { params: { kind: PermissionKind }; result: { status: PermissionStatus } };
}

export type Appearance = {
  scheme: 'light' | 'dark';
  highContrast: boolean;
  reduceMotion: boolean;
  reduceTransparency: boolean;
  boldText: boolean;
  contentSize: string;
};

/** Native -> web events. */
export interface BridgeEvents {
  'tab.selected': { tab: TabId; reselect: boolean };
  'nav.back': Record<string, never>;
  'nav.action': { id: string };
  'sheet.dismissed': { id: string; reason: 'swipe' | 'button' | 'programmatic' };
  'appearance.changed': Appearance;
  'link.opened': { route: string; source: 'push' | 'widget' | 'spotlight' | 'intent' | 'universal' };
  'live.token': { activityId: string; token: string; kind: 'update' | 'pushToStart' };
  'network.changed': { online: boolean; expensive: boolean };
  'keyboard.changed': { visible: boolean; height: number };
}

export type MethodName = keyof BridgeMethods;
export type EventName = keyof BridgeEvents;

export type RequestEnvelope<M extends MethodName = MethodName> = {
  v: typeof BRIDGE_VERSION;
  kind: 'request';
  id: string;
  method: M;
  params: BridgeMethods[M]['params'];
};

export type ResponseEnvelope =
  | { v: typeof BRIDGE_VERSION; kind: 'response'; id: string; ok: true; result: unknown }
  | { v: typeof BRIDGE_VERSION; kind: 'response'; id: string; ok: false; error: { code: BridgeErrorCode; message: string } };

export type EventEnvelope<E extends EventName = EventName> = {
  v: typeof BRIDGE_VERSION;
  kind: 'event';
  name: E;
  payload: BridgeEvents[E];
};

export type Envelope = RequestEnvelope | ResponseEnvelope | EventEnvelope;

export type BridgeErrorCode = 'unsupported' | 'invalid_params' | 'denied' | 'cancelled' | 'timeout' | 'internal';

export class BridgeError extends Error {
  constructor(
    readonly code: BridgeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'BridgeError';
  }
}

export interface Transport {
  post(message: string): void;
}

type Pending = { resolve: (v: unknown) => void; reject: (e: unknown) => void; timer: ReturnType<typeof setTimeout> };
type Listener<E extends EventName> = (payload: BridgeEvents[E]) => void;

/**
 * Typed client. Construct once. If the app runs in a plain browser (no transport),
 * every call rejects with 'unsupported' and callers fall back to web behaviour.
 */
export class HelmBridge {
  private readonly pending = new Map<string, Pending>();
  private readonly listeners = new Map<EventName, Set<Listener<EventName>>>();
  private caps = new Set<Capability>();
  private seq = 0;

  constructor(
    private readonly transport: Transport | null,
    private readonly timeoutMs = 8000,
  ) {}

  /** Handshake. Resolves the capability set; call once at startup. */
  async hello(webVersion: string): Promise<ReadonlySet<Capability>> {
    const r = await this.call('bridge.hello', { webVersion });
    this.caps = new Set(r.capabilities);
    return this.caps;
  }

  has(capability: Capability): boolean {
    return this.caps.has(capability);
  }

  /** `timeoutMs` overrides the client's for one call: a request that waits on a person (a sheet) gets longer. */
  call<M extends MethodName>(method: M, params: BridgeMethods[M]['params'], timeoutMs = this.timeoutMs): Promise<BridgeMethods[M]['result']> {
    if (!this.transport) return Promise.reject(new BridgeError('unsupported', 'no native transport'));
    const id = `w${++this.seq}`;
    const envelope: RequestEnvelope<M> = { v: BRIDGE_VERSION, kind: 'request', id, method, params };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new BridgeError('timeout', `${method} timed out`));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      this.transport?.post(JSON.stringify(envelope));
    });
  }

  on<E extends EventName>(name: E, listener: Listener<E>): () => void {
    const set = this.listeners.get(name) ?? new Set();
    set.add(listener as Listener<EventName>);
    this.listeners.set(name, set);
    return () => set.delete(listener as Listener<EventName>);
  }

  /** Native calls this with a JSON string. Malformed or foreign-version messages are dropped. */
  receive(raw: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!isEnvelope(msg)) return;
    if (msg.kind === 'response') {
      const p = this.pending.get(msg.id);
      if (!p) return;
      clearTimeout(p.timer);
      this.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(new BridgeError(msg.error.code, msg.error.message));
    } else if (msg.kind === 'event') {
      this.listeners.get(msg.name)?.forEach((l) => l(msg.payload as never));
    }
  }
}

export function isEnvelope(x: unknown): x is Envelope {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  if (o.v !== BRIDGE_VERSION) return false;
  if (o.kind === 'response') return typeof o.id === 'string' && typeof o.ok === 'boolean';
  if (o.kind === 'event') return typeof o.name === 'string' && 'payload' in o;
  if (o.kind === 'request') return typeof o.id === 'string' && typeof o.method === 'string';
  return false;
}
