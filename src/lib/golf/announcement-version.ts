/**
 * Which words of a post were on screen when a player tapped Got it. The screen sends this with the tap and the server
 * compares it with the post as it is now, so a page read before the coach's edit can't sign off the new words.
 *
 * Made from the words, not from a time: every screen that shows a post already has them, and it needs no column.
 * A fingerprint (FNV-1a, 32 bit, and the length), not a secret. Plain module: the browser and the server both run it.
 */
export function announcementVersion(post: { title: string; body: string | null }): string {
  const words = JSON.stringify([post.title, post.body ?? '']);
  let hash = 0x811c9dc5;
  for (let i = 0; i < words.length; i++) hash = Math.imul(hash ^ words.charCodeAt(i), 0x01000193) >>> 0;
  return `${words.length}-${hash.toString(16)}`;
}

/** What acknowledgeAnnouncement answers when the words on screen aren't the post's words any more. */
export const ANNOUNCEMENT_CHANGED = 'This post changed. Read it again.';
