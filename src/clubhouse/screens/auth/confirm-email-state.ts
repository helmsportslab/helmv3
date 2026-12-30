/**
 * What the email-change link brought back. Supabase checks the link itself, on its own address, before it opens our
 * page, so the change is already made (or refused) whatever phone or laptop opened it. This only reads the answer:
 *
 *   `error` / `error_code`   the link is old or already used
 *   `message`                this address said yes; the link sent to the other address is still to be opened
 *   `code`                   the change is made
 *
 * The answer can arrive after `?` or after `#`, so both are read. With none of them, nothing was confirmed.
 */
export type ConfirmEmailResult = 'done' | 'other' | 'expired';

export function confirmEmailResult(search: string, hash: string): ConfirmEmailResult {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  const has = (name: string) => query.has(name) || fragment.has(name);
  if (has('error') || has('error_code')) return 'expired';
  if (has('message')) return 'other';
  if (has('code') || has('access_token')) return 'done';
  return 'expired';
}
