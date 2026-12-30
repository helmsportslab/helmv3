/**
 * When something kept on a phone with no signal was kept, on the server's clock. `sentAt` is the phone's clock at the moment
 * it sends, so `now - sentAt` is how far the phone's clock is from the server's. Moving `keptAt` by that much puts it on the
 * server clock: a phone five minutes slow can't lose a newer edit. Without `sentAt` (an older app), `keptAt` is used as it is.
 */
export function keptAtOnServerClock(keptAt: number, sentAt: number | undefined, now: number): number {
  return sentAt === undefined ? keptAt : keptAt + (now - sentAt);
}

/** Why something kept on this phone wasn't saved: it goes only while the person who made it is signed in, and it waits for them. */
export const notWriterWords = (userId: string | null): string => (userId ? 'Someone else is signed in now. Reload the page to go on.' : 'Not signed in.');
