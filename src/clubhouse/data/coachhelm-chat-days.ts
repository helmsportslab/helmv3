import type { UIMessage } from 'ai';

/**
 * When each restored message was written, kept on the message itself (`metadata.createdAt`) so the thread can break the day
 * (option A, BUILD step 7). A message that arrived live in this visit has no stamp and counts as now. The stamp is added next
 * to whatever metadata the message already carries (a question's `client_turn_id`).
 */
export function stampCreated(messages: UIMessage[], rows: readonly { id: string; created_at: string }[]): UIMessage[] {
  const at = new Map(rows.map((r) => [r.id, r.created_at]));
  return messages.map((m) => {
    const created = at.get(m.id);
    return created ? ({ ...m, metadata: { ...((m.metadata as object | undefined) ?? {}), createdAt: created } } as UIMessage) : m;
  });
}

export function createdAtOf(message: UIMessage | undefined): string | null {
  const v = (message?.metadata as { createdAt?: unknown } | undefined)?.createdAt;
  return typeof v === 'string' ? v : null;
}

const dayOf = (iso: string, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

/**
 * The day breaks of a thread: for each page (a question and its answer), the label to draw above it when it was written on a
 * different day from the page before, in the team's zone. The first page of a thread gets one too, so the coach sees when it
 * began. "Today", "Yesterday", then "Tue, Dec 15". A page with no stamp (it arrived live) draws none.
 */
export function dayBreaks(pages: readonly { id: string }[], messages: readonly UIMessage[], timeZone: string, now: Date = new Date()): Map<string, string> {
  const by = new Map(messages.map((m) => [m.id, createdAtOf(m)]));
  const out = new Map<string, string>();
  const today = dayOf(now.toISOString(), timeZone);
  const yesterday = dayOf(new Date(now.getTime() - 86_400_000).toISOString(), timeZone);
  let prev: string | null = null;
  for (const p of pages) {
    const at = by.get(p.id);
    if (!at) continue;
    const day = dayOf(at, timeZone);
    if (day !== prev) {
      out.set(p.id, day === today ? 'Today' : day === yesterday ? 'Yesterday' : new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(at)));
    }
    prev = day;
  }
  return out;
}
