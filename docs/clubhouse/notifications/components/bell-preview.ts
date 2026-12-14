// Per-kind rich preview for a notification. Pure, no React. Unit-test this file.
// Production rows only carry title/body today. Each preview below needs structured fields in the
// notification's data JSON, written by the server when the notification is created (see SPEC §11).
// When a field is missing, previewFor returns { t: 'plain' } and the card falls back to title + body.
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications';

export type Sender =
  | { kind: 'person'; name: string; initials: string; hue: AvatarHue }
  | { kind: 'system'; name: string }; // CoachHelm AI, a task, a calendar change: shows the kind tile

/** Dark avatar hues; white initials on each are at least 7:1. */
export const AVATAR_HUES = ['#2f5d46', '#5b4a2e', '#3c4f6b', '#6b3f3f', '#4a3b5e'] as const;
export type AvatarHue = (typeof AVATAR_HUES)[number];

export type Preview =
  | { t: 'message'; context: string; quote: string }
  | { t: 'event'; startsAt: string; title: string; timeLabel?: string; place: string; change?: { from: string; to: string }; rsvp?: { going: number; maybe: number; no: number; noReply: number }; note?: string; chip?: string }
  | { t: 'join'; gradYear: number; handicap: number; scoringAvg: number; school: string }
  | { t: 'stat'; label: string; from: string; to: string; delta: string; worse: boolean; series: number[]; span: string }
  | { t: 'score'; event: string; score: number; toPar: string; vsAverage: string; stats: Array<[label: string, value: string]> }
  | { t: 'form'; due: string; status: string; warn: boolean }
  | { t: 'ack'; acknowledged: number; of: number }
  | { t: 'view'; what: string; count: string }
  | { t: 'plain' };

const initialsOf = (name: string): string =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** Stable hue per sender id so a person keeps one colour everywhere. */
export const hueFor = (senderId: string): AvatarHue => {
  let h = 0;
  for (const c of senderId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_HUES[h % AVATAR_HUES.length]!;
};

type Data = Record<string, unknown> | null | undefined;
const str = (d: Data, k: string): string | undefined => (typeof d?.[k] === 'string' ? (d[k] as string) : undefined);
const num = (d: Data, k: string): number | undefined => (typeof d?.[k] === 'number' ? (d[k] as number) : undefined);

export const senderFor = (item: UnifiedNotificationItem & { data?: Data }): Sender => {
  const name = str(item.data, 'sender_name');
  const id = str(item.data, 'sender_id');
  if (name && id) return { kind: 'person', name, initials: initialsOf(name), hue: hueFor(id) };
  return { kind: 'system', name: str(item.data, 'source_label') ?? 'Clubhouse' };
};

export const previewFor = (item: UnifiedNotificationItem & { data?: Data }): Preview => {
  const d = item.data;
  switch (item.category) {
    case 'messages': {
      const quote = str(d, 'excerpt'); const context = str(d, 'thread_name');
      return quote && context ? { t: 'message', quote, context } : { t: 'plain' };
    }
    case 'events': {
      const startsAt = str(d, 'starts_at'); const title = str(d, 'event_title'); const place = str(d, 'location');
      if (!startsAt || !title || !place) return { t: 'plain' };
      const from = str(d, 'previous_time_label'); const to = str(d, 'time_label');
      return { t: 'event', startsAt, title, place, timeLabel: to, change: from && to ? { from, to } : undefined, note: str(d, 'reply_note'), chip: str(d, 'status_label') };
    }
    case 'pipeline': {
      const gradYear = num(d, 'grad_year'); const handicap = num(d, 'handicap'); const scoringAvg = num(d, 'scoring_avg'); const school = str(d, 'school');
      return gradYear && handicap !== undefined && scoringAvg && school ? { t: 'join', gradYear, handicap, scoringAvg, school } : { t: 'plain' };
    }
    case 'tasks': {
      const due = str(d, 'due_label'); const status = str(d, 'status_label');
      return due && status ? { t: 'form', due, status, warn: d?.['overdue_risk'] === true } : { t: 'plain' };
    }
    case 'announcements': {
      const a = num(d, 'acknowledged'); const of = num(d, 'recipients');
      return a !== undefined && of ? { t: 'ack', acknowledged: a, of } : { t: 'plain' };
    }
    case 'coachhelm': {
      // CoachHelm writes either a stat change or a round summary.
      if (d?.['preview'] && typeof d['preview'] === 'object') return d['preview'] as Preview;
      return { t: 'plain' };
    }
    case 'profile_views': {
      const what = str(d, 'viewed_what'); const count = str(d, 'count_label');
      return what && count ? { t: 'view', what, count } : { t: 'plain' };
    }
    default:
      return { t: 'plain' };
  }
};

/** One-line summary under the headline in the list row. */
export const metaLine = (p: Preview): string | null => {
  switch (p.t) {
    case 'message': return p.quote;
    case 'event': return p.change ? `${p.change.from} → ${p.change.to}` : [p.timeLabel, p.place].filter(Boolean).join(' · ');
    case 'join': return `Class of ${p.gradYear} · ${p.handicap} handicap · ${p.scoringAvg} avg`;
    case 'stat': return `${p.label} ${p.delta}`;
    case 'score': return `${p.event} · ${p.score} (${p.toPar})`;
    case 'form': return `Due ${p.due}`;
    case 'ack': return `${p.acknowledged} of ${p.of} acknowledged`;
    case 'view': return `${p.what} · ${p.count}`;
    default: return null;
  }
};

/** Path for a sparkline in a w×h box. */
export const sparkPath = (series: number[], w = 120, h = 32): string => {
  if (series.length < 2) return '';
  const min = Math.min(...series), range = Math.max(...series) - min || 1;
  return series
    .map((y, i) => `${i ? 'L' : 'M'}${((i / (series.length - 1)) * w).toFixed(1)} ${(h - 3 - ((y - min) / range) * (h - 6)).toFixed(1)}`)
    .join(' ');
};
