import type { BrowserOptions } from '@sentry/nextjs';
import { isSharingUsage, onUsageShare, usageShareNow, type UsageShare } from './usage-share';

/**
 * Sentry and "Share how I use the app" (settings-11). The switch says crash reports are always sent, and that which pages a
 * person opens and what they tap go only after a yes. Sentry sends both kinds, so this file tells them apart in the browser:
 *
 * - Always sent: errors with their trail, the masked last minute of screen before one, counts of crash-free visits, the
 *   browser's error log, and a problem a person reports.
 * - Only after a yes: everything else. Today that is page load, page change and tap timings (they carry the page and the
 *   person's id), profiles, metrics, and recordings of ordinary visits.
 *
 * It sits where everything leaves the browser and lists what may go, so a kind Sentry adds later waits for a yes too. While
 * the choice is still being read it counts as no.
 */

type Transport = ReturnType<NonNullable<BrowserOptions['transport']>>;
type Envelope = Parameters<Transport['send']>[0];

/** What goes without a yes. An attachment and a recording's parts belong to the error or report they travel with. */
const ALWAYS_SENT = new Set(['event', 'attachment', 'session', 'sessions', 'feedback', 'user_report', 'log', 'client_report', 'replay_event', 'replay_recording']);

/** The part of Sentry's recorder used here. */
export interface Recorder {
  getReplayId(): string | undefined;
  getRecordingMode(): 'session' | 'buffer' | undefined;
  flush(): Promise<void>;
  stop(options?: { flush?: boolean }): Promise<void>;
  startBuffering(): void;
}

/** A recording's first part is the minute before a crash (or a reported problem). Every later part is the visit going on. */
function isOrdinaryRecording(event: unknown): boolean {
  const { replay_type, segment_id } = (event ?? {}) as { replay_type?: unknown; segment_id?: unknown };
  return replay_type !== 'buffer' || segment_id !== 0;
}

/** What of this may go without a yes; null when nothing of it may. */
export function withoutUsage(envelope: Envelope): Envelope | null {
  const [headers, items] = envelope as unknown as [unknown, Array<[{ type?: string }, unknown]>];
  const recording = items.find(([item]) => item.type === 'replay_event');
  if (recording && isOrdinaryRecording(recording[1])) return null;
  const kept = items.filter(([item]) => ALWAYS_SENT.has(item.type ?? ''));
  if (kept.length === items.length) return envelope;
  return kept.length > 0 ? ([headers, kept] as unknown as Envelope) : null;
}

/** Sentry's own sender, asked first whether the person shares. `onHeldRecording` runs when a visit's recording was held back. */
export function sendOnlyWithAYes(transport: Transport, onHeldRecording: () => void): Transport {
  return {
    ...transport,
    send: (envelope) => {
      if (isSharingUsage()) return transport.send(envelope);
      const allowed = withoutUsage(envelope);
      if (allowed) return transport.send(allowed);
      const items = envelope[1] as unknown as Array<[{ type?: string }]>;
      if (items.some(([item]) => item.type === 'replay_event')) onHeldRecording();
      return Promise.resolve({});
    },
  };
}

/** Whether this visit is one of the few recorded whole. The recording's own id decides, so a reload doesn't draw again. */
function isDrawn(id: string | undefined, rate: number): boolean {
  return !!id && parseInt(id.slice(0, 8), 16) / 2 ** 32 < rate;
}

/** Back to keeping only the last minute, on the device, for the next crash. Nothing waiting is sent. */
async function keepOnlyTheLastMinute(recorder: Recorder | undefined): Promise<void> {
  if (recorder?.getRecordingMode() !== 'session') return;
  await recorder.stop({ flush: false });
  recorder.startBuffering();
}

/**
 * Keeps the recorder to the choice. It starts by holding only the last minute on the device. A yes lets the usual share of
 * visits be recorded whole; a no, or a crash without a yes, puts it back to the last minute.
 */
export function followTheChoice(recorder: () => Recorder | undefined, rate: number): { arrived: () => void; held: () => void; stop: () => void } {
  const obey = (choice: UsageShare) => {
    const r = recorder();
    if (choice === 'reading' || !r) return;
    if (choice !== 'on') return void keepOnlyTheLastMinute(r);
    if (r.getRecordingMode() === 'buffer' && isDrawn(r.getReplayId(), rate)) void r.flush();
  };
  return {
    // The recorder is fetched after the page is up, often after the choice was read, so it is asked again then.
    arrived: () => obey(usageShareNow()),
    // After this send is done: stopping the recorder inside its own send would cut the send off.
    held: () => void setTimeout(() => obey(usageShareNow()), 0),
    stop: onUsageShare(obey),
  };
}
