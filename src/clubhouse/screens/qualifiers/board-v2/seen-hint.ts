/**
 * The server's hint of what this device last saw of a qualifier (last-seen.ts says why). No 'use client': the route reads
 * the cookie by name on the server, and the browser writes it by the same name and value in last-seen.ts.
 */

/** The server's hint of what this device last saw (see the header): one cookie per qualifier, no names or scores in it. */
export const seenCookie = (qualifierId: string) => `ch_qv2_${qualifierId}`;

/** FNV-1a over the rounds (id and strokes, sorted by id): short, stable between server and browser, and not reversible to a score. */
export function roundsSig(rounds: Readonly<Record<string, number | null>>): string {
  let h = 0x811c9dc5;
  for (const id of Object.keys(rounds).sort()) {
    const text = `${id}:${rounds[id] ?? ''};`;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The cookie's value: the first 8 characters of the coach's id (so another coach on this device reads nothing), a dot, the signature. */
export const seenHintValue = (userId: string, rounds: Readonly<Record<string, number | null>>) => `${userId.slice(0, 8)}.${roundsSig(rounds)}`;
