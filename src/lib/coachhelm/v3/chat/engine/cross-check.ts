/**
 * Two reads of one turn that give one figure two values. The model used to be handed both with nothing said: on 22 Dec 2026 it had a player's
 * long approaches finishing 149 feet away from one read and 86 from another, and picked one. Now the second read says so, with the sample
 * behind each, so it is settled before the coach is answered.
 *
 * The same figure is the same metric id, for the same player or team, in the same unit, over the same dates. A difference that is only
 * rounding (46 beside 46.4) is none.
 */
import type { Measurement, ToolEnvelope } from '../provenance';

/** Said about at most this many figures of a read: past it the point is made. */
const SAID_MAX = 3;

const places = (v: number): number => (String(v).split('.')[1] ?? '').length;
const same = (a: number, b: number): boolean => Math.abs(a - b) <= 0.5 * 10 ** -Math.min(places(a), places(b)) + 1e-9;
const keyOf = (m: Measurement): string | null => (m.value === null || !m.window_start || !m.window_end ? null : [m.metric_id, m.entity.kind, m.entity.id, m.unit, m.window_start.slice(0, 10), m.window_end.slice(0, 10)].join('|'));
const sample = (m: Measurement): string => (m.sample_size ? `${m.value} over ${m.sample_size} ${m.sample_unit}` : `${m.value}`);

/** What to tell the model about `envelope` against the reads before it; null when nothing disagrees. */
export function disagreements(earlier: ReadonlyMap<string, ToolEnvelope>, envelope: ToolEnvelope): string | null {
  const mine = new Map<string, Measurement>();
  for (const m of envelope.measurements ?? []) {
    const key = keyOf(m);
    if (key) mine.set(key, m);
  }
  if (mine.size === 0) return null;
  const lines: string[] = [];
  for (const [ref, read] of [...earlier].reverse()) {
    for (const was of read.measurements ?? []) {
      const key = keyOf(was);
      const now = key ? mine.get(key) : undefined;
      if (!now || same(now.value as number, was.value as number)) continue;
      mine.delete(key!);
      lines.push(`${now.metric_label}, ${now.entity.label}: ${sample(now)} here, ${sample(was)} in ${ref}, for the same dates.`);
    }
  }
  if (lines.length === 0) return null;
  return [`Two reads disagree. Settle it before you answer, and give one figure: they counted different rounds or shots.`, ...lines.slice(0, SAID_MAX)].join('\n');
}
