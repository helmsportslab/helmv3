/** Gmail's window turns away a longer address, so anything past it is copied and pasted instead. */
export const LONGEST_LINK = 7_500;

/**
 * The address that opens Gmail's own window with an email written in it, for the person to send. Compose the words
 * first (compose-email.ts): nothing fills them in here.
 */
export function buildGmailComposeUrl({ to = '', bcc, subject, body }: { to?: string; bcc?: readonly string[]; subject: string; body: string }): string {
  const field = (name: string, value: string | undefined) => (value ? `&${name}=${encodeURIComponent(value)}` : '');
  return `https://mail.google.com/mail/?view=cm&fs=1${field('to', to)}${field('bcc', bcc?.join(','))}${field('su', subject.trim())}${field('body', body.trim())}`;
}
