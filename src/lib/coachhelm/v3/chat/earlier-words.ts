/**
 * The last few things said in a chat the server keeps no copy of (a player's Ask), so "what about last month?" still has
 * a "what" (CH-C10). The browser sends them with the next question while the page is open, and they are stored nowhere.
 *
 * They come from the browser, so they are the player's own words whatever they claim to be. The model is given them as
 * text inside the player's message, marked as such: never as something it said itself, never as an app note, and never as
 * a read, so the figure check does not take a number from here as one the app found.
 *
 * Pure, and used on both sides: the browser picks what to send, the server cuts whatever arrives to the same size.
 */
export interface EarlierWords {
  role: 'user' | 'assistant';
  text: string;
}

/** Three questions and their answers. */
export const EARLIER_MESSAGES = 6;
/** A long answer is cut to its opening, which is where the answer is. */
export const EARLIER_CHARS = 700;

const TAG = 'earlier_in_this_chat';
/** The thread's own marks for the read behind a sentence ("[e3]"): this question's reads are numbered again from 1. */
const READ_MARK = /\s*\[e\d+(?:\s*,\s*e\d+)*\]/g;

const clip = (text: string): string => {
  const plain = text.replace(READ_MARK, '').replace(/\s+/g, ' ').trim();
  return plain.length > EARLIER_CHARS ? `${plain.slice(0, EARLIER_CHARS).trimEnd()}…` : plain;
};

type Drawn = { role: string; parts?: ReadonlyArray<{ type: string; text?: unknown }> };

/** What the browser sends: the messages before the question being asked, which is the thread's last one of the player's. */
export function earlierWords(thread: readonly Drawn[]): EarlierWords[] {
  let asked = thread.length - 1;
  while (asked >= 0 && thread[asked]?.role !== 'user') asked -= 1;
  return thread
    .slice(0, Math.max(asked, 0))
    .flatMap((m): EarlierWords[] => {
      if (m.role !== 'user' && m.role !== 'assistant') return [];
      const text = clip((m.parts ?? []).flatMap((p) => (p.type === 'text' && typeof p.text === 'string' ? [p.text] : [])).join(' '));
      return text ? [{ role: m.role, text }] : [];
    })
    .slice(-EARLIER_MESSAGES);
}

/** The block that opens the player's message, from whatever the request held. Null when nothing in it can be used; never an error. */
export function earlierBlock(sent: unknown): string | null {
  if (!Array.isArray(sent)) return null;
  const lines = sent.slice(-EARLIER_MESSAGES).flatMap((m: unknown): string[] => {
    const { role, text } = (m ?? {}) as { role?: unknown; text?: unknown };
    if ((role !== 'user' && role !== 'assistant') || typeof text !== 'string') return [];
    // No tag of ours, or anyone's, can be opened or closed from inside.
    const words = clip(text.slice(0, EARLIER_CHARS * 4).replace(/[<>]/g, ' '));
    return words ? [`${role === 'user' ? 'They asked' : 'The answer'}: ${words}`] : [];
  });
  return lines.length > 0 ? `<${TAG}>\n${lines.join('\n')}\n</${TAG}>` : null;
}
