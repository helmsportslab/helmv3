import http from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import Anthropic from '@anthropic-ai/sdk';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { anthropicModelClient, isModelApiError, isModelTimeout, type ModelRequest, type ModelStream } from '../model';
import { describeTurnError, TURN_ERROR_COPY } from '../../turn-error';

/**
 * The production client (`anthropicModelClient`, on the installed @anthropic-ai/sdk) against a local server that behaves as a bad upstream
 * does. No Anthropic endpoint is called and nothing is billed: the base URL is a loopback port this file opens. What is pinned is what the
 * app depends on and the SDK changed under it between 1.16 and 1.20 (request timeouts that cover reading the body, a stream-idle limit, the
 * connection-error classes): a stalled upstream ends as a timeout inside the call's own deadline, the coach going away ends the call at
 * once, an abort is never retried, and one model call is at most three HTTP attempts.
 */

const REQUEST = { model: 'claude-haiku-5-5', max_tokens: 16, messages: [{ role: 'user', content: 'hi' }] } as unknown as ModelRequest;

type Mode = 'stall-after-start' | 'silent' | 'overloaded';
let mode: Mode = 'silent';
let attempts = 0;
let server: http.Server;
const sockets = new Set<Socket>();
const saved: Record<string, string | undefined> = {};

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    attempts += 1;
    req.resume();
    req.on('end', () => {
      if (mode === 'silent') return;
      if (mode === 'overloaded') {
        res.writeHead(529, { 'content-type': 'application/json', 'retry-after-ms': '5' });
        res.end(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(sse('message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } }));
      res.write(sse('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }));
      res.write(sse('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Partial' } }));
      // ...and then nothing, with the connection left open.
    });
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL']) saved[key] = process.env[key];
  process.env.ANTHROPIC_API_KEY = 'test-key-not-a-key';
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(() => {
  for (const socket of sockets) socket.destroy();
  attempts = 0;
});

afterAll(async () => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const socket of sockets) socket.destroy();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

/** Read a stream to its end (or to its error), returning how long that took and how it ended. */
async function drain(stream: ModelStream, onFirst?: () => void): Promise<{ ms: number; error: unknown; events: number }> {
  const started = Date.now();
  let events = 0;
  try {
    for await (const _event of stream) {
      events += 1;
      if (events === 1) onFirst?.();
    }
    await stream.finalMessage();
    return { ms: Date.now() - started, error: null, events };
  } catch (error) {
    return { ms: Date.now() - started, error, events };
  }
}

describe('the production client against a bad upstream', () => {
  it('a stream that starts and then stalls ends as a timeout at the call’s own deadline, after one attempt', async () => {
    mode = 'stall-after-start';
    const done = await drain(anthropicModelClient().stream(REQUEST, { signal: new AbortController().signal, timeoutMs: 600 }));
    expect(done.events).toBeGreaterThan(0);
    expect(isModelTimeout(done.error)).toBe(true);
    expect(done.ms).toBeGreaterThanOrEqual(500);
    expect(done.ms).toBeLessThan(5000);
    // A deadline is an abort, and an abort is not retried: one HTTP attempt, not three.
    expect(attempts).toBe(1);
    expect(describeTurnError(done.error)).toMatchObject({ message: TURN_ERROR_COPY.timeout, action: 'retry' });
  }, 15_000);

  it('an upstream that never answers ends the same way', async () => {
    mode = 'silent';
    const done = await drain(anthropicModelClient().stream(REQUEST, { signal: new AbortController().signal, timeoutMs: 500 }));
    expect(done.events).toBe(0);
    expect(isModelTimeout(done.error)).toBe(true);
    expect(done.ms).toBeLessThan(5000);
    expect(attempts).toBe(1);
  }, 15_000);

  it('the coach going away mid-answer ends the call at once, as an abort, without a retry', async () => {
    mode = 'stall-after-start';
    const gone = new AbortController();
    const done = await drain(anthropicModelClient().stream(REQUEST, { signal: gone.signal, timeoutMs: 30_000 }), () => gone.abort());
    expect(done.error).toBeInstanceOf(Anthropic.APIUserAbortError);
    expect(done.ms).toBeLessThan(2000);
    expect(attempts).toBe(1);
  }, 15_000);

  it('a provider that stays overloaded is tried three times in all (the SDK’s two retries) and then fails as a retryable busy error', async () => {
    mode = 'overloaded';
    const done = await drain(anthropicModelClient().stream(REQUEST, { signal: new AbortController().signal, timeoutMs: 20_000 }));
    expect(attempts).toBe(3);
    expect(isModelApiError(done.error)).toBe(true);
    expect((done.error as { status?: number }).status).toBe(529);
    expect(describeTurnError(done.error)).toMatchObject({ message: TURN_ERROR_COPY.busy, action: 'retry' });
  }, 20_000);
});
