/**
 * The conversation in the key order the database keeps it in.
 *
 * A turn's messages go to the model as they happen and are then stored in a `jsonb` column, which keeps an object's keys in an
 * order of its own: shorter keys first, then by their bytes. So a tool call that was sent as {"window":…,"from":…,"to":…} is loaded
 * for the next question as {"to":…,"from":…,"window":…}. The API's check on replayed reasoning compares values, and does not mind.
 * Its prompt cache compares the text: the conversation stopped matching at the last turn's first tool call, and that turn's calls and
 * results were paid for a second time (production, December 2026: one follow-up wrote 2,854 tokens to the cache where about 300 were
 * new, half of what it cost).
 *
 * So every request sends its messages in the database's order from the start, and what a turn sends is byte for byte what the next
 * one loads. Only the order of keys changes: no value, no list and no text.
 */
const bytes = (key: string): Buffer => Buffer.from(key, 'utf8');

const byStoredOrder = (a: string, b: string): number => {
  const [x, y] = [bytes(a), bytes(b)];
  return x.length - y.length || Buffer.compare(x, y);
};

export function inStoredOrder<T>(value: T): T {
  if (Array.isArray(value)) return value.map(inStoredOrder) as T;
  if (!value || typeof value !== 'object') return value;
  const from = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(from).sort(byStoredOrder).map((key) => [key, inStoredOrder(from[key])])) as T;
}
