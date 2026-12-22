/**
 * Opens one message in Gmail. `messageId` is a reply's Message-ID header, or
 * `gmail:<id>` when the message had no header; Gmail looks them up differently.
 */
export function gmailLink(messageId: string | null): string | null {
  const id = messageId?.trim().replace(/^<|>$/g, '');
  if (!id) return null;
  const at = id.startsWith('gmail:') ? `all/${encodeURIComponent(id.slice(6))}` : `search/${encodeURIComponent(`rfc822msgid:${id}`)}`;
  return `https://mail.google.com/mail/u/0/#${at}`;
}
