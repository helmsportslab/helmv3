// "Read it" on a log entry without a Gmail id finds the email by subject and day. It must never show another coach's.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));
vi.mock('jose', () => {
  class SignJWT {
    setProtectedHeader() { return this; }
    setIssuer() { return this; }
    setSubject() { return this; }
    setAudience() { return this; }
    setIssuedAt() { return this; }
    setExpirationTime() { return this; }
    async sign() { return 'signed'; }
  }
  return { importPKCS8: vi.fn(async () => ({})), SignJWT };
});

const answer = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const searches: string[] = [];
let mailbox: Array<{ id: string; headers: Record<string, string> }> = [];

beforeEach(() => {
  vi.resetModules();
  searches.length = 0;
  vi.stubEnv('GMAIL_SA_CLIENT_EMAIL', 'sa@example.iam.gserviceaccount.com');
  vi.stubEnv('GMAIL_SA_PRIVATE_KEY', 'test-key');
  vi.stubEnv('GMAIL_SEND_AS', 'admin@helmsportslabs.com');
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.hostname === 'oauth2.googleapis.com') return answer({ access_token: 'tok', expires_in: 3600 });
    if (url.pathname.includes('/threads/')) return answer({ messages: mailbox.map(({ id, headers }) => ({ id, threadId: 't', labelIds: id.startsWith('ours') ? ['SENT'] : ['INBOX'], payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })) } })) });
    const q = url.searchParams.get('q');
    if (q !== null) {
      searches.push(q);
      // The search with their address finds nothing; the one by subject finds everything.
      return answer({ messages: q.includes(' to:') ? [] : mailbox.map(({ id }) => ({ id })) });
    }
    const { id, headers } = mailbox.find((m) => url.pathname.endsWith(`/${m.id}`))!;
    return answer({ id, threadId: 't', payload: { mimeType: 'text/plain', headers: Object.entries(headers).map(([name, value]) => ({ name, value })), body: { data: Buffer.from(`Words of ${id}`).toString('base64url') } } });
  }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const find = async () => (await import('../gmail-read')).findSentEmail({ subject: 'Golf stats', at: '2026-04-02T15:00:00Z', to: "Pat.O'Brien@x.edu" });

it('leaves an email that went to somebody else alone', async () => {
  mailbox = [{ id: 'm1', headers: { Subject: 'Golf stats', To: 'Sam Smith <sam@y.edu>' } }];
  expect(await find()).toBeNull();
  expect(searches[0]).toContain(`to:"Pat.O'Brien@x.edu"`);
});

it('takes the one that names them, BCC included', async () => {
  mailbox = [
    { id: 'm1', headers: { Subject: 'Golf stats', To: 'sam@y.edu' } },
    { id: 'm2', headers: { Subject: 'Golf stats', To: 'admin@helmsportslabs.com', Bcc: "sam@y.edu, pat.o'brien@x.edu" } },
  ];
  expect(await find()).toMatchObject({ gmailId: 'm2', text: 'Words of m2' });
});

it.each(['admin@helmsportslabs.com', 'undisclosed-recipients:;'])('takes a mass email that names nobody (%s)', async (To) => {
  mailbox = [{ id: 'm1', headers: { Subject: 'Golf stats', To } }];
  expect(await find()).toMatchObject({ gmailId: 'm1' });
});

it('says whom an answer was written to only when it answers an email of ours', async () => {
  mailbox = [
    { id: 'ours-1', headers: { 'Message-ID': '<vendor@x>', To: 'Vendor <sales@vendor.example>' } },
    { id: 'ours-2', headers: { 'Message-ID': '<coach@x>', To: 'Pat <PAT@x.edu>' } },
    { id: 'theirs', headers: { 'Message-ID': '<theirs@x>', To: 'admin@helmsportslabs.com' } },
  ];
  const { emailAnswered } = await import('../gmail-read');
  expect(await emailAnswered('t', '<coach@x>')).toEqual(['pat@x.edu']);
  // Forwarding a vendor's email to a coach puts both in one conversation, and the vendor's next one isn't the coach's.
  expect(await emailAnswered('t', '<vendor@x>')).toEqual(['sales@vendor.example']);
  expect(await emailAnswered('t', '<theirs@x>')).toEqual([]);
  expect(await emailAnswered('t', '<made-up@x>')).toEqual([]);
});
