import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The Google OAuth token exchange behind the ingest-gmail-replies cron.
//
// 2026-12-07 13:20Z and 2026-12-08 20:20Z: oauth2.googleapis.com answered one
// token request with `500 {"error": "internal_failure"}`. getReadToken() threw
// on the first response, so the whole hourly run failed and the Bridge got two
// error rows (9a6ca58c, the token message, and 5d9ca21a, `Cron failed:
// ingest-gmail-replies`). The message reads (gmailGet) already retried a 5xx;
// the token exchange in front of them did not.

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => undefined),
}));
vi.mock('jose', () => {
  class SignJWT {
    setProtectedHeader() { return this; }
    setIssuer() { return this; }
    setSubject() { return this; }
    setAudience() { return this; }
    setIssuedAt() { return this; }
    setExpirationTime() { return this; }
    async sign() { return 'signed.jwt.assertion'; }
  }
  return { importPKCS8: vi.fn(async () => ({})), SignJWT };
});

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('getReadToken (via listInboundMessages): Google token exchange', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('GMAIL_SA_CLIENT_EMAIL', 'sa@example.iam.gserviceaccount.com');
    vi.stubEnv('GMAIL_SA_PRIVATE_KEY', 'test-key');
    vi.stubEnv('GMAIL_SEND_AS', 'admin@example.com');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('retries a transient 500 from the token endpoint instead of failing the run', async () => {
    let tokenCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === TOKEN_URL) {
        tokenCalls += 1;
        if (tokenCalls === 1) return json(500, { error: 'internal_failure' });
        return json(200, { access_token: 'tok', expires_in: 3600 });
      }
      return json(200, { messages: [] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { listInboundMessages } = await import('../gmail-read');
    await expect(listInboundMessages(2, 10)).resolves.toEqual({ messages: [], listed: 0, skipped: 0 });
    expect(tokenCalls).toBe(2);
  });

  it('still fails fast on a 4xx (scope not granted): no retry', async () => {
    let tokenCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === TOKEN_URL) {
          tokenCalls += 1;
          return json(403, { error: 'unauthorized_client' });
        }
        return json(200, { messages: [] });
      }),
    );

    const { listInboundMessages } = await import('../gmail-read');
    await expect(listInboundMessages(2, 10)).rejects.toThrow(/token exchange failed \(403\)/);
    expect(tokenCalls).toBe(1);
  });

  it('gives up after the retry budget on a persistent 500 and names the status', async () => {
    let tokenCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) === TOKEN_URL) {
          tokenCalls += 1;
          return json(500, { error: 'internal_failure' });
        }
        return json(200, { messages: [] });
      }),
    );

    const { listInboundMessages } = await import('../gmail-read');
    await expect(listInboundMessages(2, 10)).rejects.toThrow(/token exchange failed \(500\)/);
    expect(tokenCalls).toBe(3);
  });
});
