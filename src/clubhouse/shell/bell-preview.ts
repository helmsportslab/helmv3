import type { NotificationPreviewData, UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { formatWith } from '../lib/dates';
import { formatFixed } from '../lib/format';

/**
 * A bell card's rich module per kind (docs/clubhouse/notifications SPEC 11), from the keys the server writes into a
 * notification's `data` (DATA-CONTRACT.md, picked by `notificationPreviewData`). Any key missing gives `{ t: 'plain' }`:
 * the card shows its title and body, so the contract can ship kind by kind. Pure.
 */

export type BellSender = { kind: 'person'; name: string; initials: string; hue: number } | { kind: 'system'; name: string };

/** Five dark avatar hues; ivory initials on each are at least 7:1 (`--ch-bell-av-<n>`). */
export const AVATAR_HUE_COUNT = 5;

export type BellPreview =
  | { t: 'message'; context: string; quote: string }
  | { t: 'event'; startsAt: string; title: string; timeLabel?: string; place: string; change?: { from: string; to: string }; note?: string; chip?: string }
  | { t: 'join'; gradYear: number; handicap: number; scoringAvg: number; school: string }
  | { t: 'stat'; label: string; from: string; to: string; delta: string; worse: boolean; series: number[]; span: string }
  | { t: 'score'; event: string; score: number; toPar: string; vsAverage: string; stats: Array<[string, string]> }
  | { t: 'form'; due: string; status: string; warn: boolean }
  | { t: 'ack'; acknowledged: number; of: number }
  | { t: 'view'; what: string; count: string }
  | { t: 'plain' };

type Data = NotificationPreviewData | undefined;
const str = (d: Data, k: keyof NotificationPreviewData): string | undefined => {
  const v = d?.[k];
  return typeof v === 'string' && v.trim() ? v : undefined;
};
const num = (d: Data, k: keyof NotificationPreviewData): number | undefined => {
  const v = d?.[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
};

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

/** A stable hue per sender, so a person keeps one colour everywhere. */
export function hueFor(senderId: string): number {
  let h = 0;
  for (const c of senderId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % AVATAR_HUE_COUNT;
}

export function senderFor(item: Pick<UnifiedNotificationItem, 'preview'>, kindLabel: string): BellSender {
  const name = str(item.preview, 'sender_name');
  const id = str(item.preview, 'sender_id');
  if (name && id) return { kind: 'person', name, initials: initialsOf(name), hue: hueFor(id) };
  return { kind: 'system', name: str(item.preview, 'source_label') ?? kindLabel };
}

function coachhelmPreview(raw: unknown): BellPreview {
  if (!raw || typeof raw !== 'object') return { t: 'plain' };
  const p = raw as Record<string, unknown>;
  const s = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : undefined);
  const n = (k: string) => (typeof p[k] === 'number' && Number.isFinite(p[k]) ? (p[k] as number) : undefined);
  if (p.t === 'stat') {
    const series = Array.isArray(p.series) ? p.series.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : [];
    const label = s('label'), from = s('from'), to = s('to'), delta = s('delta'), span = s('span');
    if (label && from && to && delta && span) return { t: 'stat', label, from, to, delta, span, worse: p.worse === true, series };
  }
  if (p.t === 'score') {
    const event = s('event'), score = n('score'), toPar = s('toPar'), vsAverage = s('vsAverage');
    const stats = Array.isArray(p.stats)
      ? p.stats.filter((x): x is [string, string] => Array.isArray(x) && x.length === 2 && typeof x[0] === 'string' && typeof x[1] === 'string').slice(0, 3)
      : [];
    if (event && score !== undefined && toPar && vsAverage) return { t: 'score', event, score, toPar, vsAverage, stats };
  }
  return { t: 'plain' };
}

export function previewFor(item: Pick<UnifiedNotificationItem, 'category' | 'preview'>): BellPreview {
  const d = item.preview;
  switch (item.category) {
    case 'messages': {
      const quote = str(d, 'excerpt');
      const context = str(d, 'thread_name');
      return quote && context ? { t: 'message', quote, context } : { t: 'plain' };
    }
    case 'events': {
      const startsAt = str(d, 'starts_at');
      const title = str(d, 'event_title');
      const place = str(d, 'location');
      if (!startsAt || Number.isNaN(Date.parse(startsAt)) || !title || !place) return { t: 'plain' };
      const from = str(d, 'previous_time_label');
      const to = str(d, 'time_label');
      return { t: 'event', startsAt, title, place, timeLabel: to, change: from && to ? { from, to } : undefined, note: str(d, 'reply_note'), chip: str(d, 'status_label') };
    }
    case 'pipeline': {
      const gradYear = num(d, 'grad_year');
      const handicap = num(d, 'handicap');
      const scoringAvg = num(d, 'scoring_avg');
      const school = str(d, 'school');
      return gradYear !== undefined && handicap !== undefined && scoringAvg !== undefined && school ? { t: 'join', gradYear, handicap, scoringAvg, school } : { t: 'plain' };
    }
    case 'tasks': {
      const due = str(d, 'due_label');
      const status = str(d, 'status_label');
      return due && status ? { t: 'form', due, status, warn: d?.overdue_risk === true } : { t: 'plain' };
    }
    case 'announcements': {
      const a = num(d, 'acknowledged');
      const of = num(d, 'recipients');
      return a !== undefined && of ? { t: 'ack', acknowledged: Math.min(a, of), of } : { t: 'plain' };
    }
    case 'coachhelm':
      return coachhelmPreview(d?.preview);
    case 'profile_views': {
      const what = str(d, 'viewed_what');
      const count = str(d, 'count_label');
      return what && count ? { t: 'view', what, count } : { t: 'plain' };
    }
    default:
      return { t: 'plain' };
  }
}

/** The one meta line under a headline (rows and the compact card); null when the kind has no data. */
export function metaLine(p: BellPreview): string | null {
  switch (p.t) {
    case 'message':
      return p.quote;
    case 'event':
      return [dayLabel(p.startsAt), p.change ? `${p.change.from} to ${p.change.to}` : p.timeLabel, p.place].filter(Boolean).join(' · ');
    case 'join':
      return `Class of ${p.gradYear} · ${p.handicap} handicap · ${p.scoringAvg} avg`;
    case 'stat':
      return `${p.label} ${p.from} to ${p.to}`;
    case 'score':
      return `${p.event} · ${p.score} (${p.toPar})`;
    case 'form':
      return `Due ${p.due}`;
    case 'ack':
      return `${p.acknowledged} of ${p.of} acknowledged`;
    case 'view':
      return `${p.what} · ${p.count}`;
    default:
      return null;
  }
}

/** "Wed 16" for an event's day. */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${formatWith(d, { weekday: 'short' })} ${d.getDate()}`;
}

/** A sparkline's path in a w×h box. */
export function sparkPath(series: readonly number[], w = 120, h = 32): string {
  if (series.length < 2) return '';
  const min = Math.min(...series);
  const range = Math.max(...series) - min || 1;
  // Both coordinates are at least 0 (x) and 3 (y), so the fixed figure never takes the true minus.
  return series.map((y, i) => `${i ? 'L' : 'M'}${formatFixed((i / (series.length - 1)) * w, 1)} ${formatFixed(h - 3 - ((y - min) / range) * (h - 6), 1)}`).join(' ');
}

/** The headline a card leads with: the title, or for a person's message the excerpt stands as the headline (prototype). */
export function headlineFor(item: Pick<UnifiedNotificationItem, 'title' | 'body'>, p: BellPreview): string {
  if (p.t === 'message') return p.quote;
  return item.title;
}
